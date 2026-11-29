import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { randomUUID } from 'crypto';
import { assertWithin, assertBalanceCap } from '../kyc/limits';

@Injectable()
export class WalletService {
  constructor(private prisma: PrismaService) {}

  async balance(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    const available = wallet ? Number(wallet.available) : 0;
    const pending = wallet ? Number(wallet.pending) : 0;
    const escrow = wallet ? Number((wallet as any).escrow || 0) : 0;
    const usdcBalance = wallet ? Number((wallet as any).usdcBalance || 0) : 0;
    return {
      available,
      pending,
      escrow,
      balance: available,
      usdcBalance,
      currency: 'NGN',
    };
  }

  async fund(userId: string, amount: number) {
    if (!(amount > 0)) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    await assertBalanceCap(this.prisma, userId, amount);
    const reference = `FND-${randomUUID()}`;
    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new NotFoundException('Wallet not found');
      const updated = await tx.wallet.update({
        where: { userId },
        data: { available: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          userId,
          type: 'DEPOSIT',
          amount,
          status: 'COMPLETED',
          reference,
          metadata: { mode: 'TEST' },
        },
      });
      return {
        reference,
        status: 'SUCCESS',
        mode: 'TEST',
        amount,
        available: Number(updated.available),
        currency: 'NGN',
      };
    });
  }

  async transactions(userId: string) {
    const rows = await this.prisma.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((t) => ({
      id: t.id,
      type: t.type,
      amount: Number(t.amount),
      status: t.status,
      reference: t.reference,
      metadata: t.metadata,
      createdAt: t.createdAt,
    }));
  }

  async transfer(fromUserId: string, toUsername: string, amount: number) {
    if (!(amount > 0)) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const cleanTarget = toUsername.trim().toLowerCase();
    const receiver = await this.prisma.user.findUnique({
      where: { username: cleanTarget },
      select: { id: true, username: true, displayName: true },
    });
    if (!receiver) throw new NotFoundException('Recipient username not found');
    if (receiver.id === fromUserId) {
      throw new BadRequestException('Cannot transfer to yourself');
    }
    const toUserId = receiver.id;
    await assertWithin(this.prisma, fromUserId, 'TRANSFER_OUT', amount);
    const reference = `TRF-${randomUUID()}`;

    const senderUser = await this.prisma.user.findUnique({
      where: { id: fromUserId },
      select: { username: true },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.wallet.findUnique({ where: { userId: toUserId } });
      if (!target) throw new NotFoundException('Recipient wallet not found');

      const debited = await tx.wallet.updateMany({
        where: { userId: fromUserId, available: { gte: amount } },
        data: { available: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient balance');
      }

      await tx.wallet.update({
        where: { userId: toUserId },
        data: { available: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          userId: fromUserId,
          type: 'TRANSFER_OUT',
          amount,
          status: 'COMPLETED',
          reference,
          metadata: { toUsername: receiver.username },
        },
      });
      await tx.transaction.create({
        data: {
          userId: toUserId,
          type: 'TRANSFER_IN',
          amount,
          status: 'COMPLETED',
          reference: `${reference}-IN`,
          metadata: { fromUserId, fromUsername: senderUser?.username },
        },
      });
      return {
        transactionId: reference,
        reference,
        status: 'SUCCESS',
        amount,
        to: receiver.username,
        currency: 'NGN',
      };
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId: toUserId,
          title: 'Transfer received',
          body: `You received ₦${amount.toLocaleString('en-NG')} from @${senderUser?.username || 'member'}.`,
        },
      });
    } catch {
      // non-fatal
    }

    return result;
  }
}
