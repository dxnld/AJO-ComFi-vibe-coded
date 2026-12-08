import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from './prisma.service';

export const SCORE_EVENTS: Record<string, number> = {
  ON_TIME_CONTRIBUTION: 10,
  EARLY_CONTRIBUTION: 15,
  LOAN_REPAID_ON_TIME: 20,
  LOAN_REPAID_EARLY: 30,
  CYCLE_COMPLETED: 50,
  CHALLENGE_COMPLETED: 20,
  LATE_WITHIN_GRACE: -10,
  LATE_AFTER_GRACE: -25,
  MISSED_CONTRIBUTION: -50,
  LOAN_LATE_7D: -40,
  LOAN_DEFAULT: -100,
  CYCLE_DISRUPTION: -75,
};

@Injectable()
export class ScoreService {
  constructor(private prisma: PrismaService) {}

  async apply(userId: string, event: string) {
    const delta = SCORE_EVENTS[event];
    if (delta === undefined) {
      throw new NotFoundException(`Unknown score event: ${event}`);
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const newScore = Math.min(1000, Math.max(0, user.ajoScore + delta));

    const [updatedUser, scoreEvent] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { ajoScore: newScore },
      }),
      this.prisma.scoreEvent.create({
        data: {
          userId,
          event,
          delta,
          scoreAfter: newScore,
        },
      }),
    ]);

    return { ajoScore: updatedUser.ajoScore, event: scoreEvent };
  }
}
