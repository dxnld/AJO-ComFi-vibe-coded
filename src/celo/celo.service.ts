import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { toDataSuffix } from '@celo/attribution-tags';
import { ethers } from 'ethers';
import { PrismaService } from '../prisma.service';
import { assertWithin, assertBalanceCap } from '../kyc/limits';
import { TextileService } from './textile.service';
import { batchItems, computeScanChunks } from './deposit-scanner';

const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function transfer(address to, uint256 value) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
];

const CELO_MAINNET_CHAIN_ID = 42220;
const CELO_MAINNET_RPC = 'https://forno.celo.org';
const CELO_MAINNET_CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const CELO_MAINNET_USDC = '0xcebA9300f2b948710d2653dD7B07f33A8B32118C';
const CELO_SEPOLIA_RPC = 'https://forno.celo-sepolia.celo-testnet.org';
const CELO_SEPOLIA_CNGN = '0x25ee8dCcDcF1b028FDC68dcFa89333c51A5C5335';

export const DEFAULT_CELO_BUILDER_TAG = 'celo_691a2f18554c';

export function resolveCeloBuilderTag(
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const trimmed = (raw || '').trim();
  return trimmed || DEFAULT_CELO_BUILDER_TAG;
}

export function getCeloAttributionSuffixHex(
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const tag = resolveCeloBuilderTag(raw);
  const cleanedHex = tag.replace(/^0x/i, '');
  if (
    /^[0-9a-fA-F]+8021802180218021$/i.test(cleanedHex) &&
    cleanedHex.length % 2 === 0
  ) {
    return cleanedHex;
  }
  const codes = tag
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const effectiveCodes = codes.length > 0 ? codes : [DEFAULT_CELO_BUILDER_TAG];
  return toDataSuffix(
    effectiveCodes.length === 1 ? effectiveCodes[0] : effectiveCodes,
  ).replace(/^0x/i, '');
}

export function appendAttributionSuffix(
  data: string,
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const suffixHex = getCeloAttributionSuffixHex(raw);
  return `${data}${suffixHex}`;
}

@Injectable()
export class CeloService implements OnModuleInit, OnModuleDestroy {
  private scanTimer?: NodeJS.Timeout;
  private scanning = false;

  constructor(
    private prisma: PrismaService,
    private textile: TextileService,
  ) {}

  isEnabled(): boolean {
    return process.env.CELO_ENABLED !== 'false';
  }

  private config() {
    const chainId = Number(process.env.CELO_CHAIN_ID || CELO_MAINNET_CHAIN_ID);
    const mainnet = chainId === CELO_MAINNET_CHAIN_ID;
    return {
      enabled: this.isEnabled(),
      chainId,
      network: mainnet ? 'Celo Mainnet' : 'Celo Sepolia Testnet',
      explorerUrl: mainnet ? 'https://celoscan.io' : 'https://sepolia.celoscan.io',
      rpcUrl:
        process.env.CELO_RPC_URL ||
        (mainnet ? CELO_MAINNET_RPC : CELO_SEPOLIA_RPC),
      cngnAddress:
        process.env.CELO_CNGN_ADDRESS ||
        (mainnet ? CELO_MAINNET_CNGN : CELO_SEPOLIA_CNGN),
      usdcAddress:
        process.env.CELO_USDC_ADDRESS || (mainnet ? CELO_MAINNET_USDC : ''),
      depositConfigured: Boolean(process.env.CELO_MASTER_MNEMONIC),
      withdrawConfigured: Boolean((process.env.CELO_TREASURY_PRIVATE_KEY || '').trim()),
      attributionConfigured: Boolean(resolveCeloBuilderTag()),
      minWithdraw: 500,
      maxWithdraw: 50000,
    };
  }

  status() {
    const { rpcUrl: _rpc, ...publicStatus } = this.config();
    return publicStatus;
  }

  onModuleInit() {
    this.scanTimer = setInterval(() => {
      const cfg = this.config();
      if (cfg.enabled && cfg.depositConfigured && cfg.rpcUrl && cfg.cngnAddress) {
        void this.scanDeposits().catch(() => {});
      }
    }, 30000);
    this.scanTimer.unref();
  }

  onModuleDestroy() {
    if (this.scanTimer) clearInterval(this.scanTimer);
  }

  async transfers(userId: string) {
    const rows = await this.prisma.celoTransfer.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return rows.map((r: any) => ({
      ...r,
      asset: r.asset || 'CNGN',
      amountAsset:
        r.amountAsset !== null && r.amountAsset !== undefined
          ? Number(r.amountAsset)
          : Number(r.amountNgn || 0),
      amountNgn: Number(r.amountNgn || 0),
    }));
  }

  async getDepositAddress(userId: string) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo cNGN rail is currently disabled');
    }
    const existing = await this.prisma.celoAddress.findUnique({ where: { userId } });
    if (existing) {
      return {
        address: existing.address,
        ...this.status(),
      };
    }

    const mnemonic = process.env.CELO_MASTER_MNEMONIC;
    if (!mnemonic) {
      throw new BadRequestException(
        'Celo deposit address derivation requires CELO_MASTER_MNEMONIC to be configured on the server.',
      );
    }

    const all = await this.prisma.celoAddress.findMany({
      orderBy: { index: 'desc' },
      take: 1,
    });
    const nextIndex = all.length > 0 ? all[0].index + 1 : 0;
    const wallet = ethers.HDNodeWallet.fromPhrase(
      mnemonic,
      undefined,
      `m/44'/60'/0'/0/${nextIndex}`,
    );

    const created = await this.prisma.celoAddress.create({
      data: {
        userId,
        index: nextIndex,
        address: wallet.address,
      },
    });

    return {
      address: created.address,
      ...this.status(),
    };
  }

  async withdraw(userId: string, toAddress: string, amount: number) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo cNGN rail is currently disabled');
    }
    const cfg = this.config();
    if (!ethers.isAddress(toAddress)) {
      throw new BadRequestException('Invalid Celo (0x) wallet address');
    }
    if (amount < cfg.minWithdraw || amount > cfg.maxWithdraw) {
      throw new BadRequestException(
        `Celo withdrawal must be between ₦${cfg.minWithdraw.toLocaleString('en-NG')} and ₦${cfg.maxWithdraw.toLocaleString('en-NG')}`,
      );
    }
    const treasuryKey = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();
    if (!treasuryKey) {
      throw new BadRequestException('Celo treasury signer is not configured on the server');
    }

    await assertWithin(this.prisma, userId, 'WITHDRAWAL', amount);
    const reference = `CELO-${randomUUID()}`;

    await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: amount } },
        data: { available: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient balance');
      }
      await tx.transaction.create({
        data: {
          userId,
          type: 'WITHDRAWAL',
          amount,
          status: 'PENDING',
          reference,
          metadata: { rail: 'CELO_CNGN', toAddress, chainId: cfg.chainId },
        },
      });
    });

    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const signer = new ethers.Wallet(treasuryKey, provider);
      const token = new ethers.Contract(cfg.cngnAddress, ERC20_ABI, signer);
      const decimals = Number(await token.decimals());
      const value = ethers.parseUnits(amount.toFixed(Math.min(6, decimals)), decimals);
      const populated = await token.transfer.populateTransaction(
        toAddress,
        value,
      );
      populated.data = appendAttributionSuffix(populated.data);
      const txResp = await signer.sendTransaction(populated);
      await this.prisma.$transaction([
        this.prisma.celoTransfer.create({
          data: {
            userId,
            direction: 'WITHDRAWAL',
            txHash: txResp.hash,
            logIndex: 0,
            toAddress,
            asset: 'CNGN',
            amountAsset: amount,
            amountNgn: amount,
            status: 'COMPLETED',
          },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: {
            status: 'COMPLETED',
            metadata: { rail: 'CELO_CNGN', toAddress, txHash: txResp.hash, chainId: cfg.chainId },
          },
        }),
      ]);
      return {
        reference,
        txHash: txResp.hash,
        status: 'COMPLETED',
        amount,
        toAddress,
        currency: 'NGN',
      };
    } catch (err: any) {
      await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { available: { increment: amount } },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: { status: 'FAILED' },
        }),
      ]);
      throw new BadRequestException(err?.shortMessage || 'Celo transfer failed; balance refunded');
    }
  }

  async convertUsdcToNgn(userId: string, amountUsdc: number) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo digital asset rail is currently disabled');
    }
    if (!Number.isFinite(amountUsdc) || amountUsdc < 0.01 || amountUsdc > 100000) {
      throw new BadRequestException(
        'Conversion amount must be between 0.01 and 100,000 USDC',
      );
    }

    const quote = await this.textile.quoteUsdcToNgn(amountUsdc);
    if (!(quote.netNgn > 0)) {
      throw new BadRequestException('Conversion amount is too small');
    }

    await assertBalanceCap(this.prisma, userId, quote.netNgn);
    const reference = `CNV-${randomUUID()}`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, usdcBalance: { gte: quote.amountUsdc } },
        data: { usdcBalance: { decrement: quote.amountUsdc } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient USDC balance');
      }

      const wallet = await tx.wallet.update({
        where: { userId },
        data: { available: { increment: quote.netNgn } },
      });

      await tx.transaction.create({
        data: {
          userId,
          type: 'USDC_CONVERSION',
          amount: quote.netNgn,
          status: 'COMPLETED',
          reference,
          metadata: {
            rail: 'USDC_TO_NGN',
            asset: 'USDC',
            amountUsdc: quote.amountUsdc,
            rateNgnPerUsdc: quote.rateNgnPerUsdc,
            feeBps: quote.feeBps,
            feeUsdc: quote.feeUsdc,
            feeNgn: quote.feeNgn,
            grossNgn: quote.grossNgn,
            netNgn: quote.netNgn,
            source: quote.source,
          },
        },
      });

      return wallet;
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId,
          title: 'USDC converted to Naira',
          body: `Converted ${quote.amountUsdc} USDC to ₦${quote.netNgn.toLocaleString('en-NG')} in your AJO Naira wallet.`,
        },
      });
    } catch {
      // non-fatal
    }

    return {
      reference,
      status: 'COMPLETED',
      ...quote,
      available: Number(updated.available),
      usdcBalance: Number((updated as any).usdcBalance || 0),
      currency: 'NGN',
    };
  }

  private async scanTokenDeposits(
    provider: ethers.JsonRpcProvider,
    byAddr: Map<string, any>,
    confirmedBlock: number,
    chainId: number,
    asset: 'CNGN' | 'USDC',
    tokenAddress: string,
    cursorId: 'cngn' | 'usdc',
  ): Promise<number> {
    if (!tokenAddress || !ethers.isAddress(tokenAddress) || byAddr.size === 0) {
      return 0;
    }

    const cursor = await this.prisma.celoCursor.findUnique({ where: { id: cursorId } });
    const chunks = computeScanChunks(cursor?.lastBlock ?? null, confirmedBlock, 4000, 25);
    if (chunks.length === 0) return 0;

    const token = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
    const decimals = Number(await token.decimals());
    const addrBatches = batchItems(
      Array.from(byAddr.values()).map((a) => a.address),
      50,
    );

    let creditedCount = 0;

    for (const chunk of chunks) {
      for (const batch of addrBatches) {
        const filter = token.filters.Transfer(null, batch);
        const logs = await token.queryFilter(filter, chunk.fromBlock, chunk.toBlock);

        for (const log of logs) {
          const parsed = token.interface.parseLog(log);
          if (!parsed) continue;
          const to = String(parsed.args[1]).toLowerCase();
          const owner = byAddr.get(to);
          if (!owner) continue;

          const amountAsset = Number(ethers.formatUnits(parsed.args[2], decimals));
          if (!(amountAsset > 0)) continue;

          const txHash = log.transactionHash;
          const logIndex = log.index;
          const existing = await this.prisma.celoTransfer.findUnique({
            where: { txHash_logIndex: { txHash, logIndex } },
          });
          if (existing) continue;

          if (asset === 'CNGN') {
            await this.prisma.$transaction([
              this.prisma.celoTransfer.create({
                data: {
                  userId: owner.userId,
                  direction: 'DEPOSIT',
                  txHash,
                  logIndex,
                  toAddress: owner.address,
                  asset: 'CNGN',
                  amountAsset,
                  amountNgn: amountAsset,
                  status: 'COMPLETED',
                },
              }),
              this.prisma.wallet.update({
                where: { userId: owner.userId },
                data: { available: { increment: amountAsset } },
              }),
              this.prisma.transaction.create({
                data: {
                  userId: owner.userId,
                  type: 'DEPOSIT',
                  amount: amountAsset,
                  status: 'COMPLETED',
                  reference: `CNGN-${txHash.slice(0, 12)}-${logIndex}`,
                  metadata: {
                    rail: 'CELO_CNGN',
                    asset: 'CNGN',
                    txHash,
                    logIndex,
                    chainId,
                  },
                },
              }),
              this.prisma.notification.create({
                data: {
                  userId: owner.userId,
                  title: 'cNGN deposit received',
                  body: `₦${amountAsset.toLocaleString('en-NG')} has been credited to your wallet via Celo cNGN.`,
                },
              }),
            ]);
            creditedCount += 1;
          } else {
            await this.prisma.$transaction([
              this.prisma.celoTransfer.create({
                data: {
                  userId: owner.userId,
                  direction: 'DEPOSIT',
                  txHash,
                  logIndex,
                  toAddress: owner.address,
                  asset: 'USDC',
                  amountAsset,
                  amountNgn: 0,
                  status: 'COMPLETED',
                },
              }),
              this.prisma.wallet.update({
                where: { userId: owner.userId },
                data: { usdcBalance: { increment: amountAsset } },
              }),
              this.prisma.transaction.create({
                data: {
                  userId: owner.userId,
                  type: 'DEPOSIT',
                  amount: amountAsset,
                  status: 'COMPLETED',
                  reference: `USDC-${txHash.slice(0, 12)}-${logIndex}`,
                  metadata: {
                    rail: 'CELO_USDC',
                    asset: 'USDC',
                    amountUsdc: amountAsset,
                    txHash,
                    logIndex,
                    chainId,
                  },
                },
              }),
              this.prisma.notification.create({
                data: {
                  userId: owner.userId,
                  title: 'USDC received on Celo',
                  body: `${amountAsset.toLocaleString('en-US', { maximumFractionDigits: 6 })} USDC has been credited to your USDC balance on Celo.`,
                },
              }),
            ]);
            creditedCount += 1;
          }
        }
      }

      await this.prisma.celoCursor.upsert({
        where: { id: cursorId },
        create: { id: cursorId, lastBlock: chunk.toBlock },
        update: { lastBlock: chunk.toBlock },
      });
    }

    return creditedCount;
  }

  async scanDeposits(): Promise<{
    scanned: boolean;
    creditedCount: number;
    confirmedBlock?: number;
  }> {
    if (this.scanning) {
      return { scanned: false, creditedCount: 0 };
    }
    this.scanning = true;
    let creditedCount = 0;
    try {
      const cfg = this.config();
      if (!cfg.enabled || !cfg.depositConfigured || !cfg.rpcUrl) {
        return { scanned: false, creditedCount: 0 };
      }
      const addresses = await this.prisma.celoAddress.findMany();
      if (addresses.length === 0) {
        return { scanned: true, creditedCount: 0 };
      }

      const byAddr = new Map(addresses.map((a) => [a.address.toLowerCase(), a]));
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const latest = await provider.getBlockNumber();
      const confirmedBlock = latest - 5;
      if (confirmedBlock <= 0) {
        return { scanned: false, creditedCount: 0 };
      }

      creditedCount += await this.scanTokenDeposits(
        provider,
        byAddr,
        confirmedBlock,
        cfg.chainId,
        'CNGN',
        cfg.cngnAddress,
        'cngn',
      ).catch(() => 0);

      if (cfg.usdcAddress) {
        creditedCount += await this.scanTokenDeposits(
          provider,
          byAddr,
          confirmedBlock,
          cfg.chainId,
          'USDC',
          cfg.usdcAddress,
          'usdc',
        ).catch(() => 0);
      }

      return { scanned: true, creditedCount, confirmedBlock };
    } finally {
      this.scanning = false;
    }
  }

  async scanDepositsForUser(userId: string) {
    const scan = await this.scanDeposits();
    const [wallet, transfers] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId } }),
      this.transfers(userId),
    ]);
    return {
      ...scan,
      available: Number(wallet?.available ?? 0),
      usdcBalance: Number((wallet as any)?.usdcBalance ?? 0),
      transfers,
    };
  }
}
