import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsNumber, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';
import { CeloAgentService } from './agent.service';
import { CeloService } from './celo.service';
import { TextileService } from './textile.service';

class CeloWithdrawDto {
  @IsString()
  toAddress!: string;

  @IsNumber()
  @Min(500)
  @Max(50000)
  amount!: number;
}

class FxQuoteDto {
  @IsIn(['USDT_TO_CNGN', 'CNGN_TO_USDT'])
  direction!: 'USDT_TO_CNGN' | 'CNGN_TO_USDT';

  @IsNumber()
  @Min(1)
  amount!: number;
}

@Controller('celo')
export class CeloController {
  constructor(
    private celo: CeloService,
    private textile: TextileService,
    private agent: CeloAgentService,
  ) {}

  private originFromReq(req: any): string | undefined {
    const host = req?.headers?.host;
    if (!host) return undefined;
    const proto = req.headers?.['x-forwarded-proto'] || req.protocol || 'https';
    return `${proto}://${host}`;
  }

  @Get('status')
  status() {
    return this.celo.status();
  }

  @Get('fx/rate')
  fxRate() {
    return this.textile.getLiveRate();
  }

  @Post('fx/quote')
  fxQuote(@Body() d: FxQuoteDto) {
    return this.textile.previewQuote(d.direction, d.amount);
  }

  @Get('agent/status')
  agentStatus(@Req() req: any) {
    return this.agent.getStatus(this.originFromReq(req));
  }

  @UseGuards(JwtAuthGuard)
  @Post('agent/evaluate')
  agentEvaluate() {
    return this.agent.evaluateCorridorAndCircles();
  }

  @UseGuards(JwtAuthGuard, PinGuard)
  @Post('agent/settle')
  agentSettle(@Body() d: CeloWithdrawDto, @Req() req: any) {
    return this.agent.settlePayoutOnChain(req.user.sub, d.toAddress, d.amount);
  }

  @UseGuards(JwtAuthGuard)
  @Get('deposit-address')
  depositAddress(@Req() req: any) {
    return this.celo.getDepositAddress(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get('transfers')
  transfers(@Req() req: any) {
    return this.celo.transfers(req.user.sub);
  }

  @UseGuards(JwtAuthGuard, PinGuard)
  @Post('withdraw')
  withdraw(@Body() d: CeloWithdrawDto, @Req() req: any) {
    return this.celo.withdraw(req.user.sub, d.toAddress, d.amount);
  }
}
