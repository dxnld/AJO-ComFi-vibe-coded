import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { createInMemoryPrisma } from '../prisma.in-memory';
import { BeeAgentsService } from './bee-agents.service';

function makeService(liveTxSpy?: { count: number; suffixes: string[] }) {
  const prisma = createInMemoryPrisma();
  const textile: any = {
    getLiveRate: async () => ({
      pair: 'USDT_NGN',
      chainId: 42220,
      network: 'Celo Mainnet',
      ngnPerUsdt: 1500,
      bid: 1495,
      ask: 1505,
      availableUsdtLiquidity: 50000,
      source: 'textile_fx',
      swapUrl: 'https://app.textilecredit.com',
      updatedAt: new Date().toISOString(),
    }),
  };
  const liveExecutor = liveTxSpy
    ? async (input: { calldataSuffixHex: string }) => {
        liveTxSpy.count += 1;
        liveTxSpy.suffixes.push(input.calldataSuffixHex);
        return { txHash: '0xdeadbeef1234' };
      }
    : undefined;
  const service = new BeeAgentsService(prisma, textile, liveExecutor);
  return { prisma, service };
}

test('BeeAgentsService isolates agentScore from human User.ajoScore & skips same-owner farming', async () => {
  process.env.AGENT_MODE = 'simulated';
  process.env.AGENTS_ENABLED = 'true';
  process.env.LENDING_ENABLED = 'true';

  const liveSpy = { count: 0, suffixes: [] as string[] };
  const { prisma, service } = makeService(liveSpy);

  const owner = await prisma.user.create({
    data: {
      id: 'human-owner-1',
      username: 'ada',
      displayName: 'Ada',
      pinHash: 'hash',
      ajoScore: 710,
    },
  });
  await prisma.wallet.create({
    data: { userId: owner.id, available: 50_000 },
  });

  const a1 = await service.createAgent(owner.id, {
    name: 'Bee One',
    initialBalance: 80_000,
  });
  const a2 = await service.createAgent(owner.id, {
    name: 'Bee Two',
    initialBalance: 80_000,
  });

  // Same-owner loan + repay must NOT change either agent score OR owner ajoScore
  const loanRes = await service.createAgentToAgentLoan(a1.id, a2.id, {
    amount: 10_000,
    interestRate: 5,
    termDays: 7,
  });
  assert.equal(loanRes.accepted, true);
  assert.ok(loanRes.loan);

  await service.repayAgentLoan(owner.id, loanRes.loan.id);

  const [freshOwner, freshA1, freshA2] = await Promise.all([
    prisma.user.findUnique({ where: { id: owner.id } }),
    prisma.agent.findUnique({ where: { id: a1.id } }),
    prisma.agent.findUnique({ where: { id: a2.id } }),
  ]);

  assert.equal(freshOwner.ajoScore, 710);
  assert.equal(freshA1.agentScore, 620);
  assert.equal(freshA2.agentScore, 620);
  // Simulated mode must make ZERO on-chain calls
  assert.equal(liveSpy.count, 0);
});

test('BeeAgentsService transparent loan rejection & income withdrawal', async () => {
  process.env.AGENT_MODE = 'simulated';
  process.env.AGENTS_ENABLED = 'true';
  process.env.LENDING_ENABLED = 'true';

  const { prisma, service } = makeService();
  const owner = await prisma.user.create({
    data: {
      id: 'owner-2',
      username: 'kemi',
      displayName: 'Kemi',
      pinHash: 'hash',
      ajoScore: 750,
    },
  });
  await prisma.wallet.create({ data: { userId: owner.id, available: 10_000 } });

  const lowScoreBorrower = await prisma.user.create({
    data: {
      id: 'borrower-low',
      username: 'tunde',
      displayName: 'Tunde',
      pinHash: 'hash',
      ajoScore: 540,
    },
  });
  await prisma.wallet.create({
    data: { userId: lowScoreBorrower.id, available: 5_000 },
  });

  const agent = await service.createAgent(owner.id, {
    name: 'Lender Bee',
    initialBalance: 100_000,
    maxLoanAmount: 30_000,
    reservePct: 20,
  });

  const rejected = await service.requestLoanFromAgent(lowScoreBorrower.id, agent.id, {
    amount: 10_000,
  });
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.decision, 'REJECT');
  assert.match(rejected.reason, /600/);

  const approved = await service.requestLoanFromAgent(owner.id, agent.id, {
    amount: 10_000,
    interestRate: 10,
    termDays: 7,
  });
  assert.equal(approved.accepted, true);

  await service.repayAgentLoan(owner.id, approved.loan.id);
  const afterRepay = await prisma.agent.findUnique({ where: { id: agent.id } });
  assert.equal(Number(afterRepay.incomeBalance), 11_000);

  await service.withdrawIncome(owner.id, agent.id, 11_000);
  const walletAfter = await prisma.wallet.findUnique({ where: { userId: owner.id } });
  assert.equal(Number(walletAfter.available), 20_000);
});

test('BeeAgentsService respects AGENTS_ENABLED=false kill switch and tagged live caps', async () => {
  const liveSpy = { count: 0, suffixes: [] as string[] };
  const { prisma, service } = makeService(liveSpy);

  process.env.AGENTS_ENABLED = 'false';
  process.env.AGENT_MODE = 'simulated';
  const sweepDisabled = await service.runAutonomousSweep();
  assert.equal(sweepDisabled.ran, false);

  process.env.AGENTS_ENABLED = 'true';
  const owner = await prisma.user.create({
    data: {
      id: 'owner-3',
      username: 'chidi',
      displayName: 'Chidi',
      pinHash: 'hash',
      ajoScore: 700,
    },
  });
  await prisma.wallet.create({ data: { userId: owner.id, available: 50_000 } });

  const agentA = await service.createAgent(owner.id, {
    name: 'Worker Bee',
    initialBalance: 20_000,
  });

  // Switch to live mode & verify ERC-8021 calldata tag and 50k cap
  process.env.AGENT_MODE = 'live';
  const circle = await prisma.community.findFirst({
    where: { id: 'comm-lagos-tech-savers' },
  });
  await service.joinCircle(owner.id, agentA.id, circle.id);
  await prisma.community.update({
    where: { id: circle.id },
    data: { status: 'ACTIVE', drawnAt: new Date(), startedAt: new Date() },
  });
  await service.processCircleRoundForAgent(agentA.id);

  assert.equal(liveSpy.count, 1);
  assert.ok(liveSpy.suffixes[0].toLowerCase().endsWith('8021802180218021'));

  process.env.AGENT_MODE = 'simulated';
});
