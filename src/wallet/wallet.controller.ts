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
import { IsNumber, IsString, Max, Min, MinLength } from 'class-validator';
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

function own(req: any, userId: string) {
  if (req.user?.sub !== userId) {
    throw new ForbiddenException('You can only access your own wallet');
  }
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
