import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@Controller('users')
export class UsersController {
  constructor(private prisma: PrismaService) {}

  @UseGuards(JwtAuthGuard)
  @Get('by-username/:username')
  async byUsername(@Param('username') username: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, displayName: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  @UseGuards(JwtAuthGuard)
  @Get('memberships/:userId')
  async memberships(@Param('userId') userId: string, @Req() req: any) {
    if (req.user?.sub !== userId) {
      throw new ForbiddenException('You can only view your own memberships');
    }
    const rows = await this.prisma.communityMember.findMany({
      where: { userId },
      select: { communityId: true },
    });
    return { communityIds: rows.map((r) => r.communityId) };
  }
}
