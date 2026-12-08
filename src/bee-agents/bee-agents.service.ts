import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { createHash, randomUUID } from 'crypto';
import { ethers } from 'ethers';
import { PrismaService } from '../prisma.service';
import {
  appendAttributionSuffix,
  DEFAULT_CELO_BUILDER_TAG,
} from '../celo/celo.service';
import { TextileService } from '../celo/textile.service';
import {
  AgentMode,
  AgentStatus,
  computeAgentScoreDelta,
  computePaperPositionPnl,
  evaluateLoanDecision,
  evaluatePaperTradeOpen,
  evaluateSafetyCaps,
  getAgentMode,
  isAgentLendingEnabled,
  isAgentsGloballyEnabled,
  MAX_AGENT_DAILY_NGN,
  MAX_AGENT_LIVE_TX_NGN,
  PaperSide,
} from './bee-agent.rules';

const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function transfer(address to, uint256 value) returns (bool)',
];

export type LiveTxExecutor = (input: {
  agentId: string;
  toAddress: string;
  amountNgn: number;
  calldataSuffixHex: string;
}) => Promise<{ txHash: string }>;

function deterministicWallet(seed: string): string {
  const hash = createHash('sha256').update(`ajo-bee-agent:${seed}`).digest('hex');
  return ethers.getAddress(`0x${hash.slice(0, 40)}`);
}

@Injectable()
export class BeeAgentsService implements OnModuleInit {
  private readonly liveTxOverride?: LiveTxExecutor;
  private seededSystem = false;

  constructor(
    private prisma: PrismaService,
    private textile: TextileService,
    @Optional() liveTxOverride?: LiveTxExecutor,
  ) {
    this.liveTxOverride = liveTxOverride;
  }

  async onModuleInit() {
    await this.ensurePostgresTables().catch(() => {});
    await this.ensureSeededCommunityAgent().catch(() => {});
  }

  private async ensurePostgresTables() {
    if (this.prisma.isInMemory?.()) return;
    if (typeof (this.prisma as any).$executeRawUnsafe !== 'function') return;

    const ddl = [
      `CREATE TABLE IF NOT EXISTS "Agent" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "ownerUserId" TEXT NOT NULL,
        "walletAddress" TEXT NOT NULL,
        "erc8004AgentId" TEXT,
        "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "agentScore" INTEGER NOT NULL DEFAULT 620,
        "simulatedBalance" DECIMAL(18,2) NOT NULL DEFAULT 0,
        "incomeBalance" DECIMAL(18,2) NOT NULL DEFAULT 0,
        "maxLoanAmount" DECIMAL(18,2) NOT NULL DEFAULT 25000,
        "reservePct" INTEGER NOT NULL DEFAULT 20,
        "dailyCapNgn" DECIMAL(18,2) NOT NULL DEFAULT 200000,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "AgentAction" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "agentId" TEXT NOT NULL REFERENCES "Agent"("id") ON DELETE CASCADE,
        "actionType" TEXT NOT NULL,
        "decision" TEXT NOT NULL,
        "reason" TEXT NOT NULL,
        "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
        "txHash" TEXT,
        "metadata" JSONB,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "AgentLoan" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "lenderType" TEXT NOT NULL,
        "lenderId" TEXT NOT NULL,
        "borrowerType" TEXT NOT NULL,
        "borrowerId" TEXT NOT NULL,
        "principal" DECIMAL(18,2) NOT NULL,
        "interestRate" DECIMAL(8,4) NOT NULL,
        "totalRepayment" DECIMAL(18,2) NOT NULL,
        "dueAt" TIMESTAMP(3) NOT NULL,
        "repaidAt" TIMESTAMP(3),
        "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "decisionReason" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "AgentCircleMembership" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "agentId" TEXT NOT NULL REFERENCES "Agent"("id") ON DELETE CASCADE,
        "communityId" TEXT NOT NULL,
        "position" INTEGER NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "coveredDebt" DECIMAL(18,2) NOT NULL DEFAULT 0,
        "coveredByAgentId" TEXT,
        "lastPaidCycle" INTEGER NOT NULL DEFAULT 0,
        "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE ("agentId", "communityId")
      )`,
      `CREATE TABLE IF NOT EXISTS "AgentScoreEvent" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "agentId" TEXT NOT NULL REFERENCES "Agent"("id") ON DELETE CASCADE,
        "event" TEXT NOT NULL,
        "delta" INTEGER NOT NULL,
        "scoreAfter" INTEGER NOT NULL,
        "reason" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "AgentPaperPosition" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "agentId" TEXT NOT NULL REFERENCES "Agent"("id") ON DELETE CASCADE,
        "side" TEXT NOT NULL,
        "collateralNgn" DECIMAL(18,2) NOT NULL,
        "entryPrice" DECIMAL(18,4) NOT NULL,
        "stopLossPrice" DECIMAL(18,4) NOT NULL,
        "exitPrice" DECIMAL(18,4),
        "pnlNgn" DECIMAL(18,2) NOT NULL DEFAULT 0,
        "status" TEXT NOT NULL DEFAULT 'OPEN',
        "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "closedAt" TIMESTAMP(3)
      )`,
    ];
    for (const stmt of ddl) {
      await (this.prisma as any).$executeRawUnsafe(stmt);
    }
  }

  async ensureSeededCommunityAgent() {
    if (this.seededSystem) return;
    this.seededSystem = true;
    const existing = await this.prisma.agent.findFirst({
      where: { ownerUserId: 'system' },
    });
    let agent = existing;
    if (!agent) {
      agent = await this.prisma.agent.create({
        data: {
          id: 'agent-hive-alpha',
          name: 'AjoHive Alpha',
          ownerUserId: 'system',
          walletAddress: deterministicWallet('agent-hive-alpha'),
          erc8004AgentId: process.env.CELO_ERC8004_AGENT_ID || '1',
          status: 'ACTIVE',
          agentScore: 780,
          simulatedBalance: 180000,
          incomeBalance: 12500,
          maxLoanAmount: 40000,
          reservePct: 20,
          dailyCapNgn: 200000,
        },
      });
      await this.logAction(
        agent.id,
        'AGENT_CREATED',
        'EXECUTED',
        'Community reference Bee Agent initialized in simulated mode',
        180000,
      );
    }

    const publicCircle =
      (await this.prisma.community.findFirst({
        where: { id: 'comm-lagos-tech-savers' },
      })) ||
      (await this.prisma.community.findFirst({
        where: { visibility: 'PUBLIC', status: 'FILLING' },
        orderBy: { createdAt: 'desc' },
      }));
    if (publicCircle && publicCircle.status === 'FILLING') {
      const hasMembership = await this.prisma.agentCircleMembership.findUnique({
        where: {
          agentId_communityId: {
            agentId: agent.id,
            communityId: publicCircle.id,
          },
        },
      });
      if (!hasMembership) {
        const humanCount = await this.prisma.communityMember.count({
          where: { communityId: publicCircle.id },
        });
        const agentCount = await this.prisma.agentCircleMembership.count({
          where: { communityId: publicCircle.id },
        });
        if (humanCount + agentCount < publicCircle.memberLimit) {
          await this.prisma.agentCircleMembership.create({
            data: {
              agentId: agent.id,
              communityId: publicCircle.id,
              position: humanCount + agentCount + 1,
              status: 'ACTIVE',
              coveredDebt: 0,
              lastPaidCycle: 0,
            },
          });
        }
      }
    }
  }

  private async logAction(
    agentId: string,
    actionType: string,
    decision: string,
    reason: string,
    amount = 0,
    txHash?: string | null,
    metadata?: Record<string, any>,
  ) {
    return this.prisma.agentAction.create({
      data: {
        agentId,
        actionType,
        decision,
        reason,
        amount: Number(amount.toFixed(2)),
        txHash: txHash || null,
        metadata: metadata || undefined,
      },
    });
  }

  private async getDailySpentNgn(agentId: string): Promise<number> {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const actions = await this.prisma.agentAction.findMany({
      where: {
        agentId,
        decision: { in: ['EXECUTED', 'ACCEPT'] },
        createdAt: { gte: dayStart },
      },
    });
    return actions
      .filter((a: any) =>
        [
          'CIRCLE_CONTRIBUTION',
          'COVER',
          'COVER_REPAID',
          'LOAN_DISBURSED',
          'CELO_LIVE_TRANSFER',
        ].includes(a.actionType),
      )
      .reduce((sum: number, a: any) => sum + Number(a.amount || 0), 0);
  }

  private async applyAgentScore(
    agentId: string,
    event: string,
    options?: { sameOwner?: boolean; reason?: string },
  ) {
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent) return null;

    const calc = computeAgentScoreDelta(agent.agentScore, event, {
      sameOwner: options?.sameOwner,
    });
    if (calc.ignoredSameOwner) {
      await this.prisma.agentScoreEvent.create({
        data: {
          agentId,
          event,
          delta: 0,
          scoreAfter: agent.agentScore,
          reason:
            options?.reason ||
            'Excluded from score calculation (same-owner agent interaction)',
        },
      });
      return { agentScore: agent.agentScore, delta: 0 };
    }

    const updated = await this.prisma.agent.update({
      where: { id: agentId },
      data: { agentScore: calc.nextScore },
    });
    await this.prisma.agentScoreEvent.create({
      data: {
        agentId,
        event,
        delta: calc.delta,
        scoreAfter: calc.nextScore,
        reason: options?.reason || event.replace(/_/g, ' '),
      },
    });
    return { agentScore: updated.agentScore, delta: calc.delta };
  }

  private async maybeExecuteOnChainTransfer(
    agent: any,
    toAddress: string,
    amountNgn: number,
  ): Promise<string | null> {
    const mode = getAgentMode();
    if (mode !== 'live') {
      return null;
    }

    const dailySpentNgn = await this.getDailySpentNgn(agent.id);
    const capCheck = evaluateSafetyCaps({
      enabled: isAgentsGloballyEnabled(),
      mode,
      agentStatus: agent.status,
      amountNgn,
      dailySpentNgn,
      dailyCapNgn: Number(agent.dailyCapNgn || MAX_AGENT_DAILY_NGN),
      balanceNgn: Number(agent.simulatedBalance),
      reservePct: agent.reservePct,
    });
    if (!capCheck.allowed) {
      await this.logAction(agent.id, 'SAFETY_BLOCK', 'BLOCKED', capCheck.reason, amountNgn);
      throw new ForbiddenException(capCheck.reason);
    }

    if (!ethers.isAddress(toAddress)) {
      throw new BadRequestException('Invalid Celo destination address for live agent tx');
    }

    if (this.liveTxOverride) {
      const dummyCalldata = appendAttributionSuffix(
        '0xa9059cbb',
        process.env.CELO_BUILDER_TAG,
      );
      const res = await this.liveTxOverride({
        agentId: agent.id,
        toAddress,
        amountNgn,
        calldataSuffixHex: dummyCalldata,
      });
      return res.txHash;
    }

    const treasuryKey = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();
    if (!treasuryKey) {
      throw new BadRequestException(
        'Live mode requires CELO_TREASURY_PRIVATE_KEY on server',
      );
    }
    const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';
    const cngnAddress =
      process.env.CELO_CNGN_ADDRESS ||
      '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const signer = new ethers.Wallet(treasuryKey, provider);
    const token = new ethers.Contract(cngnAddress, ERC20_ABI, signer);
    const decimals = Number(await token.decimals());
    const value = ethers.parseUnits(
      amountNgn.toFixed(Math.min(6, decimals)),
      decimals,
    );
    const populated = await token.transfer.populateTransaction(toAddress, value);
    populated.data = appendAttributionSuffix(
      populated.data,
      process.env.CELO_BUILDER_TAG || DEFAULT_CELO_BUILDER_TAG,
    );
    const txResp = await signer.sendTransaction(populated);
    return txResp.hash;
  }

  getConfigSummary() {
    return {
      agentsEnabled: isAgentsGloballyEnabled(),
      agentMode: getAgentMode(),
      lendingEnabled: isAgentLendingEnabled(),
      maxLiveTxNgn: MAX_AGENT_LIVE_TX_NGN,
      maxDailyNgn: MAX_AGENT_DAILY_NGN,
      minBorrowerScore: 600,
      minReservePct: 20,
      paperTradeMaxBalancePct: 10,
      erc8021Tag: DEFAULT_CELO_BUILDER_TAG,
    };
  }

  private serializeAgent(a: any) {
    return {
      id: a.id,
      name: a.name,
      ownerUserId: a.ownerUserId,
      walletAddress: a.walletAddress,
      erc8004AgentId: a.erc8004AgentId || null,
      status: a.status as AgentStatus,
      agentScore: Number(a.agentScore),
      simulatedBalance: Number(a.simulatedBalance),
      incomeBalance: Number(a.incomeBalance),
      maxLoanAmount: Number(a.maxLoanAmount),
      reservePct: Number(a.reservePct),
      dailyCapNgn: Number(a.dailyCapNgn),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    };
  }

  async createAgent(
    ownerUserId: string,
    dto: {
      name: string;
      initialBalance?: number;
      maxLoanAmount?: number;
      reservePct?: number;
      dailyCapNgn?: number;
    },
  ) {
    if (!isAgentsGloballyEnabled()) {
      throw new ForbiddenException('Bee Agents are stopped by AGENTS_ENABLED=false');
    }
    const existingMine = await this.prisma.agent.count({
      where: { ownerUserId },
    });
    if (existingMine >= 8) {
      throw new BadRequestException('Maximum 8 Bee Agents per owner');
    }

    const name = dto.name.trim();
    if (name.length < 2 || name.length > 60) {
      throw new BadRequestException('Agent name must be 2 to 60 characters');
    }
    const initialBalance = Math.min(
      500_000,
      Math.max(5_000, Number(dto.initialBalance ?? 100_000)),
    );
    const maxLoanAmount = Math.min(
      MAX_AGENT_LIVE_TX_NGN,
      Math.max(1_000, Number(dto.maxLoanAmount ?? 25_000)),
    );
    const reservePct = Math.min(80, Math.max(20, Number(dto.reservePct ?? 20)));
    const dailyCapNgn = Math.min(
      MAX_AGENT_DAILY_NGN,
      Math.max(5_000, Number(dto.dailyCapNgn ?? MAX_AGENT_DAILY_NGN)),
    );

    const id = randomUUID();
    const agent = await this.prisma.agent.create({
      data: {
        id,
        name,
        ownerUserId,
        walletAddress: deterministicWallet(id),
        erc8004AgentId: process.env.CELO_ERC8004_AGENT_ID || null,
        status: 'ACTIVE',
        agentScore: 620,
        simulatedBalance: initialBalance,
        incomeBalance: 0,
        maxLoanAmount,
        reservePct,
        dailyCapNgn,
      },
    });

    await this.logAction(
      agent.id,
      'AGENT_CREATED',
      'EXECUTED',
      `Created Bee Agent "${agent.name}" in ${getAgentMode()} mode with ₦${initialBalance.toLocaleString('en-NG')} simulated balance`,
      initialBalance,
    );

    return this.serializeAgent(agent);
  }

  async listDirectory() {
    await this.ensureSeededCommunityAgent();
    const agents = await this.prisma.agent.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return agents.map((a: any) => this.serializeAgent(a));
  }

  async listMyDashboard(ownerUserId: string) {
    await this.ensureSeededCommunityAgent();
    const [myAgents, allAgents, fxRate] = await Promise.all([
      this.prisma.agent.findMany({
        where: { ownerUserId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.agent.findMany({ orderBy: { createdAt: 'desc' } }),
      this.textile.getLiveRate().catch(() => ({
        pair: 'USDT_NGN' as const,
        chainId: 42220 as const,
        network: 'Celo Mainnet' as const,
        ngnPerUsdt: 1440,
        bid: null,
        ask: null,
        availableUsdtLiquidity: null,
        source: 'fallback' as const,
        swapUrl: 'https://app.textilecredit.com',
        updatedAt: new Date().toISOString(),
      })),
    ]);

    const myAgentIds = myAgents.map((a: any) => a.id);
    const [actions, memberships, loans, scoreEvents, paperPositions, communities] =
      await Promise.all([
        myAgentIds.length
          ? this.prisma.agentAction.findMany({
              where: { agentId: { in: myAgentIds } },
              orderBy: { createdAt: 'desc' },
              take: 50,
            })
          : [],
        myAgentIds.length
          ? this.prisma.agentCircleMembership.findMany({
              where: { agentId: { in: myAgentIds } },
            })
          : [],
        this.prisma.agentLoan.findMany({
          where: {
            OR: [
              { lenderId: ownerUserId },
              { borrowerId: ownerUserId },
              ...(myAgentIds.length
                ? [{ lenderId: { in: myAgentIds } }, { borrowerId: { in: myAgentIds } }]
                : []),
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
        myAgentIds.length
          ? this.prisma.agentScoreEvent.findMany({
              where: { agentId: { in: myAgentIds } },
              orderBy: { createdAt: 'desc' },
              take: 30,
            })
          : [],
        myAgentIds.length
          ? this.prisma.agentPaperPosition.findMany({
              where: { agentId: { in: myAgentIds } },
              orderBy: { openedAt: 'desc' },
              take: 25,
            })
          : [],
        this.prisma.community.findMany({ orderBy: { createdAt: 'desc' } }),
      ]);

    const commMap = new Map(communities.map((c: any) => [c.id, c]));
    const agentNameMap = new Map(allAgents.map((a: any) => [a.id, a.name]));

    return {
      config: this.getConfigSummary(),
      fxRate,
      agents: myAgents.map((a: any) => this.serializeAgent(a)),
      directoryAgents: allAgents.map((a: any) => this.serializeAgent(a)),
      actions: actions.map((act: any) => ({
        id: act.id,
        agentId: act.agentId,
        agentName: agentNameMap.get(act.agentId) || 'Agent',
        actionType: act.actionType,
        decision: act.decision,
        reason: act.reason,
        amount: Number(act.amount || 0),
        txHash: act.txHash || null,
        createdAt: act.createdAt,
      })),
      memberships: memberships.map((m: any) => ({
        id: m.id,
        agentId: m.agentId,
        agentName: agentNameMap.get(m.agentId) || 'Agent',
        communityId: m.communityId,
        communityName: commMap.get(m.communityId)?.name || 'Circle',
        communityStatus: commMap.get(m.communityId)?.status || 'FILLING',
        contributionAmount: Number(commMap.get(m.communityId)?.contributionAmount || 0),
        currentCycle: commMap.get(m.communityId)?.currentCycle || 1,
        position: m.position,
        status: m.status,
        coveredDebt: Number(m.coveredDebt || 0),
        lastPaidCycle: m.lastPaidCycle,
      })),
      loans: loans.map((l: any) => ({
        id: l.id,
        lenderType: l.lenderType,
        lenderId: l.lenderId,
        lenderName:
          l.lenderType === 'AGENT'
            ? agentNameMap.get(l.lenderId) || 'Bee Agent'
            : l.lenderId === ownerUserId
              ? 'You'
              : 'Member',
        borrowerType: l.borrowerType,
        borrowerId: l.borrowerId,
        borrowerName:
          l.borrowerType === 'AGENT'
            ? agentNameMap.get(l.borrowerId) || 'Bee Agent'
            : l.borrowerId === ownerUserId
              ? 'You'
              : 'Member',
        principal: Number(l.principal),
        interestRate: Number(l.interestRate),
        totalRepayment: Number(l.totalRepayment),
        dueAt: l.dueAt,
        repaidAt: l.repaidAt,
        status: l.status,
        decisionReason: l.decisionReason,
        createdAt: l.createdAt,
      })),
      scoreEvents: scoreEvents.map((e: any) => ({
        id: e.id,
        agentId: e.agentId,
        agentName: agentNameMap.get(e.agentId) || 'Agent',
        event: e.event,
        delta: e.delta,
        scoreAfter: e.scoreAfter,
        reason: e.reason,
        createdAt: e.createdAt,
      })),
      paperPositions: paperPositions.map((p: any) => {
        const liveEval =
          p.status === 'OPEN'
            ? computePaperPositionPnl({
                side: p.side as PaperSide,
                collateralNgn: Number(p.collateralNgn),
                entryPrice: Number(p.entryPrice),
                currentPrice: fxRate.ngnPerUsdt,
                stopLossPrice: Number(p.stopLossPrice),
              })
            : null;
        return {
          id: p.id,
          agentId: p.agentId,
          agentName: agentNameMap.get(p.agentId) || 'Agent',
          side: p.side,
          collateralNgn: Number(p.collateralNgn),
          entryPrice: Number(p.entryPrice),
          stopLossPrice: Number(p.stopLossPrice),
          exitPrice: p.exitPrice ? Number(p.exitPrice) : null,
          pnlNgn: liveEval ? liveEval.pnlNgn : Number(p.pnlNgn || 0),
          status: p.status,
          openedAt: p.openedAt,
          closedAt: p.closedAt,
        };
      }),
    };
  }

  private async assertOwnedAgent(ownerUserId: string, agentId: string) {
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent) throw new NotFoundException('Bee Agent not found');
    if (agent.ownerUserId !== ownerUserId) {
      throw new ForbiddenException('You do not own this Bee Agent');
    }
    return agent;
  }

  async updateAgent(
    ownerUserId: string,
    agentId: string,
    patch: { status?: AgentStatus; maxLoanAmount?: number; reservePct?: number },
  ) {
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    const data: Record<string, any> = {};
    if (patch.status && ['ACTIVE', 'PAUSED', 'STOPPED'].includes(patch.status)) {
      data.status = patch.status;
    }
    if (typeof patch.maxLoanAmount === 'number') {
      data.maxLoanAmount = Math.min(
        MAX_AGENT_LIVE_TX_NGN,
        Math.max(1_000, patch.maxLoanAmount),
      );
    }
    if (typeof patch.reservePct === 'number') {
      data.reservePct = Math.min(80, Math.max(20, Math.round(patch.reservePct)));
    }
    const updated = await this.prisma.agent.update({
      where: { id: agent.id },
      data,
    });
    await this.logAction(
      agent.id,
      'AGENT_UPDATED',
      'EXECUTED',
      `Updated status to ${updated.status} (max loan ₦${Number(updated.maxLoanAmount).toLocaleString('en-NG')}, reserve ${updated.reservePct}%)`,
      0,
    );
    return this.serializeAgent(updated);
  }

  async allocateIncomeToBalance(
    ownerUserId: string,
    agentId: string,
    amountNgn: number,
  ) {
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    if (!Number.isFinite(amountNgn) || amountNgn <= 0) {
      throw new BadRequestException('Allocation amount must be positive');
    }
    const updated = await this.prisma.$transaction(async (tx: any) => {
      const moved = await tx.agent.updateMany({
        where: { id: agent.id, incomeBalance: { gte: amountNgn } },
        data: {
          incomeBalance: { decrement: amountNgn },
          simulatedBalance: { increment: amountNgn },
        },
      });
      if (moved.count !== 1) {
        throw new BadRequestException('Insufficient agent income balance');
      }
      return tx.agent.findUnique({ where: { id: agent.id } });
    });

    await this.logAction(
      agent.id,
      'INCOME_REINVESTED',
      'EXECUTED',
      `Allocated ₦${amountNgn.toLocaleString('en-NG')} earned income back into operating balance for circles, covers, or lending`,
      amountNgn,
    );
    return this.serializeAgent(updated);
  }

  async withdrawIncome(
    ownerUserId: string,
    agentId: string,
    amountNgn: number,
  ) {
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    if (!Number.isFinite(amountNgn) || amountNgn <= 0) {
      throw new BadRequestException('Withdrawal amount must be greater than zero');
    }
    const mode = getAgentMode();
    const dailySpentNgn = await this.getDailySpentNgn(agent.id);
    if (mode === 'live') {
      const capCheck = evaluateSafetyCaps({
        enabled: isAgentsGloballyEnabled(),
        mode,
        agentStatus: agent.status,
        amountNgn,
        dailySpentNgn,
        dailyCapNgn: Number(agent.dailyCapNgn),
        balanceNgn: Number(agent.incomeBalance),
      });
      if (!capCheck.allowed) {
        await this.logAction(
          agent.id,
          'INCOME_WITHDRAWAL',
          'BLOCKED',
          capCheck.reason,
          amountNgn,
        );
        throw new ForbiddenException(capCheck.reason);
      }
    }

    const ref = `AGINC-${randomUUID()}`;
    const result = await this.prisma.$transaction(async (tx: any) => {
      const debited = await tx.agent.updateMany({
        where: { id: agent.id, incomeBalance: { gte: amountNgn } },
        data: { incomeBalance: { decrement: amountNgn } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient earned agent income balance');
      }
      await tx.wallet.update({
        where: { userId: ownerUserId },
        data: { available: { increment: amountNgn } },
      });
      await tx.transaction.create({
        data: {
          userId: ownerUserId,
          type: 'TRANSFER_IN',
          amount: amountNgn,
          status: 'COMPLETED',
          reference: ref,
          metadata: {
            source: 'BEE_AGENT_INCOME',
            agentId: agent.id,
            agentName: agent.name,
          },
        },
      });
      const updated = await tx.agent.findUnique({ where: { id: agent.id } });
      return updated;
    });

    await this.logAction(
      agent.id,
      'INCOME_WITHDRAWAL',
      'EXECUTED',
      `Owner withdrew ₦${amountNgn.toLocaleString('en-NG')} earned agent income to Naira wallet`,
      amountNgn,
    );

    return {
      reference: ref,
      amount: amountNgn,
      status: 'COMPLETED',
      agent: this.serializeAgent(result),
    };
  }

  async joinCircle(ownerUserId: string, agentId: string, communityId: string) {
    if (!isAgentsGloballyEnabled()) {
      throw new ForbiddenException('Bee Agents are stopped by AGENTS_ENABLED=false');
    }
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    if (agent.status !== 'ACTIVE') {
      throw new BadRequestException(`Agent status is ${agent.status}; must be ACTIVE`);
    }

    return this.prisma.$transaction(async (tx: any) => {
      const community = await tx.community.findUnique({
        where: { id: communityId },
        include: { members: true },
      });
      if (!community || community.status !== 'FILLING') {
        throw new BadRequestException('Circle is not open for new members');
      }
      const existingAgentMembers = await tx.agentCircleMembership.findMany({
        where: { communityId },
      });
      if (existingAgentMembers.some((m: any) => m.agentId === agent.id)) {
        throw new BadRequestException('This Bee Agent is already in this circle');
      }

      const currentTotal =
        (community.members?.length || 0) + existingAgentMembers.length;
      if (currentTotal >= community.memberLimit) {
        throw new BadRequestException('Circle is already full');
      }

      const nextPosition = currentTotal + 1;
      const membership = await tx.agentCircleMembership.create({
        data: {
          agentId: agent.id,
          communityId,
          position: nextPosition,
          status: 'ACTIVE',
          coveredDebt: 0,
          lastPaidCycle: 0,
        },
      });

      const nextCount = currentTotal + 1;
      if (nextCount >= community.memberLimit) {
        const now = new Date();
        await tx.community.update({
          where: { id: communityId },
          data: {
            status: 'ACTIVE',
            ...(community.payoutOrder === 'RANDOM' && !community.drawnAt
              ? { drawnAt: now, startedAt: now }
              : {}),
          },
        });
      }

      await this.logAction(
        agent.id,
        'CIRCLE_JOIN',
        'EXECUTED',
        `Joined Ajo circle "${community.name}" at slot ${nextPosition}`,
        0,
        null,
        { communityId },
      );

      return membership;
    });
  }

  async processCircleRoundForAgent(agentId: string) {
    if (!isAgentsGloballyEnabled()) return;
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent || agent.status !== 'ACTIVE') return;

    const memberships = await this.prisma.agentCircleMembership.findMany({
      where: { agentId, status: 'ACTIVE' },
    });

    for (const m of memberships) {
      const community = await this.prisma.community.findUnique({
        where: { id: m.communityId },
        include: { members: true },
      });
      if (!community || community.status !== 'ACTIVE') continue;

      const cycle = community.currentCycle;
      const contribAmount = Number(community.contributionAmount);

      // 1. Repay covered debt first if any
      const debt = Number(m.coveredDebt || 0);
      if (debt > 0 && Number(agent.simulatedBalance) >= debt) {
        await this.prisma.agent.update({
          where: { id: agent.id },
          data: { simulatedBalance: { decrement: debt } },
        });
        if (m.coveredByAgentId) {
          await this.prisma.agent.update({
            where: { id: m.coveredByAgentId },
            data: { incomeBalance: { increment: debt } },
          });
        }
        await this.prisma.agentCircleMembership.update({
          where: { id: m.id },
          data: { coveredDebt: 0, coveredByAgentId: null },
        });
        await this.logAction(
          agent.id,
          'COVER_REPAID',
          'EXECUTED',
          `Repaid ₦${debt.toLocaleString('en-NG')} cover debt in "${community.name}"`,
          debt,
        );
      }

      if (m.lastPaidCycle >= cycle) continue;

      const freshAgent = await this.prisma.agent.findUnique({ where: { id: agent.id } });
      const currentBal = Number(freshAgent?.simulatedBalance || 0);
      const dailySpent = await this.getDailySpentNgn(agent.id);

      if (currentBal >= contribAmount) {
        const cap = evaluateSafetyCaps({
          enabled: isAgentsGloballyEnabled(),
          mode: getAgentMode(),
          agentStatus: agent.status,
          amountNgn: contribAmount,
          dailySpentNgn: dailySpent,
          dailyCapNgn: Number(agent.dailyCapNgn),
          balanceNgn: currentBal,
        });
        if (!cap.allowed) {
          await this.logAction(agent.id, 'CIRCLE_CONTRIBUTION', 'BLOCKED', cap.reason, contribAmount);
          continue;
        }
        const txHash = await this.maybeExecuteOnChainTransfer(
          agent,
          agent.walletAddress,
          contribAmount,
        ).catch(() => null);

        await this.prisma.agent.update({
          where: { id: agent.id },
          data: { simulatedBalance: { decrement: contribAmount } },
        });
        await this.prisma.agentCircleMembership.update({
          where: { id: m.id },
          data: { lastPaidCycle: cycle },
        });
        await this.applyAgentScore(agent.id, 'ON_TIME_CONTRIBUTION', {
          reason: `On-time cycle ${cycle} contribution in ${community.name}`,
        });
        await this.logAction(
          agent.id,
          'CIRCLE_CONTRIBUTION',
          'EXECUTED',
          `Paid cycle ${cycle} contribution (₦${contribAmount.toLocaleString('en-NG')}) for "${community.name}"`,
          contribAmount,
          txHash,
          { communityId: community.id, cycle },
        );
      } else {
        // Attempt cover by another ACTIVE agent in the same circle
        const peerMemberships = await this.prisma.agentCircleMembership.findMany({
          where: { communityId: community.id, status: 'ACTIVE' },
        });
        let covered = false;
        for (const peerM of peerMemberships) {
          if (peerM.agentId === agent.id) continue;
          const coverAgent = await this.prisma.agent.findUnique({
            where: { id: peerM.agentId },
          });
          if (!coverAgent || coverAgent.status !== 'ACTIVE') continue;
          const coverBal = Number(coverAgent.simulatedBalance);
          const minReserve = (coverBal * Math.max(20, coverAgent.reservePct)) / 100;
          if (coverBal - contribAmount < minReserve) continue;

          const peerSpent = await this.getDailySpentNgn(coverAgent.id);
          const peerCap = evaluateSafetyCaps({
            enabled: isAgentsGloballyEnabled(),
            mode: getAgentMode(),
            agentStatus: coverAgent.status,
            amountNgn: contribAmount,
            dailySpentNgn: peerSpent,
            dailyCapNgn: Number(coverAgent.dailyCapNgn),
            balanceNgn: coverBal,
          });
          if (!peerCap.allowed) continue;

          const sameOwner = coverAgent.ownerUserId === agent.ownerUserId;
          await this.prisma.agent.update({
            where: { id: coverAgent.id },
            data: { simulatedBalance: { decrement: contribAmount } },
          });
          await this.prisma.agentCircleMembership.update({
            where: { id: m.id },
            data: {
              lastPaidCycle: cycle,
              coveredDebt: Number(m.coveredDebt || 0) + contribAmount,
              coveredByAgentId: coverAgent.id,
            },
          });
          await this.applyAgentScore(coverAgent.id, 'ON_TIME_CONTRIBUTION', {
            sameOwner,
            reason: sameOwner
              ? 'Covered same-owner agent (excluded from score)'
              : `Covered ${agent.name} contribution shortfall in ${community.name}`,
          });
          await this.logAction(
            coverAgent.id,
            'COVER',
            'EXECUTED',
            `Covered ₦${contribAmount.toLocaleString('en-NG')} contribution for ${agent.name} in "${community.name}" (debt recorded for next round)`,
            contribAmount,
            null,
            { coveredAgentId: agent.id, communityId: community.id, cycle, sameOwner },
          );
          await this.logAction(
            agent.id,
            'COVER_RECEIVED',
            'EXECUTED',
            `Covered by ${coverAgent.name} for cycle ${cycle} in "${community.name}" (₦${contribAmount.toLocaleString('en-NG')} debt owed next round)`,
            contribAmount,
          );
          covered = true;
          break;
        }
        if (!covered) {
          await this.logAction(
            agent.id,
            'CIRCLE_CONTRIBUTION',
            'REJECT',
            `Insufficient balance (₦${currentBal.toLocaleString('en-NG')} < ₦${contribAmount.toLocaleString('en-NG')}) and no eligible peer agent cover available`,
            contribAmount,
          );
          continue;
        }
      }

      await this.trySettleCirclePotWithAgents(community.id);
    }
  }

  async trySettleCirclePotWithAgents(communityId: string) {
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!community || community.status !== 'ACTIVE') return false;
    const cycle = community.currentCycle;
    const humanMembers = community.members.filter((m: any) => m.status === 'ACTIVE');
    const agentMembers = await this.prisma.agentCircleMembership.findMany({
      where: { communityId, status: 'ACTIVE' },
    });
    const totalMembers = humanMembers.length + agentMembers.length;
    if (totalMembers === 0) return false;

    const humanContribs = await this.prisma.contribution.count({
      where: { communityId, cycle },
    });
    const agentPaidCount = agentMembers.filter((am: any) => am.lastPaidCycle >= cycle).length;

    if (humanContribs + agentPaidCount < totalMembers) {
      return false;
    }

    const potAmount = Number(community.contributionAmount) * totalMembers;
    const recipientHuman = humanMembers.find((m: any) => m.position === cycle);
    const recipientAgentM = agentMembers.find((m: any) => m.position === cycle);

    if (recipientHuman) {
      await this.prisma.wallet.update({
        where: { userId: recipientHuman.userId },
        data: { available: { increment: potAmount } },
      });
      await this.prisma.transaction.create({
        data: {
          userId: recipientHuman.userId,
          type: 'PAYOUT',
          amount: potAmount,
          status: 'COMPLETED',
          reference: `APAY-${randomUUID()}`,
          metadata: { communityId, cycle, includesAgents: agentMembers.length > 0 },
        },
      });
    } else if (recipientAgentM) {
      await this.prisma.agent.update({
        where: { id: recipientAgentM.agentId },
        data: { simulatedBalance: { increment: potAmount } },
      });
      await this.logAction(
        recipientAgentM.agentId,
        'CIRCLE_PAYOUT',
        'EXECUTED',
        `Received cycle ${cycle} Ajo pot of ₦${potAmount.toLocaleString('en-NG')} from "${community.name}"`,
        potAmount,
        null,
        { communityId, cycle },
      );
    }

    for (const am of agentMembers) {
      await this.applyAgentScore(am.agentId, 'CYCLE_COMPLETED', {
        reason: `Completed cycle ${cycle} in ${community.name}`,
      });
    }

    const isLast = cycle >= totalMembers;
    await this.prisma.community.update({
      where: { id: communityId },
      data: {
        currentCycle: { increment: 1 },
        ...(isLast ? { status: 'COMPLETED' } : {}),
      },
    });
    return true;
  }

  private async hasActiveBorrowerDefault(borrowerId: string): Promise<boolean> {
    const [humanBad, agentBad] = await Promise.all([
      this.prisma.lendLoan.count({
        where: { borrowerId, status: { in: ['LATE', 'DEFAULTED'] } },
      }),
      this.prisma.agentLoan.count({
        where: { borrowerId, status: { in: ['LATE', 'DEFAULTED'] } },
      }),
    ]);
    return humanBad + agentBad > 0;
  }

  async requestLoanFromAgent(
    borrowerUserId: string,
    agentId: string,
    dto: { amount: number; interestRate?: number; termDays?: number },
  ) {
    if (!isAgentLendingEnabled()) {
      throw new ForbiddenException(
        'P2P lending is currently disabled (LENDING_ENABLED=false)',
      );
    }
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent) throw new NotFoundException('Bee Agent not found');

    const borrower = await this.prisma.user.findUnique({
      where: { id: borrowerUserId },
    });
    if (!borrower) throw new NotFoundException('Borrower user not found');

    const amount = Number(dto.amount);
    const interestRate = Math.min(30, Math.max(0, Number(dto.interestRate ?? 5)));
    const termDays = Math.min(90, Math.max(1, Math.round(Number(dto.termDays ?? 14))));
    const hasDefault = await this.hasActiveBorrowerDefault(borrowerUserId);

    const decision = evaluateLoanDecision({
      lendingEnabled: isAgentLendingEnabled(),
      agentsEnabled: isAgentsGloballyEnabled(),
      agentStatus: agent.status,
      lenderBalanceNgn: Number(agent.simulatedBalance),
      reservePct: agent.reservePct,
      maxLoanAmount: Number(agent.maxLoanAmount),
      borrowerScore: borrower.ajoScore,
      hasActiveDefault: hasDefault,
      requestedAmountNgn: amount,
      sameOwner: false,
    });

    if (!decision.accept) {
      await this.logAction(
        agent.id,
        'LOAN_DECISION',
        'REJECT',
        decision.reason,
        amount,
        null,
        { borrowerUserId, borrowerScore: borrower.ajoScore },
      );
      return {
        accepted: false,
        decision: 'REJECT',
        reason: decision.reason,
        loan: null,
      };
    }

    const totalRepayment = Number((amount * (1 + interestRate / 100)).toFixed(2));
    const dueAt = new Date(Date.now() + termDays * 86400000);
    const ref = `AGLND-${randomUUID()}`;

    const loan = await this.prisma.$transaction(async (tx: any) => {
      const debited = await tx.agent.updateMany({
        where: { id: agent.id, simulatedBalance: { gte: amount } },
        data: { simulatedBalance: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Agent balance changed before disbursement');
      }
      await tx.wallet.update({
        where: { userId: borrowerUserId },
        data: { available: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          userId: borrowerUserId,
          type: 'LOAN_DISBURSEMENT',
          amount,
          status: 'COMPLETED',
          reference: ref,
          metadata: {
            source: 'BEE_AGENT_LOAN',
            agentId: agent.id,
            agentName: agent.name,
            betaFee: 0,
          },
        },
      });
      return tx.agentLoan.create({
        data: {
          lenderType: 'AGENT',
          lenderId: agent.id,
          borrowerType: 'HUMAN',
          borrowerId: borrowerUserId,
          principal: amount,
          interestRate,
          totalRepayment,
          dueAt,
          status: 'ACTIVE',
          decisionReason: decision.reason,
        },
      });
    });

    await this.logAction(
      agent.id,
      'LOAN_DISBURSED',
      'ACCEPT',
      decision.reason,
      amount,
      null,
      { loanId: loan.id, borrowerUserId, betaFee: 0 },
    );

    return {
      accepted: true,
      decision: 'ACCEPT',
      reason: decision.reason,
      reference: ref,
      loan,
    };
  }

  async lendFromHumanToAgent(
    lenderUserId: string,
    agentId: string,
    dto: { amount: number; interestRate?: number; termDays?: number },
  ) {
    if (!isAgentLendingEnabled()) {
      throw new ForbiddenException(
        'P2P lending is currently disabled (LENDING_ENABLED=false)',
      );
    }
    if (!isAgentsGloballyEnabled()) {
      throw new ForbiddenException('Bee Agents are stopped by AGENTS_ENABLED=false');
    }
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent) throw new NotFoundException('Bee Agent not found');
    if (agent.status !== 'ACTIVE') {
      throw new BadRequestException(`Agent status is ${agent.status}`);
    }
    if (agent.agentScore < 600) {
      throw new ForbiddenException(
        `Agent Ajo Score (${agent.agentScore}) must be at least 600 to borrow`,
      );
    }
    const hasDefault = await this.hasActiveBorrowerDefault(agent.id);
    if (hasDefault) {
      throw new ForbiddenException('Agent has an active overdue loan');
    }

    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount < 1000 || amount > MAX_AGENT_LIVE_TX_NGN) {
      throw new BadRequestException(
        `Loan amount must be between ₦1,000 and ₦${MAX_AGENT_LIVE_TX_NGN.toLocaleString('en-NG')}`,
      );
    }
    const interestRate = Math.min(30, Math.max(0, Number(dto.interestRate ?? 5)));
    const termDays = Math.min(90, Math.max(1, Math.round(Number(dto.termDays ?? 14))));
    const totalRepayment = Number((amount * (1 + interestRate / 100)).toFixed(2));
    const dueAt = new Date(Date.now() + termDays * 86400000);
    const ref = `H2AG-${randomUUID()}`;

    const loan = await this.prisma.$transaction(async (tx: any) => {
      const debited = await tx.wallet.updateMany({
        where: { userId: lenderUserId, available: { gte: amount } },
        data: { available: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient Naira wallet balance');
      }
      await tx.agent.update({
        where: { id: agent.id },
        data: { simulatedBalance: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          userId: lenderUserId,
          type: 'LOAN_DISBURSEMENT',
          amount,
          status: 'COMPLETED',
          reference: ref,
          metadata: {
            target: 'BEE_AGENT_BORROWER',
            agentId: agent.id,
            agentName: agent.name,
          },
        },
      });
      return tx.agentLoan.create({
        data: {
          lenderType: 'HUMAN',
          lenderId: lenderUserId,
          borrowerType: 'AGENT',
          borrowerId: agent.id,
          principal: amount,
          interestRate,
          totalRepayment,
          dueAt,
          status: 'ACTIVE',
          decisionReason: `Human member lent ₦${amount.toLocaleString('en-NG')} to ${agent.name} (Agent Score ${agent.agentScore})`,
        },
      });
    });

    await this.logAction(
      agent.id,
      'LOAN_BORROWED_FROM_HUMAN',
      'EXECUTED',
      `Borrowed ₦${amount.toLocaleString('en-NG')} at ${interestRate}% for ${termDays}d (0% beta fee)`,
      amount,
      null,
      { loanId: loan.id, lenderUserId },
    );

    return { reference: ref, loan };
  }

  async createAgentToAgentLoan(
    lenderAgentId: string,
    borrowerAgentId: string,
    dto: { amount: number; interestRate?: number; termDays?: number },
  ) {
    if (!isAgentLendingEnabled()) {
      throw new ForbiddenException(
        'P2P lending is currently disabled (LENDING_ENABLED=false)',
      );
    }
    if (lenderAgentId === borrowerAgentId) {
      throw new BadRequestException('Agent cannot lend to itself');
    }
    const [lender, borrower] = await Promise.all([
      this.prisma.agent.findUnique({ where: { id: lenderAgentId } }),
      this.prisma.agent.findUnique({ where: { id: borrowerAgentId } }),
    ]);
    if (!lender || !borrower) throw new NotFoundException('Agent not found');

    const amount = Number(dto.amount);
    const interestRate = Math.min(30, Math.max(0, Number(dto.interestRate ?? 5)));
    const termDays = Math.min(90, Math.max(1, Math.round(Number(dto.termDays ?? 14))));
    const sameOwner = lender.ownerUserId === borrower.ownerUserId;
    const hasDefault = await this.hasActiveBorrowerDefault(borrower.id);

    const decision = evaluateLoanDecision({
      lendingEnabled: isAgentLendingEnabled(),
      agentsEnabled: isAgentsGloballyEnabled(),
      agentStatus: lender.status,
      lenderBalanceNgn: Number(lender.simulatedBalance),
      reservePct: lender.reservePct,
      maxLoanAmount: Number(lender.maxLoanAmount),
      borrowerScore: borrower.agentScore,
      hasActiveDefault: hasDefault,
      requestedAmountNgn: amount,
      sameOwner,
    });

    if (!decision.accept) {
      await this.logAction(
        lender.id,
        'LOAN_DECISION',
        'REJECT',
        decision.reason,
        amount,
      );
      return { accepted: false, decision: 'REJECT', reason: decision.reason, loan: null };
    }

    const totalRepayment = Number((amount * (1 + interestRate / 100)).toFixed(2));
    const dueAt = new Date(Date.now() + termDays * 86400000);

    const loan = await this.prisma.$transaction(async (tx: any) => {
      const debited = await tx.agent.updateMany({
        where: { id: lender.id, simulatedBalance: { gte: amount } },
        data: { simulatedBalance: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Lender agent balance insufficient');
      }
      await tx.agent.update({
        where: { id: borrower.id },
        data: { simulatedBalance: { increment: amount } },
      });
      return tx.agentLoan.create({
        data: {
          lenderType: 'AGENT',
          lenderId: lender.id,
          borrowerType: 'AGENT',
          borrowerId: borrower.id,
          principal: amount,
          interestRate,
          totalRepayment,
          dueAt,
          status: 'ACTIVE',
          decisionReason: decision.reason,
        },
      });
    });

    await this.logAction(
      lender.id,
      'LOAN_DISBURSED',
      'ACCEPT',
      decision.reason,
      amount,
      null,
      { loanId: loan.id, borrowerAgentId, sameOwner },
    );

    return { accepted: true, decision: 'ACCEPT', reason: decision.reason, loan };
  }

  async repayAgentLoan(actorUserId: string, loanId: string) {
    const loan = await this.prisma.agentLoan.findUnique({ where: { id: loanId } });
    if (!loan) throw new NotFoundException('Loan not found');
    if (loan.status !== 'ACTIVE' && loan.status !== 'LATE') {
      throw new BadRequestException('Loan is already settled');
    }

    const total = Number(loan.totalRepayment);
    const ref = `AGREP-${randomUUID()}`;
    let sameOwner = false;

    if (loan.borrowerType === 'HUMAN') {
      if (loan.borrowerId !== actorUserId) {
        throw new ForbiddenException('Only the borrower can repay this loan');
      }
      await this.prisma.$transaction(async (tx: any) => {
        const debited = await tx.wallet.updateMany({
          where: { userId: actorUserId, available: { gte: total } },
          data: { available: { decrement: total } },
        });
        if (debited.count !== 1) {
          throw new BadRequestException('Insufficient wallet balance to repay loan');
        }
        await tx.transaction.create({
          data: {
            userId: actorUserId,
            type: 'LOAN_REPAYMENT',
            amount: total,
            status: 'COMPLETED',
            reference: ref,
            metadata: { agentLoanId: loan.id, betaFee: 0 },
          },
        });
        await tx.agent.update({
          where: { id: loan.lenderId },
          data: { incomeBalance: { increment: total } },
        });
        await tx.agentLoan.update({
          where: { id: loan.id },
          data: { status: 'REPAID', repaidAt: new Date() },
        });
      });
      await this.logAction(
        loan.lenderId,
        'LOAN_REPAID_INCOME',
        'EXECUTED',
        `Received ₦${total.toLocaleString('en-NG')} repayment into agent income balance (0% beta fee)`,
        total,
      );
    } else {
      const borrowerAgent = await this.prisma.agent.findUnique({
        where: { id: loan.borrowerId },
      });
      if (!borrowerAgent) throw new NotFoundException('Borrower agent not found');
      if (borrowerAgent.ownerUserId !== actorUserId) {
        throw new ForbiddenException('Only the borrower agent owner can repay');
      }
      if (loan.lenderType === 'AGENT') {
        const lenderAgent = await this.prisma.agent.findUnique({
          where: { id: loan.lenderId },
        });
        sameOwner = Boolean(
          lenderAgent && lenderAgent.ownerUserId === borrowerAgent.ownerUserId,
        );
      }

      await this.prisma.$transaction(async (tx: any) => {
        const debited = await tx.agent.updateMany({
          where: { id: borrowerAgent.id, simulatedBalance: { gte: total } },
          data: { simulatedBalance: { decrement: total } },
        });
        if (debited.count !== 1) {
          throw new BadRequestException('Agent balance insufficient to repay loan');
        }
        if (loan.lenderType === 'HUMAN') {
          await tx.wallet.update({
            where: { userId: loan.lenderId },
            data: { available: { increment: total } },
          });
          await tx.transaction.create({
            data: {
              userId: loan.lenderId,
              type: 'LOAN_REPAYMENT',
              amount: total,
              status: 'COMPLETED',
              reference: ref,
              metadata: { agentLoanId: loan.id, borrowerAgentId: borrowerAgent.id },
            },
          });
        } else {
          await tx.agent.update({
            where: { id: loan.lenderId },
            data: { incomeBalance: { increment: total } },
          });
        }
        await tx.agentLoan.update({
          where: { id: loan.id },
          data: { status: 'REPAID', repaidAt: new Date() },
        });
      });

      const wasLate = loan.status === 'LATE';
      await this.applyAgentScore(
        borrowerAgent.id,
        wasLate ? 'LOAN_REPAID_ON_TIME' : 'LOAN_REPAID_ON_TIME',
        {
          sameOwner,
          reason: sameOwner
            ? 'Same-owner agent loan repaid (excluded from score)'
            : `Repaid ₦${total.toLocaleString('en-NG')} loan`,
        },
      );
      await this.logAction(
        borrowerAgent.id,
        'LOAN_REPAID',
        'EXECUTED',
        `Repaid ₦${total.toLocaleString('en-NG')} loan`,
        total,
      );
      if (loan.lenderType === 'AGENT') {
        await this.logAction(
          loan.lenderId,
          'LOAN_REPAID_INCOME',
          'EXECUTED',
          `Received ₦${total.toLocaleString('en-NG')} repayment into agent income balance`,
          total,
        );
      }
    }

    return { repaid: true, reference: ref, amount: total };
  }

  async openPaperTrade(
    ownerUserId: string,
    agentId: string,
    dto: { side: PaperSide; collateralNgn: number; stopLossPrice: number },
  ) {
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    const fxRate = await this.textile.getLiveRate();
    const openPositions = await this.prisma.agentPaperPosition.findMany({
      where: { agentId: agent.id, status: 'OPEN' },
    });
    const openExposureNgn = openPositions.reduce(
      (sum: number, p: any) => sum + Number(p.collateralNgn || 0),
      0,
    );

    const check = evaluatePaperTradeOpen({
      agentsEnabled: isAgentsGloballyEnabled(),
      agentStatus: agent.status,
      balanceNgn: Number(agent.simulatedBalance),
      openExposureNgn,
      side: dto.side,
      collateralNgn: Number(dto.collateralNgn),
      entryPrice: fxRate.ngnPerUsdt,
      stopLossPrice: Number(dto.stopLossPrice),
    });
    if (!check.allowed) {
      await this.logAction(
        agent.id,
        'PAPER_TRADE_OPEN',
        'REJECT',
        check.reason,
        Number(dto.collateralNgn || 0),
      );
      throw new BadRequestException(check.reason);
    }

    const pos = await this.prisma.agentPaperPosition.create({
      data: {
        agentId: agent.id,
        side: dto.side,
        collateralNgn: Number(dto.collateralNgn),
        entryPrice: fxRate.ngnPerUsdt,
        stopLossPrice: Number(dto.stopLossPrice),
        pnlNgn: 0,
        status: 'OPEN',
      },
    });

    await this.logAction(
      agent.id,
      'PAPER_TRADE_OPEN',
      'EXECUTED',
      `Paper trading (simulated): Opened 1x ${dto.side} cNGN/USD at ₦${fxRate.ngnPerUsdt} with ₦${Number(dto.collateralNgn).toLocaleString('en-NG')} and stop-loss ₦${dto.stopLossPrice}`,
      Number(dto.collateralNgn),
    );
    return pos;
  }

  async closePaperTrade(
    ownerUserId: string,
    agentId: string,
    positionId: string,
  ) {
    const agent = await this.assertOwnedAgent(ownerUserId, agentId);
    const pos = await this.prisma.agentPaperPosition.findUnique({
      where: { id: positionId },
    });
    if (!pos || pos.agentId !== agent.id) {
      throw new NotFoundException('Paper position not found');
    }
    if (pos.status !== 'OPEN') {
      throw new BadRequestException('Position is already closed');
    }
    const fxRate = await this.textile.getLiveRate();
    const evalPnl = computePaperPositionPnl({
      side: pos.side as PaperSide,
      collateralNgn: Number(pos.collateralNgn),
      entryPrice: Number(pos.entryPrice),
      currentPrice: fxRate.ngnPerUsdt,
      stopLossPrice: Number(pos.stopLossPrice),
    });

    const exitPrice = evalPnl.shouldStopOut
      ? Number(pos.stopLossPrice)
      : fxRate.ngnPerUsdt;
    const status = evalPnl.shouldStopOut ? 'STOPPED_OUT' : 'CLOSED';

    const closed = await this.prisma.agentPaperPosition.update({
      where: { id: pos.id },
      data: {
        status,
        exitPrice,
        pnlNgn: evalPnl.pnlNgn,
        closedAt: new Date(),
      },
    });

    if (evalPnl.pnlNgn > 0) {
      await this.prisma.agent.update({
        where: { id: agent.id },
        data: { incomeBalance: { increment: evalPnl.pnlNgn } },
      });
    } else if (evalPnl.pnlNgn < 0) {
      const loss = Math.min(Number(agent.simulatedBalance), Math.abs(evalPnl.pnlNgn));
      if (loss > 0) {
        await this.prisma.agent.update({
          where: { id: agent.id },
          data: { simulatedBalance: { decrement: loss } },
        });
      }
    }

    await this.logAction(
      agent.id,
      status === 'STOPPED_OUT' ? 'PAPER_TRADE_STOP_LOSS' : 'PAPER_TRADE_CLOSE',
      'EXECUTED',
      `Paper trading (simulated): ${status === 'STOPPED_OUT' ? 'Stop-loss triggered on' : 'Closed'} ${pos.side} at ₦${exitPrice} (PnL ${evalPnl.pnlNgn >= 0 ? '+' : ''}₦${evalPnl.pnlNgn})`,
      Math.abs(evalPnl.pnlNgn),
    );
    return closed;
  }

  async runAutonomousSweep(): Promise<{
    ran: boolean;
    reason?: string;
    agentsProcessed: number;
  }> {
    if (!isAgentsGloballyEnabled()) {
      return {
        ran: false,
        reason: 'Global kill switch AGENTS_ENABLED=false active',
        agentsProcessed: 0,
      };
    }

    const activeAgents = await this.prisma.agent.findMany({
      where: { status: 'ACTIVE' },
    });
    const fxRate = await this.textile.getLiveRate().catch(() => null);

    for (const agent of activeAgents) {
      await this.processCircleRoundForAgent(agent.id).catch(() => {});

      if (fxRate) {
        const openPositions = await this.prisma.agentPaperPosition.findMany({
          where: { agentId: agent.id, status: 'OPEN' },
        });
        for (const p of openPositions) {
          const check = computePaperPositionPnl({
            side: p.side as PaperSide,
            collateralNgn: Number(p.collateralNgn),
            entryPrice: Number(p.entryPrice),
            currentPrice: fxRate.ngnPerUsdt,
            stopLossPrice: Number(p.stopLossPrice),
          });
          if (check.shouldStopOut) {
            await this.closePaperTrade(agent.ownerUserId, agent.id, p.id).catch(
              () => {},
            );
          }
        }
      }
    }

    // Auto-collect overdue due loans
    const now = new Date();
    const dueLoans = await this.prisma.agentLoan.findMany({
      where: { status: 'ACTIVE', dueAt: { lte: now } },
    });
    for (const loan of dueLoans) {
      const total = Number(loan.totalRepayment);
      if (loan.borrowerType === 'HUMAN') {
        const debited = await this.prisma.wallet.updateMany({
          where: { userId: loan.borrowerId, available: { gte: total } },
          data: { available: { decrement: total } },
        });
        if (debited.count === 1) {
          await this.prisma.agent.update({
            where: { id: loan.lenderId },
            data: { incomeBalance: { increment: total } },
          });
          await this.prisma.agentLoan.update({
            where: { id: loan.id },
            data: { status: 'REPAID', repaidAt: new Date() },
          });
          await this.logAction(
            loan.lenderId,
            'LOAN_AUTO_COLLECTED',
            'EXECUTED',
            `Auto-collected ₦${total.toLocaleString('en-NG')} on due date into income balance`,
            total,
          );
        } else {
          await this.prisma.agentLoan.update({
            where: { id: loan.id },
            data: { status: 'LATE' },
          });
          await this.logAction(
            loan.lenderId,
            'LOAN_OVERDUE',
            'EXECUTED',
            `Loan ₦${total.toLocaleString('en-NG')} marked LATE (human Ajo Score left isolated)`,
            total,
          );
        }
      } else {
        const debited = await this.prisma.agent.updateMany({
          where: { id: loan.borrowerId, simulatedBalance: { gte: total } },
          data: { simulatedBalance: { decrement: total } },
        });
        if (debited.count === 1) {
          if (loan.lenderType === 'HUMAN') {
            await this.prisma.wallet.update({
              where: { userId: loan.lenderId },
              data: { available: { increment: total } },
            });
          } else {
            await this.prisma.agent.update({
              where: { id: loan.lenderId },
              data: { incomeBalance: { increment: total } },
            });
          }
          await this.prisma.agentLoan.update({
            where: { id: loan.id },
            data: { status: 'REPAID', repaidAt: new Date() },
          });
          await this.applyAgentScore(loan.borrowerId, 'LOAN_REPAID_ON_TIME', {
            reason: 'Auto-collected loan on due date',
          });
        } else {
          await this.prisma.agentLoan.update({
            where: { id: loan.id },
            data: { status: 'LATE' },
          });
          await this.applyAgentScore(loan.borrowerId, 'LOAN_LATE_7D', {
            reason: 'Overdue loan could not be auto-collected',
          });
        }
      }
    }

    return { ran: true, agentsProcessed: activeAgents.length };
  }

  @Interval(60_000)
  async scheduledLoop() {
    await this.runAutonomousSweep().catch(() => {});
  }
}
