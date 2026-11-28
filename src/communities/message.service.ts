import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

@Injectable()
export class MessageService {
  constructor(private prisma: PrismaService) {}

  private async assertCanAccess(communityId: string, userId: string) {
    const community = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!community) throw new NotFoundException('Community not found');
    if (community.ownerId === userId) return;
    const member = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!member) {
      throw new ForbiddenException('Join this circle to participate in circle chat');
    }
  }

  async send(communityId: string, userId: string, content: string) {
    await this.assertCanAccess(communityId, userId);
    const clean = (content || '').trim();
    if (!clean) {
      throw new ForbiddenException('Message cannot be empty');
    }
    return this.prisma.message.create({
      data: { communityId, userId, content: clean.slice(0, 1000) },
      include: { user: { select: { username: true, displayName: true } } },
    });
  }

  async findByCommunity(communityId: string) {
    return this.prisma.message.findMany({
      where: { communityId },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { username: true, displayName: true } } },
    });
  }
}
