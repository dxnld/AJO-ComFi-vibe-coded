import { Controller, ForbiddenException, Get, NotFoundException, Param, Req, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@UseGuards(JwtAuthGuard)
@Controller('users')
export class ScoreReadController {
  constructor(private prisma: PrismaService) {}

  @Get('score/:userId')
  async score(@Param('userId') userId: string, @Req() req: any) {
    if (req.user?.sub !== userId) {
      throw new ForbiddenException('You can only view your own score here');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ajoScore: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return { ajoScore: user.ajoScore };
  }
}
