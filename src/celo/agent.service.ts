import {
  Controller,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ethers } from 'ethers';
import { PrismaService } from '../prisma.service';
import { CeloService, resolveCeloBuilderTag } from './celo.service';
import { CELO_TEXTILE_CONTRACTS, TextileService } from './textile.service';

export const ERC8004_MAINNET = {
  chainId: 42220,
  identityRegistry: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
  reputationRegistry: '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63',
} as const;

const IDENTITY_ABI = [
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function tokenURI(uint256 tokenId) view returns (string)',
];

export interface AgentRunRecord {
  id: string;
  kind: 'FX_QUOTE' | 'CIRCLE_CHECK' | 'CYCLE_SETTLEMENT' | 'CNGN_PAYOUT';
  title: string;
  summary: string;
  ngnPerUsdt?: number;
  amountNgn?: number;
  txHash?: string;
  tagged?: boolean;
  createdAt: string;
}

@Injectable()
export class CeloAgentService {
  private runs: AgentRunRecord[] = [];
  private verified8004Cache: {
    at: number;
    agentId: string;
    owner?: string;
    agentUri?: string;
  } | null = null;

  constructor(
    private prisma: PrismaService,
    private celo: CeloService,
    private textile: TextileService,
  ) {}

  getAgentWalletAddress(): string | null {
    const explicit = (process.env.CELO_AGENT_WALLET || '').trim();
    if (explicit && ethers.isAddress(explicit)) {
      return ethers.getAddress(explicit);
    }
    const key = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();
    if (key) {
      try {
        return new ethers.Wallet(key).address;
      } catch {
        return null;
      }
    }
    return null;
  }

  getAgentId(): string | null {
    const raw = (process.env.CELO_ERC8004_AGENT_ID || '').trim();
    return /^\d+$/.test(raw) ? raw : null;
  }

  private pushRun(run: Omit<AgentRunRecord, 'id' | 'createdAt'>) {
    const item: AgentRunRecord = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...run,
    };
    this.runs.unshift(item);
    if (this.runs.length > 25) {
      this.runs.length = 25;
    }
    return item;
  }

  private async lookupOnChain8004(agentId: string | null) {
    if (!agentId) return null;
    if (
      this.verified8004Cache &&
      this.verified8004Cache.agentId === agentId &&
      Date.now() - this.verified8004Cache.at < 60_000
    ) {
      return this.verified8004Cache;
    }
    try {
      const rpc = process.env.CELO_RPC_URL || 'https://forno.celo.org';
      const provider = new ethers.JsonRpcProvider(rpc);
      const registry = new ethers.Contract(
        ERC8004_MAINNET.identityRegistry,
        IDENTITY_ABI,
        provider,
      );
      const [owner, agentUri] = await Promise.all([
        registry.ownerOf(BigInt(agentId)),
        registry.tokenURI(BigInt(agentId)).catch(() => ''),
      ]);
      this.verified8004Cache = {
        at: Date.now(),
        agentId,
        owner: String(owner),
        agentUri: String(agentUri || ''),
      };
      return this.verified8004Cache;
    } catch {
      return null;
    }
  }

  async getStatus(baseUrl?: string) {
    const [rate, celoStatus, recentTransfers] = await Promise.all([
      this.textile.getLiveRate(),
      Promise.resolve(this.celo.status()),
      this.prisma.celoTransfer
        .findMany({ orderBy: { createdAt: 'desc' }, take: 5 })
        .catch(() => []),
    ]);

    const agentId = this.getAgentId();
    const onChain = await this.lookupOnChain8004(agentId);
    const agentWallet = onChain?.owner || this.getAgentWalletAddress();
    const origin = (
      process.env.PUBLIC_APP_URL ||
      baseUrl ||
      'https://ajo-comfi-vibe-coded.onrender.com'
    ).replace(/\/$/, '');

    return {
      agentName: 'AJO ComFi Settlement & FX Agent',
      network: celoStatus.network,
      chainId: celoStatus.chainId,
      erc8004: {
        identityRegistry: ERC8004_MAINNET.identityRegistry,
        reputationRegistry: ERC8004_MAINNET.reputationRegistry,
        agentId,
        verifiedOnChain: Boolean(onChain?.owner),
        agentWallet,
        scanUrl: agentId
          ? `https://8004scan.io/agents/celo/${agentId}`
          : null,
        registrationUrl: `${origin}/.well-known/agent-registration.json`,
        agentCardUrl: `${origin}/.well-known/agent-card.json`,
      },
      attribution: {
        standard: 'ERC-8021',
        sdk: '@celo/attribution-tags',
        configured: Boolean(resolveCeloBuilderTag()),
      },
      textileFx: {
        rate,
        contracts: CELO_TEXTILE_CONTRACTS,
      },
      recentRuns: this.runs,
      recentOnChainTransfers: recentTransfers.map((t: any) => ({
        id: t.id,
        direction: t.direction,
        txHash: t.txHash,
        amountNgn: Number(t.amountNgn),
        status: t.status,
        createdAt: t.createdAt,
      })),
    };
  }

  async evaluateCorridorAndCircles() {
    const [rate, activeCircles, fillingCircles] = await Promise.all([
      this.textile.getLiveRate(),
      this.prisma.community.count({ where: { status: 'ACTIVE' } }).catch(() => 0),
      this.prisma.community.count({ where: { status: 'FILLING' } }).catch(() => 0),
    ]);

    const run = this.pushRun({
      kind: 'CIRCLE_CHECK',
      title: 'Corridor & circle health check',
      summary: `Quoted Textile FX on Celo (1 USDT = ₦${rate.ngnPerUsdt.toLocaleString('en-NG')}). Monitored ${activeCircles} active and ${fillingCircles} filling Ajo circles ready for cNGN settlement.`,
      ngnPerUsdt: rate.ngnPerUsdt,
      tagged: Boolean(resolveCeloBuilderTag()),
    });

    return { rate, activeCircles, fillingCircles, run };
  }

  async onCycleCompleted(
    communityName: string,
    cycle: number,
    potAmountNgn: number,
    recipientUsername?: string,
  ) {
    try {
      const rate = await this.textile.getLiveRate();
      const usdtEq = Number((potAmountNgn / rate.ngnPerUsdt).toFixed(2));
      this.pushRun({
        kind: 'CYCLE_SETTLEMENT',
        title: `Cycle ${cycle} pot ready (${communityName})`,
        summary: `Settled ₦${potAmountNgn.toLocaleString('en-NG')} (${usdtEq} USDT equiv. at Textile FX ₦${rate.ngnPerUsdt}/USDT)${recipientUsername ? ` for @${recipientUsername}` : ''}. Eligible for tagged Celo cNGN payout.`,
        ngnPerUsdt: rate.ngnPerUsdt,
        amountNgn: potAmountNgn,
        tagged: Boolean(resolveCeloBuilderTag()),
      });
    } catch {
      // never disrupt Ajo cycle completion
    }
  }

  async settlePayoutOnChain(
    userId: string,
    toAddress: string,
    amountNgn: number,
  ) {
    const rate = await this.textile.getLiveRate();
    const res = await this.celo.withdraw(userId, toAddress, amountNgn);
    const run = this.pushRun({
      kind: 'CNGN_PAYOUT',
      title: 'On-chain cNGN payout settled',
      summary: `Sent ₦${amountNgn.toLocaleString('en-NG')} cNGN on Celo Mainnet to ${toAddress.slice(0, 6)}...${toAddress.slice(-4)} (${(amountNgn / rate.ngnPerUsdt).toFixed(2)} USDT equiv.).`,
      ngnPerUsdt: rate.ngnPerUsdt,
      amountNgn,
      txHash: res.txHash,
      tagged: Boolean(resolveCeloBuilderTag()),
    });
    return { ...res, agentRun: run };
  }

  buildRegistrationJson(origin: string) {
    const agentId = this.getAgentId();
    const agentWallet = this.getAgentWalletAddress();
    return {
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name: 'AJO ComFi Settlement & FX Agent',
      description:
        'Autonomous Ajo/Esusu rotating savings coordinator and Textile FX (USDT <-> cNGN) settlement agent on Celo Mainnet.',
      image: `${origin}/assets/aistudio/IMG_20261004_143711_e1ec58e6.jpg`,
      services: [
        { name: 'web', endpoint: origin },
        {
          name: 'A2A',
          endpoint: `${origin}/.well-known/agent-card.json`,
          version: '0.3.0',
        },
        {
          name: 'corridor-api',
          endpoint: `${origin}/celo/fx/rate`,
        },
        ...(agentWallet
          ? [{ name: 'wallet', endpoint: `eip155:42220:${agentWallet}` }]
          : []),
      ],
      x402Support: false,
      active: true,
      supportedTrust: ['reputation'],
      ...(agentId
        ? {
            registrations: [
              {
                agentId: Number(agentId),
                agentRegistry: `eip155:42220:${ERC8004_MAINNET.identityRegistry}`,
              },
            ],
          }
        : {}),
    };
  }

  async buildBeeAgentRegistrationJson(origin: string, agentId: string) {
    const cleanId = agentId.replace(/\.json$/i, '').trim();
    const bee = await (this.prisma as any).agent
      ?.findUnique({ where: { id: cleanId } })
      .catch(() => null);
    if (!bee) {
      throw new NotFoundException('Bee Agent registration not found');
    }
    const registryId = bee.erc8004AgentId || this.getAgentId();
    return {
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name: `${bee.name} (AJO ComFi Bee Agent)`,
      description: `Autonomous Bee Agent participating in AJO ComFi rotating savings circles, agent-human lending, and Textile FX paper trading on Celo. Agent Score: ${bee.agentScore}/1000.`,
      image: `${origin}/assets/aistudio/IMG_20261004_143711_e1ec58e6.jpg`,
      services: [
        { name: 'web', endpoint: origin },
        {
          name: 'A2A',
          endpoint: `${origin}/.well-known/agent-card.json`,
          version: '0.3.0',
        },
        { name: 'wallet', endpoint: `eip155:42220:${bee.walletAddress}` },
      ],
      x402Support: false,
      active: bee.status === 'ACTIVE',
      supportedTrust: ['reputation'],
      agentScore: Number(bee.agentScore),
      status: bee.status,
      ...(registryId && /^\d+$/.test(String(registryId))
        ? {
            registrations: [
              {
                agentId: Number(registryId),
                agentRegistry: `eip155:42220:${ERC8004_MAINNET.identityRegistry}`,
              },
            ],
          }
        : {}),
    };
  }

  buildAgentCard(origin: string) {
    return {
      name: 'AJO ComFi Settlement & FX Agent',
      description:
        'Coordinates Nigerian Ajo/ROSCA rotating savings circles, quotes live USDT <-> cNGN on Textile FX (Celo Mainnet), and dispatches ERC-8021 tagged cNGN payouts.',
      url: origin,
      version: '1.0.0',
      capabilities: {
        streaming: false,
        pushNotifications: false,
      },
      skills: [
        {
          id: 'textile-fx-cngn-quote',
          name: 'Textile FX USDT/cNGN Quote',
          description:
            'Fetches live Celo Mainnet (42220) RFQ preview quotes for USDT <-> cNGN via Textile FX.',
        },
        {
          id: 'ajo-cycle-cngn-settlement',
          name: 'Ajo Cycle cNGN Payout Settlement',
          description:
            'Settles Ajo circle payouts on Celo Mainnet in cNGN with ERC-8021 transaction attribution.',
        },
      ],
    };
  }
}

@Controller('.well-known')
export class WellKnownAgentController {
  constructor(private agent: CeloAgentService) {}

  private originFromReq(req: any): string {
    const envUrl = (process.env.PUBLIC_APP_URL || '').trim();
    if (envUrl) return envUrl.replace(/\/$/, '');
    const proto =
      req.headers?.['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers?.host;
    return host
      ? `${proto}://${host}`
      : 'https://ajo-comfi-vibe-coded.onrender.com';
  }

  @Get('agent-registration.json')
  @Header('Access-Control-Allow-Origin', '*')
  registration(@Req() req: any) {
    return this.agent.buildRegistrationJson(this.originFromReq(req));
  }

  @Get('agent-registration/:file')
  @Header('Access-Control-Allow-Origin', '*')
  beeRegistration(@Param('file') file: string, @Req() req: any) {
    return this.agent.buildBeeAgentRegistrationJson(
      this.originFromReq(req),
      file,
    );
  }

  @Get('agent-card.json')
  @Header('Access-Control-Allow-Origin', '*')
  agentCard(@Req() req: any) {
    return this.agent.buildAgentCard(this.originFromReq(req));
  }
}
