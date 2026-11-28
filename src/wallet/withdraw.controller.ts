import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsNumber, IsString, Matches, Max, Min, MinLength } from 'class-validator';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';
import { assertWithin } from '../kyc/limits';

class BankDto {
  @IsString()
  @MinLength(2)
  bankName!: string;

  @Matches(/^\d{10}$/, { message: 'accountNumber must be a 10-digit NUBAN number' })
  accountNumber!: string;

  @IsString()
  @MinLength(3)
  accountName!: string;
}

class WithdrawDto {
  @IsNumber()
  @Min(500)
  @Max(1000000)
  amount!: number;
}

function own(req: any, userId: string) {
  if (req.user?.sub !== userId) {
    throw new ForbiddenException('You can only access your own wallet');
  }
}

function words(s: string) {
  return s.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
}

@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WithdrawController {
  constructor(private prisma: PrismaService) {}

  @Get(':userId/bank')
  async getBank(@Param('userId') userId: string, @Req() req: any) {
    own(req, userId);
    const b = await this.prisma.bankAccount.findUnique({ where: { userId } });
    return b ? { bankName: b.bankName, accountNumber: b.accountNumber, accountName: b.accountName } : null;
  }

  @Put(':userId/bank')
  async saveBank(@Param('userId') userId: string, @Body() d: BankDto, @Req() req: any) {
    own(req, userId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    const mine = words(user?.displayName || '');
    const theirs = words(d.accountName);
    const matches = mine.filter((w) => theirs.includes(w)).length;
    const needed = Math.min(2, mine.length);
    if (matches < needed) {
      throw new BadRequestException(
        'The bank account name must match your registered name. Withdrawals go only to your own account.',
      );
    }
    const b = await this.prisma.bankAccount.upsert({
      where: { userId },
      create: { userId, bankName: d.bankName, accountNumber: d.accountNumber, accountName: d.accountName },
      update: { bankName: d.bankName, accountNumber: d.accountNumber, accountName: d.accountName },
    });
    return { bankName: b.bankName, accountNumber: b.accountNumber, accountName: b.accountName };
  }

  @UseGuards(PinGuard)
  @Post(':userId/withdraw')
  async withdraw(@Param('userId') userId: string, @Body() d: WithdrawDto, @Req() req: any) {
    own(req, userId);
    const bank = await this.prisma.bankAccount.findUnique({ where: { userId } });
    if (!bank) throw new BadRequestException('Add your bank account first');
    await assertWithin(this.prisma, userId, 'WITHDRAWAL', d.amount);
    const reference = 'WDR-' + randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: d.amount } },
        data: { available: { decrement: d.amount }, pending: { increment: d.amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient balance');
      }
      const updated = await tx.wallet.findUnique({ where: { userId } });
      await tx.transaction.create({
        data: {
          userId,
          type: 'WITHDRAWAL',
          amount: d.amount,
          status: 'PENDING',
          reference,
          metadata: {
            mode: 'TEST',
            bankName: bank.bankName,
            accountNumber: bank.accountNumber,
            accountName: bank.accountName,
          },
        },
      });
      return {
        reference,
        status: 'PENDING',
        mode: 'TEST',
        amount: d.amount,
        available: Number(updated?.available ?? 0),
        pending: Number(updated?.pending ?? 0),
        currency: 'NGN',
      };
    });
  }
}
