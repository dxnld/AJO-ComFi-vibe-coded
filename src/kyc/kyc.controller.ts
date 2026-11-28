import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt } from 'class-validator';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { enumForTier, KYC_LIMITS, tierOf, usedToday } from './limits';

class UpgradeDto {
  @IsInt()
  @IsIn([2, 3])
  tier!: number;
}

@UseGuards(JwtAuthGuard)
@Controller('kyc')
export class KycController {
  constructor(private prisma: PrismaService) {}

  @Get('me')
  async me(@Req() req: any) {
    const userId = req.user.sub;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { kycTier: true },
    });
    const tier = tierOf(user?.kycTier);
    const lim = KYC_LIMITS[tier];
    const w = await usedToday(this.prisma, userId, 'WITHDRAWAL');
    const t = await usedToday(this.prisma, userId, 'TRANSFER_OUT');
    return {
      tier,
      limits: lim,
      usedToday: { withdrawal: w, transfer: t },
      remainingToday: {
        withdrawal: Math.max(0, lim.daily - w),
        transfer: Math.max(0, lim.daily - t),
      },
      nextTier: tier < 3 ? tier + 1 : null,
      testMode: process.env.KYC_TEST_MODE === 'true',
    };
  }

  @Post('upgrade')
  async upgrade(@Body() d: UpgradeDto, @Req() req: any) {
    if (process.env.KYC_TEST_MODE !== 'true') {
      throw new BadRequestException(
        'Identity verification is not available yet. It will be enabled when the verification provider is connected.',
      );
    }
    await this.prisma.user.update({
      where: { id: req.user.sub },
      data: { kycTier: enumForTier(d.tier) },
    });
    return { tier: d.tier, mode: 'TEST' };
  }
}
