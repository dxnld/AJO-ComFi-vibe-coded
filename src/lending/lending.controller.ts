import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';
import { LendingService } from './lending.service';

class CreateListingDto {
  @IsIn(['OFFER', 'REQUEST'])
  direction!: 'OFFER' | 'REQUEST';

  @IsNumber()
  @Min(1000)
  @Max(50000)
  amount!: number;

  @IsNumber()
  @Min(0)
  @Max(30)
  interestRate!: number;

  @IsInt()
  @Min(1)
  @Max(90)
  termDays!: number;

  @IsOptional()
  @IsString()
  note?: string;
}

class BidDto {
  @IsOptional()
  @IsString()
  message?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('lending')
export class LendingController {
  constructor(private lending: LendingService) {}

  @Get('status')
  status() {
    return this.lending.status();
  }

  @Get('listings')
  listings(@Req() req: any) {
    return this.lending.listOpen(req.user.sub);
  }

  @Get('my-loans')
  myLoans(@Req() req: any) {
    return this.lending.myLoans(req.user.sub);
  }

  @UseGuards(PinGuard)
  @Post('listings')
  create(@Body() d: CreateListingDto, @Req() req: any) {
    return this.lending.createListing(req.user.sub, d);
  }

  @Post('listings/:id/bid')
  bid(@Param('id') id: string, @Body() d: BidDto, @Req() req: any) {
    return this.lending.placeBid(req.user.sub, id, d.message);
  }

  @UseGuards(PinGuard)
  @Post('bids/:bidId/accept')
  accept(@Param('bidId') bidId: string, @Req() req: any) {
    return this.lending.acceptBid(req.user.sub, bidId);
  }

  @Post('bids/:bidId/reject')
  reject(@Param('bidId') bidId: string, @Req() req: any) {
    return this.lending.rejectBid(req.user.sub, bidId);
  }

  @Post('listings/:id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.lending.cancelListing(req.user.sub, id);
  }

  @UseGuards(PinGuard)
  @Post('loans/:loanId/repay')
  repay(@Param('loanId') loanId: string, @Req() req: any) {
    return this.lending.repayLoan(req.user.sub, loanId);
  }
}
