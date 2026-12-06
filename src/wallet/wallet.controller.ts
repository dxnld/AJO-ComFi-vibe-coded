import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { WalletService } from './wallet.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';

class TransferDto {
  @IsString()
  @MinLength(2)
  toUsername!: string;

  @IsNumber()
  @Min(1)
  amount!: number;
}

class FundDto {
  @IsNumber()
  @Min(100)
  @Max(1000000)
  amount!: number;
}

class PaystackInitDto {
  @IsNumber()
  @Min(100)
  @Max(1000000)
  amount!: number;

  @IsOptional()
  @IsIn(['bank', 'card'])
  method?: 'bank' | 'card';
}

class PaystackVerifyDto {
  @IsString()
  @MinLength(4)
  reference!: string;
}

function own(req: any, userId: string) {
  if (req.user?.sub !== userId) {
    throw new ForbiddenException('You can only access your own wallet');
  }
}

function requestOrigin(req: any): string {
  const originHeader = String(req.headers?.origin || '').trim();
  if (originHeader && /^https?:\/\//i.test(originHeader)) {
    return originHeader;
  }
  const envUrl = String(process.env.PUBLIC_APP_URL || '').trim();
  if (envUrl) return envUrl;
  const proto = req.headers?.['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers?.host;
  return host ? `${proto}://${host}` : 'http://localhost:3000';
}

@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(private wallet: WalletService) {}

  @Get(':userId')
  balance(@Param('userId') userId: string, @Req() req: any) {
    own(req, userId);
    return this.wallet.balance(userId);
  }

  @Post(':userId/fund')
  fund(
    @Param('userId') userId: string,
    @Body() d: FundDto,
    @Req() req: any,
  ) {
    own(req, userId);
    return this.wallet.fund(userId, d.amount);
  }

  @Post(':userId/fund/initialize')
  initializeFund(
    @Param('userId') userId: string,
    @Body() d: PaystackInitDto,
    @Req() req: any,
  ) {
    own(req, userId);
    return this.wallet.initializePaystackDeposit(
      userId,
      d.amount,
      d.method === 'card' ? 'card' : 'bank',
      requestOrigin(req),
    );
  }

  @Post(':userId/fund/verify')
  verifyFund(
    @Param('userId') userId: string,
    @Body() d: PaystackVerifyDto,
    @Req() req: any,
  ) {
    own(req, userId);
    return this.wallet.verifyPaystackDeposit(d.reference, userId);
  }

  @Post(':userId/withdraw/verify')
  verifyWithdraw(
    @Param('userId') userId: string,
    @Body() d: PaystackVerifyDto,
    @Req() req: any,
  ) {
    own(req, userId);
    return this.wallet.verifyPaystackWithdrawal(d.reference, userId);
  }

  @Get(':userId/transactions')
  transactions(@Param('userId') userId: string, @Req() req: any) {
    own(req, userId);
    return this.wallet.transactions(userId);
  }

  @UseGuards(PinGuard)
  @Post(':userId/transfer')
  transfer(
    @Param('userId') userId: string,
    @Body() d: TransferDto,
    @Req() req: any,
  ) {
    own(req, userId);
    return this.wallet.transfer(userId, d.toUsername, d.amount);
  }
}
