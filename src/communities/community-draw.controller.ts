import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsArray, IsOptional, IsString } from 'class-validator';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

class DrawDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  absentUserIds?: string[];
}

class OrderDto {
  @IsArray()
  @IsString({ each: true })
  order!: string[];
}

function shuffle<T>(items: T[]): T[] {
  const r = [...items];
  for (let i = r.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

function collectionDate(start: Date, frequency: string, position: number) {
  const d = new Date(start);
  if (frequency === 'MONTHLY') d.setMonth(d.getMonth() + position);
  else d.setDate(d.getDate() + position * (frequency === 'BIWEEKLY' ? 14 : 7));
  return d;
}

@UseGuards(JwtAuthGuard)
@Controller('communities')
export class CommunityDrawController {
  constructor(private prisma: PrismaService) {}

  private async load(communityId: string) {
    const c = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!c) throw new NotFoundException('Community not found');
    return c;
  }

  private async ownerOnly(communityId: string, req: any) {
    const c = await this.load(communityId);
    if (c.ownerId !== req.user?.sub) {
      throw new ForbiddenException('Only the Ajo admin can do this');
    }
    return c;
  }

  private assertReady(c: any) {
    if (c.status !== 'ACTIVE') {
      throw new BadRequestException('The Ajo is not full yet. Wait until all members have joined.');
    }
    if (c.drawnAt) throw new BadRequestException('Positions are already set for this Ajo');
    if (c.currentCycle !== 1) throw new BadRequestException('This Ajo has already started');
  }

  private async apply(communityId: string, ordered: string[]) {
    await this.prisma.$transaction(async (tx) => {
      await tx.communityMember.updateMany({
        where: { communityId },
        data: { position: { increment: 100000 } },
      });
      for (let i = 0; i < ordered.length; i++) {
        await tx.communityMember.update({
          where: { communityId_userId: { communityId, userId: ordered[i] } },
          data: { position: i + 1 },
        });
      }
      const now = new Date();
      await tx.community.update({
        where: { id: communityId },
        data: { drawnAt: now, startedAt: now },
      });
    });
    const named = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { name: true },
    });
    await this.prisma.notification.createMany({
      data: ordered.map((userId) => ({
        userId,
        title: 'Draw complete',
        body: 'Positions for ' + (named?.name || 'your Ajo') + ' are set. Open the app and tap My collection date.',
      })),
    });
  }

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, username: true, displayName: true },
    });
    const map: Record<string, any> = {};
    users.forEach((u) => (map[u.id] = u));
    return map;
  }

  private async listFor(communityId: string) {
    const c = await this.load(communityId);
    const members = await this.prisma.communityMember.findMany({
      where: { communityId, status: 'ACTIVE' },
      orderBy: { position: 'asc' },
    });
    const n = await this.names(members.map((m) => m.userId));
    return members.map((m) => ({
      userId: m.userId,
      username: n[m.userId]?.username,
      displayName: n[m.userId]?.displayName,
      position: c.drawnAt ? m.position : null,
      collectionDate:
        c.drawnAt && c.startedAt
          ? collectionDate(c.startedAt, c.frequency, m.position)
          : null,
    }));
  }

  @Post(':communityId/draw')
  async draw(@Param('communityId') communityId: string, @Body() d: DrawDto, @Req() req: any) {
    const c = await this.ownerOnly(communityId, req);
    if (c.payoutOrder !== 'RANDOM') {
      throw new BadRequestException('This Ajo uses admin-assigned order. Set positions manually.');
    }
    this.assertReady(c);
    const members = await this.prisma.communityMember.findMany({
      where: { communityId, status: 'ACTIVE' },
    });
    const ids = members.map((m) => m.userId);
    const absent = d.absentUserIds || [];
    if (absent.some((id) => !ids.includes(id))) {
      throw new BadRequestException('An absent user is not a member of this Ajo');
    }
    const present = ids.filter((id) => !absent.includes(id));
    const ordered = [...shuffle(present), ...shuffle(absent)];
    await this.apply(communityId, ordered);
    return { drawn: true, positions: await this.listFor(communityId) };
  }

  @Post(':communityId/positions')
  async assign(@Param('communityId') communityId: string, @Body() d: OrderDto, @Req() req: any) {
    const c = await this.ownerOnly(communityId, req);
    if (c.payoutOrder !== 'ADMIN_ASSIGNED') {
      throw new BadRequestException('This Ajo uses a random draw. Use the draw instead.');
    }
    this.assertReady(c);
    const members = await this.prisma.communityMember.findMany({
      where: { communityId, status: 'ACTIVE' },
    });
    const ids = members.map((m) => m.userId);
    const ok =
      d.order.length === ids.length &&
      new Set(d.order).size === ids.length &&
      d.order.every((id) => ids.includes(id));
    if (!ok) throw new BadRequestException('Order must list every member exactly once');
    await this.apply(communityId, d.order);
    return { drawn: true, positions: await this.listFor(communityId) };
  }

  @Get(':communityId/positions')
  async positions(@Param('communityId') communityId: string, @Req() req: any) {
    const c = await this.ownerOnly(communityId, req);
    return { drawn: !!c.drawnAt, positions: await this.listFor(communityId) };
  }

  @Get(':communityId/my-position')
  async myPosition(@Param('communityId') communityId: string, @Req() req: any) {
    const c = await this.load(communityId);
    const userId = req.user?.sub;
    const m = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!m) throw new ForbiddenException('You are not a member of this Ajo');
    if (!c.drawnAt || !c.startedAt) return { drawn: false };
    const date = collectionDate(c.startedAt, c.frequency, m.position);
    const daysLeft = Math.max(0, Math.ceil((date.getTime() - Date.now()) / 86400000));
    return { drawn: true, position: m.position, collectionDate: date, daysLeft };
  }

  @Get(':communityId/progress')
  async progress(@Param('communityId') communityId: string, @Req() req: any) {
    const c = await this.load(communityId);
    const userId = req.user?.sub;
    const me = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!me && c.ownerId !== userId) {
      throw new ForbiddenException('Only members can see progress');
    }
    const [humanCount, agentRows] = await Promise.all([
      this.prisma.communityMember.count({
        where: { communityId, status: 'ACTIVE' },
      }),
      (this.prisma as any).agentCircleMembership
        ?.findMany({
          where: { communityId, status: 'ACTIVE' },
        })
        .catch(() => []) ?? [],
    ]);
    const memberCount = humanCount + agentRows.length;
    const finished = c.currentCycle > memberCount && memberCount > 0;
    const humanContributedCount = finished
      ? humanCount
      : await this.prisma.contribution.count({
          where: { communityId, cycle: c.currentCycle },
        });
    const agentContributedCount = finished
      ? agentRows.length
      : agentRows.filter((a: any) => Number(a.lastPaidCycle) >= c.currentCycle)
          .length;
    const contributedCount = humanContributedCount + agentContributedCount;
    const mine = finished
      ? true
      : !!(await this.prisma.contribution.findFirst({
          where: { communityId, cycle: c.currentCycle, userId },
        }));
    const amount = Number(c.contributionAmount);
    return {
      cycle: Math.min(c.currentCycle, memberCount || 1),
      totalCycles: memberCount,
      finished,
      drawn: !!c.drawnAt,
      memberCount,
      contributedCount,
      collected: contributedCount * amount,
      target: memberCount * amount,
      iContributed: mine,
    };
  }
}
