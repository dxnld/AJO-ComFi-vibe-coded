import { Controller, ForbiddenException, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ContributionService } from './contribution.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { PinGuard } from '../pin.guard';

@Controller('communities')
export class ContributionController {
  constructor(private contributions: ContributionService) {}

  @UseGuards(JwtAuthGuard, PinGuard)
  @Post(':communityId/contribute/:userId')
  contribute(
    @Param('communityId') communityId: string,
    @Param('userId') userId: string,
    @Req() req: any,
  ) {
    if (req.user.sub !== userId) {
      throw new ForbiddenException('You can only contribute as yourself');
    }
    return this.contributions.contribute(communityId, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':communityId/contributions')
  findAll(@Param('communityId') communityId: string) {
    return this.contributions.findByCommunity(communityId);
  }
}
