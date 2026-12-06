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
import {
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';
import { assertWithin } from '../kyc/limits';
import { PaystackService } from './paystack.service';

class BankDto {
  @IsString()
  @MinLength(2)
  bankName!: string;

  @IsOptional()
  @IsString()
  bankCode?: string;

  @Matches(/^\d{10}$/, {
    message: 'accountNumber must be a 10-digit NUBAN number',
  })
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
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WithdrawController {
  constructor(
    private prisma: PrismaService,
    private paystack: PaystackService,
  ) {}

  @Get(':userId/bank')
  async getBank(@Param('userId') userId: string, @Req() req: any) {
    own(req, userId);
    const b = await this.prisma.bankAccount.findUnique({ where: { userId } });
    return b
      ? {
          bankName: b.bankName,
          bankCode: b.bankCode || null,
          accountNumber: b.accountNumber,
          accountName: b.accountName,
        }
      : null;
  }

  @Put(':userId/bank')
  async saveBank(
    @Param('userId') userId: string,
    @Body() d: BankDto,
    @Req() req: any,
  ) {
    own(req, userId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    const cleanCode = d.bankCode?.trim() || null;
    const isPaystackTestBank =
      this.paystack.mode() === 'TEST' &&
      cleanCode === '001' &&
      d.accountName.trim().toUpperCase().startsWith('TEST ACCOUNT');

    const mine = words(user?.displayName || '');
    const theirs = words(d.accountName);
    const matches = mine.filter((w) => theirs.includes(w)).length;
    const needed = Math.min(2, mine.length);
    if (!isPaystackTestBank && matches < needed) {
      throw new BadRequestException(
        'The bank account name must match your registered name. Withdrawals go only to your own account.',
      );
    }
    const existing = await this.prisma.bankAccount.findUnique({
      where: { userId },
    });
    const changedAccount =
      !existing ||
      existing.accountNumber !== d.accountNumber ||
      (existing.bankCode || null) !== cleanCode;

    const b = await this.prisma.bankAccount.upsert({
      where: { userId },
      create: {
        userId,
        bankName: d.bankName.trim(),
        bankCode: cleanCode,
        accountNumber: d.accountNumber.trim(),
        accountName: d.accountName.trim(),
      },
      update: {
        bankName: d.bankName.trim(),
        bankCode: cleanCode,
        accountNumber: d.accountNumber.trim(),
        accountName: d.accountName.trim(),
        ...(changedAccount ? { recipientCode: null } : {}),
      },
    });
    return {
      bankName: b.bankName,
      bankCode: b.bankCode || null,
      accountNumber: b.accountNumber,
      accountName: b.accountName,
    };
  }

  @UseGuards(PinGuard)
  @Post(':userId/withdraw')
  async withdraw(
    @Param('userId') userId: string,
    @Body() d: WithdrawDto,
    @Req() req: any,
  ) {
    own(req, userId);
    const bank = await this.prisma.bankAccount.findUnique({
      where: { userId },
    });
    if (!bank) throw new BadRequestException('Add your bank account first');

    const paystackEnabled = this.paystack.isConfigured();
    if (paystackEnabled && !bank.bankCode) {
      throw new BadRequestException(
        'Please update your bank account and pick your bank from the list before withdrawing via Paystack.',
      );
    }

    await assertWithin(this.prisma, userId, 'WITHDRAWAL', d.amount);
    const reference = 'WDR-' + randomUUID();
    const mode = paystackEnabled ? this.paystack.mode() : 'TEST';

    const reserved = await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: d.amount } },
        data: {
          available: { decrement: d.amount },
          pending: { increment: d.amount },
        },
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
            rail: paystackEnabled ? 'PAYSTACK' : 'TEST',
            mode,
            bankName: bank.bankName,
            bankCode: bank.bankCode,
            accountNumber: bank.accountNumber,
            accountName: bank.accountName,
          },
        },
      });
      return updated;
    });

    if (!paystackEnabled) {
      return {
        reference,
        status: 'PENDING',
        mode: 'TEST',
        amount: d.amount,
        available: Number(reserved?.available ?? 0),
        pending: Number(reserved?.pending ?? 0),
        currency: 'NGN',
      };
    }

    try {
      let recipientCode = bank.recipientCode || '';
      if (!recipientCode) {
        recipientCode = await this.paystack.createTransferRecipient({
          name: bank.accountName,
          accountNumber: bank.accountNumber,
          bankCode: bank.bankCode!,
        });
        await this.prisma.bankAccount.update({
          where: { userId },
          data: { recipientCode },
        });
      }

      const transfer = await this.paystack.initiateTransfer({
        amountNgn: d.amount,
        recipientCode,
        reference,
        reason: `AJO ComFi withdrawal for ${bank.accountName}`,
      });

      const immediateSuccess =
        String(transfer.status || '').toLowerCase() === 'success';

      const finalWallet = await this.prisma.$transaction(async (tx) => {
        if (immediateSuccess) {
          await tx.transaction.update({
            where: { reference },
            data: {
              status: 'COMPLETED',
              metadata: {
                rail: 'PAYSTACK',
                mode,
                bankName: bank.bankName,
                bankCode: bank.bankCode,
                accountNumber: bank.accountNumber,
                accountName: bank.accountName,
                transferCode: transfer.transfer_code,
                paystackStatus: transfer.status,
              },
            },
          });
          return tx.wallet.update({
            where: { userId },
            data: { pending: { decrement: d.amount } },
          });
        }

        await tx.transaction.update({
          where: { reference },
          data: {
            metadata: {
              rail: 'PAYSTACK',
              mode,
              bankName: bank.bankName,
              bankCode: bank.bankCode,
              accountNumber: bank.accountNumber,
              accountName: bank.accountName,
              transferCode: transfer.transfer_code,
              paystackStatus: transfer.status,
            },
          },
        });
        return tx.wallet.findUnique({ where: { userId } });
      });

      return {
        reference,
        status: immediateSuccess ? 'COMPLETED' : 'PENDING',
        mode,
        transferCode: transfer.transfer_code,
        amount: d.amount,
        available: Number(finalWallet?.available ?? 0),
        pending: Number(finalWallet?.pending ?? 0),
        currency: 'NGN',
      };
    } catch (err: any) {
      await this.prisma.$transaction(async (tx) => {
        await tx.wallet.update({
          where: { userId },
          data: {
            pending: { decrement: d.amount },
            available: { increment: d.amount },
          },
        });
        await tx.transaction.update({
          where: { reference },
          data: {
            status: 'FAILED',
            metadata: {
              rail: 'PAYSTACK',
              mode,
              bankName: bank.bankName,
              bankCode: bank.bankCode,
              accountNumber: bank.accountNumber,
              accountName: bank.accountName,
              error: err?.message || 'Paystack transfer failed',
            },
          },
        });
      });
      throw new BadRequestException(
        err?.message || 'Bank payout could not be initiated via Paystack',
      );
    }
  }
}
