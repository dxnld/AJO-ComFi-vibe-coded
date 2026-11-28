import { Controller, ForbiddenException, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ScoreService } from '../score.service';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@UseGuards(JwtAuthGuard)
@Controller('ajo-score')
export class AjoScoreController {
  constructor(
    private score: ScoreService,
    private prisma: PrismaService,
  ) {}

  @Get('me')
  async me(@Req() req: any) {
    const userId = req.user.sub;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ajoScore: true },
    });
    const events = await this.prisma.scoreEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return {
      ajoScore: user?.ajoScore ?? 500,
      events,
    };
  }

  @Post(':userId/:event')
  applyScore(
    @Param('userId') userId: string,
    @Param('event') event: string,
    @Req() req: any,
  ) {
    if (req.user?.sub !== userId) {
      throw new ForbiddenException('You can only update your own score');
    }
    return this.score.apply(userId, event);
  }
}