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
import { assertWithin } from '../kyc/limits';

const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function transfer(address to, uint256 value) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
];

const CELO_MAINNET_CHAIN_ID = 42220;
const CELO_MAINNET_RPC = 'https://forno.celo.org';
const CELO_MAINNET_CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const CELO_SEPOLIA_RPC = 'https://forno.celo-sepolia.celo-testnet.org';
const CELO_SEPOLIA_CNGN = '0x25ee8dCcDcF1b028FDC68dcFa89333c51A5C5335';

@Injectable()
export class CeloService implements OnModuleInit, OnModuleDestroy {
  private scanTimer?: NodeJS.Timeout;
  private scanning = false;

  constructor(private prisma: PrismaService) {}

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
      depositConfigured: Boolean(process.env.CELO_MASTER_MNEMONIC),
      withdrawConfigured: Boolean(process.env.CELO_TREASURY_PRIVATE_KEY),
      attributionConfigured: Boolean((process.env.CELO_BUILDER_TAG || '').trim()),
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
    return this.prisma.celoTransfer.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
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
    const treasuryKey = process.env.CELO_TREASURY_PRIVATE_KEY;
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
      const rawTag = (process.env.CELO_BUILDER_TAG || '').trim();
      let suffixHex = '';
      if (rawTag) {
        const cleanedHex = rawTag.replace(/^0x/i, '');
        if (/^[0-9a-fA-F]+8021802180218021$/i.test(cleanedHex) && cleanedHex.length % 2 === 0) {
          suffixHex = cleanedHex;
        } else {
          const codes = rawTag
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          suffixHex = toDataSuffix(codes.length === 1 ? codes[0] : codes).replace(/^0x/i, '');
        }
      }
      let txResp: ethers.TransactionResponse;
      if (suffixHex) {
        const populated = await token.transfer.populateTransaction(toAddress, value);
        populated.data = `${populated.data}${suffixHex}`;
        txResp = await signer.sendTransaction(populated);
      } else {
        txResp = await token.transfer(toAddress, value);
      }
      await this.prisma.$transaction([
        this.prisma.celoTransfer.create({
          data: {
            userId,
            direction: 'WITHDRAWAL',
            txHash: txResp.hash,
            logIndex: 0,
            toAddress,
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

  async scanDeposits() {
    if (this.scanning) return;
    this.scanning = true;
    try {
      const cfg = this.config();
      const addresses = await this.prisma.celoAddress.findMany();
      if (addresses.length === 0) return;

      const byAddr = new Map(addresses.map((a) => [a.address.toLowerCase(), a]));
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const latest = await provider.getBlockNumber();
      const confirmedBlock = latest - 10;
      if (confirmedBlock <= 0) return;

      const cursor = await this.prisma.celoCursor.findUnique({ where: { id: 'cngn' } });
      const fromBlock = cursor ? cursor.lastBlock + 1 : Math.max(0, confirmedBlock - 500);
      if (fromBlock > confirmedBlock) return;

      const token = new ethers.Contract(cfg.cngnAddress, ERC20_ABI, provider);
      const decimals = Number(await token.decimals());
      const filter = token.filters.Transfer();
      const logs = await token.queryFilter(filter, fromBlock, confirmedBlock);

      for (const log of logs) {
        const parsed = token.interface.parseLog(log);
        if (!parsed) continue;
        const to = String(parsed.args[1]).toLowerCase();
        const owner = byAddr.get(to);
        if (!owner) continue;

        const amountNgn = Number(ethers.formatUnits(parsed.args[2], decimals));
        if (!(amountNgn > 0)) continue;

        const txHash = log.transactionHash;
        const logIndex = log.index;
        const existing = await this.prisma.celoTransfer.findUnique({
          where: { txHash_logIndex: { txHash, logIndex } },
        });
        if (existing) continue;

        await this.prisma.$transaction([
          this.prisma.celoTransfer.create({
            data: {
              userId: owner.userId,
              direction: 'DEPOSIT',
              txHash,
              logIndex,
              toAddress: owner.address,
              amountNgn,
              status: 'COMPLETED',
            },
          }),
          this.prisma.wallet.update({
            where: { userId: owner.userId },
            data: { available: { increment: amountNgn } },
          }),
          this.prisma.transaction.create({
            data: {
              userId: owner.userId,
              type: 'DEPOSIT',
              amount: amountNgn,
              status: 'COMPLETED',
              reference: `CNGN-${txHash.slice(0, 12)}-${logIndex}`,
              metadata: { rail: 'CELO_CNGN', txHash, logIndex, chainId: cfg.chainId },
            },
          }),
          this.prisma.notification.create({
            data: {
              userId: owner.userId,
              title: 'cNGN deposit received',
              body: `₦${amountNgn.toLocaleString('en-NG')} has been credited to your wallet via Celo cNGN.`,
            },
          }),
        ]);
      }

      await this.prisma.celoCursor.upsert({
        where: { id: 'cngn' },
        create: { id: 'cngn', lastBlock: confirmedBlock },
        update: { lastBlock: confirmedBlock },
      });
    } finally {
      this.scanning = false;
    }
  }
}
