import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, Matches, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PaystackService } from './paystack.service';
import { WalletService } from './wallet.service';

class ResolveBankDto {
  @Matches(/^\d{10}$/, {
    message: 'accountNumber must be a 10-digit NUBAN number',
  })
  accountNumber!: string;

  @IsString()
  @MinLength(2)
  bankCode!: string;
}

@Controller('wallet')
export class PaystackController {
  constructor(
    private paystack: PaystackService,
    private wallet: WalletService,
  ) {}

  @Get('paystack/status')
  status() {
    return this.paystack.status();
  }

  @Get('banks')
  banks() {
    return this.paystack.listNigerianBanks();
  }

  @UseGuards(JwtAuthGuard)
  @Post('banks/resolve')
  resolveBank(@Body() d: ResolveBankDto) {
    return this.paystack.resolveAccount(d.accountNumber, d.bankCode);
  }

  @Post('paystack/webhook')
  @HttpCode(200)
  webhook(
    @Req() req: any,
    @Headers('x-paystack-signature') signature: string | undefined,
    @Body() body: any,
  ) {
    const rawBody: Buffer | string =
      req.rawBody || JSON.stringify(body || {});
    return this.wallet.handlePaystackWebhook(rawBody, signature, body);
  }
}
