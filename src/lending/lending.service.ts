import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma.service';
import { ScoreService } from '../score.service';

export const LENDING_CONFIG = {
  minScore: 600,
  minAmount: 1000,
  maxAmount: 50000,
  maxTermDays: 90,
  maxInterestPct: 30,
  listingLifeDays: 7,
  maxOpenOffers: 3,
  latePenalty: 40,
  scoreFloor: 300,
};

@Injectable()
export class LendingService implements OnModuleInit, OnModuleDestroy {
  private bootTimer?: NodeJS.Timeout;
  private dailyTimer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private score: ScoreService,
  ) {}

  isEnabled(): boolean {
    return process.env.LENDING_ENABLED === 'true';
  }

  private assertEnabled() {
    if (!this.isEnabled()) {
      throw new ForbiddenException('P2P lending is currently disabled');
    }
  }

  onModuleInit() {
    this.bootTimer = setTimeout(() => {
      void this.runSweep().catch(() => {});
    }, 12000);
    this.bootTimer.unref();

    // Check every hour; process due/expired items cleanly
    this.dailyTimer = setInterval(() => {
      void this.runSweep().catch(() => {});
    }, 60 * 60 * 1000);
    this.dailyTimer.unref();
  }

  onModuleDestroy() {
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.dailyTimer) clearInterval(this.dailyTimer);
  }

  status() {
    return {
      enabled: this.isEnabled(),
      ...LENDING_CONFIG,
    };
  }

  async listOpen(userId: string) {
    const listings = await this.prisma.loanListing.findMany({
      where: { status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      include: { bids: true },
    });
    const creatorIds = Array.from(new Set(listings.map((l: any) => l.creatorId)));
    const users = creatorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: creatorIds } },
          select: { id: true, username: true, displayName: true, ajoScore: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const bidderIds = Array.from(
      new Set(listings.flatMap((l: any) => (l.bids || []).map((b: any) => b.bidderId))),
    );
    const bidders = bidderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: bidderIds } },
          select: { id: true, username: true, displayName: true, ajoScore: true },
        })
      : [];
    const bidderMap = new Map(bidders.map((u) => [u.id, u]));

    return listings.map((l: any) => {
      const creator = userMap.get(l.creatorId);
      const isMine = l.creatorId === userId;
      return {
        id: l.id,
        creatorId: l.creatorId,
        creatorUsername: creator?.username || 'member',
        creatorDisplayName: creator?.displayName || 'Member',
        creatorScore: creator?.ajoScore ?? 500,
        direction: l.direction,
        amount: Number(l.amount),
        interestRate: Number(l.interestRate),
        termDays: l.termDays,
        note: l.note,
        status: l.status,
        expiresAt: l.expiresAt,
        createdAt: l.createdAt,
        isMine,
        bids: (l.bids || [])
          .filter((b: any) => isMine || b.bidderId === userId)
          .map((b: any) => ({
            id: b.id,
            bidderId: b.bidderId,
            bidderUsername: bidderMap.get(b.bidderId)?.username || 'member',
            bidderDisplayName: bidderMap.get(b.bidderId)?.displayName || 'Member',
            bidderScore: bidderMap.get(b.bidderId)?.ajoScore ?? 500,
            message: b.message,
            status: b.status,
            createdAt: b.createdAt,
          })),
      };
    });
  }

  async myLoans(userId: string) {
    const loans = await this.prisma.lendLoan.findMany({
      where: {
        OR: [{ borrowerId: userId }, { lenderId: userId }],
      },
      orderBy: { createdAt: 'desc' },
    });
    const ids = Array.from(
      new Set(loans.flatMap((l: any) => [l.borrowerId, l.lenderId])),
    );
    const users = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, username: true, displayName: true, ajoScore: true },
        })
      : [];
    const map = new Map(users.map((u) => [u.id, u]));
    return loans.map((l: any) => ({
      id: l.id,
      borrowerId: l.borrowerId,
      lenderId: l.lenderId,
      borrowerUsername: map.get(l.borrowerId)?.username || 'member',
      lenderUsername: map.get(l.lenderId)?.username || 'member',
      principal: Number(l.principal),
      interestRate: Number(l.interestRate),
      totalRepayment: Number(l.totalRepayment),
      dueAt: l.dueAt,
      repaidAt: l.repaidAt,
      status: l.status,
      role: l.borrowerId === userId ? 'BORROWER' : 'LENDER',
      createdAt: l.createdAt,
    }));
  }

  async createListing(
    userId: string,
    data: {
      direction: 'OFFER' | 'REQUEST';
      amount: number;
      interestRate: number;
      termDays: number;
      note?: string;
    },
  ) {
    this.assertEnabled();
    if (data.amount < LENDING_CONFIG.minAmount || data.amount > LENDING_CONFIG.maxAmount) {
      throw new BadRequestException(
        `Amount must be between ₦${LENDING_CONFIG.minAmount.toLocaleString('en-NG')} and ₦${LENDING_CONFIG.maxAmount.toLocaleString('en-NG')}`,
      );
    }
    if (data.termDays < 1 || data.termDays > LENDING_CONFIG.maxTermDays) {
      throw new BadRequestException(`Term must be 1-${LENDING_CONFIG.maxTermDays} days`);
    }
    if (data.interestRate < 0 || data.interestRate > LENDING_CONFIG.maxInterestPct) {
      throw new BadRequestException(`Interest must be 0-${LENDING_CONFIG.maxInterestPct}%`);
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    if (data.direction === 'REQUEST' && user.ajoScore < LENDING_CONFIG.minScore) {
      throw new ForbiddenException(
        `Ajo Score of at least ${LENDING_CONFIG.minScore} is required to request a loan (yours is ${user.ajoScore}).`,
      );
    }

    const openCount = await this.prisma.loanListing.count({
      where: { creatorId: userId, status: 'OPEN' },
    });
    if (openCount >= LENDING_CONFIG.maxOpenOffers) {
      throw new BadRequestException(`Maximum ${LENDING_CONFIG.maxOpenOffers} open listings allowed`);
    }

    const expiresAt = new Date(Date.now() + LENDING_CONFIG.listingLifeDays * 86400000);

    return this.prisma.$transaction(async (tx) => {
      if (data.direction === 'OFFER') {
        const moved = await tx.wallet.updateMany({
          where: { userId, available: { gte: data.amount } },
          data: {
            available: { decrement: data.amount },
            escrow: { increment: data.amount },
          },
        });
        if (moved.count !== 1) {
          throw new BadRequestException('Insufficient available balance to escrow loan offer');
        }
      }

      return tx.loanListing.create({
        data: {
          creatorId: userId,
          direction: data.direction,
          amount: data.amount,
          interestRate: data.interestRate,
          termDays: data.termDays,
          note: data.note?.trim() || null,
          status: 'OPEN',
          expiresAt,
        },
      });
    });
  }

  async placeBid(userId: string, listingId: string, message?: string) {
    this.assertEnabled();
    const listing = await this.prisma.loanListing.findUnique({ where: { id: listingId } });
    if (!listing || listing.status !== 'OPEN') {
      throw new BadRequestException('Listing is no longer open');
    }
    if (listing.creatorId === userId) {
      throw new BadRequestException('Cannot apply to your own listing');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    if (listing.direction === 'OFFER' && user.ajoScore < LENDING_CONFIG.minScore) {
      throw new ForbiddenException(
        `Ajo Score of at least ${LENDING_CONFIG.minScore} is required to borrow`,
      );
    }

    const existing = await this.prisma.loanBid.findFirst({
      where: { listingId, bidderId: userId, status: 'PENDING' },
    });
    if (existing) {
      throw new BadRequestException('You already have a pending application on this listing');
    }

    const bid = await this.prisma.loanBid.create({
      data: {
        listingId,
        bidderId: userId,
        message: message?.trim() || null,
        status: 'PENDING',
      },
    });

    await this.prisma.notification.create({
      data: {
        userId: listing.creatorId,
        title: listing.direction === 'OFFER' ? 'New loan application' : 'New lender offer',
        body: `@${user.username} responded to your ₦${Number(listing.amount).toLocaleString('en-NG')} listing.`,
      },
    });

    return bid;
  }

  async acceptBid(userId: string, bidId: string) {
    this.assertEnabled();
    return this.prisma.$transaction(async (tx) => {
      const bid = await tx.loanBid.findUnique({
        where: { id: bidId },
        include: { listing: true },
      });
      if (!bid || !bid.listing) throw new NotFoundException('Application not found');
      const listing = bid.listing;
      if (listing.creatorId !== userId) {
        throw new ForbiddenException('Only the listing owner can accept');
      }
      if (listing.status !== 'OPEN' || bid.status !== 'PENDING') {
        throw new BadRequestException('Listing or application is no longer open');
      }

      const principal = Number(listing.amount);
      const interestRate = Number(listing.interestRate);
      const totalRepayment = Number((principal * (1 + interestRate / 100)).toFixed(2));
      const lenderId = listing.direction === 'OFFER' ? listing.creatorId : bid.bidderId;
      const borrowerId = listing.direction === 'OFFER' ? bid.bidderId : listing.creatorId;

      if (listing.direction === 'OFFER') {
        const released = await tx.wallet.updateMany({
          where: { userId: lenderId, escrow: { gte: principal } },
          data: { escrow: { decrement: principal } },
        });
        if (released.count !== 1) {
          throw new BadRequestException('Escrow balance unavailable');
        }
      } else {
        const debited = await tx.wallet.updateMany({
          where: { userId: lenderId, available: { gte: principal } },
          data: { available: { decrement: principal } },
        });
        if (debited.count !== 1) {
          throw new BadRequestException('Lender has insufficient balance');
        }
      }

      await tx.wallet.update({
        where: { userId: borrowerId },
        data: { available: { increment: principal } },
      });

      const dueAt = new Date(Date.now() + listing.termDays * 86400000);
      const loan = await tx.lendLoan.create({
        data: {
          listingId: listing.id,
          borrowerId,
          lenderId,
          principal,
          interestRate,
          totalRepayment,
          dueAt,
          status: 'ACTIVE',
        },
      });

      await tx.loanListing.update({
        where: { id: listing.id },
        data: { status: 'FILLED' },
      });
      await tx.loanBid.update({
        where: { id: bid.id },
        data: { status: 'ACCEPTED' },
      });
      await tx.loanBid.updateMany({
        where: { listingId: listing.id, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });

      const ref = `LND-${randomUUID()}`;
      await tx.transaction.create({
        data: {
          userId: borrowerId,
          type: 'LOAN_DISBURSEMENT',
          amount: principal,
          status: 'COMPLETED',
          reference: ref,
          metadata: { loanId: loan.id, lenderId },
        },
      });
      await tx.transaction.create({
        data: {
          userId: lenderId,
          type: 'LOAN_DISBURSEMENT',
          amount: principal,
          status: 'COMPLETED',
          reference: `${ref}-OUT`,
          metadata: { loanId: loan.id, borrowerId },
        },
      });

      await tx.notification.create({
        data: {
          userId: borrowerId,
          title: 'Loan funded',
          body: `₦${principal.toLocaleString('en-NG')} has been credited to your wallet. Due in ${listing.termDays} days.`,
        },
      });

      return { loan, reference: ref };
    });
  }

  async rejectBid(userId: string, bidId: string) {
    this.assertEnabled();
    const bid = await this.prisma.loanBid.findUnique({
      where: { id: bidId },
      include: { listing: true },
    });
    if (!bid || !bid.listing) throw new NotFoundException('Application not found');
    if (bid.listing.creatorId !== userId) {
      throw new ForbiddenException('Only the listing owner can reject');
    }
    await this.prisma.loanBid.update({
      where: { id: bidId },
      data: { status: 'REJECTED' },
    });
    return { rejected: true };
  }

  async cancelListing(userId: string, listingId: string) {
    this.assertEnabled();
    return this.prisma.$transaction(async (tx) => {
      const listing = await tx.loanListing.findUnique({ where: { id: listingId } });
      if (!listing) throw new NotFoundException('Listing not found');
      if (listing.creatorId !== userId) {
        throw new ForbiddenException('Only the listing owner can cancel');
      }
      if (listing.status !== 'OPEN') {
        throw new BadRequestException('Listing is not open');
      }
      if (listing.direction === 'OFFER') {
        const amt = Number(listing.amount);
        await tx.wallet.updateMany({
          where: { userId, escrow: { gte: amt } },
          data: {
            escrow: { decrement: amt },
            available: { increment: amt },
          },
        });
      }
      await tx.loanListing.update({
        where: { id: listingId },
        data: { status: 'CANCELLED' },
      });
      await tx.loanBid.updateMany({
        where: { listingId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      return { cancelled: true };
    });
  }

  async repayLoan(userId: string, loanId: string) {
    this.assertEnabled();
    const result = await this.prisma.$transaction(async (tx) => {
      const loan = await tx.lendLoan.findUnique({ where: { id: loanId } });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.borrowerId !== userId) {
        throw new ForbiddenException('Only the borrower can repay this loan');
      }
      if (loan.status !== 'ACTIVE' && loan.status !== 'LATE') {
        throw new BadRequestException('Loan is already settled');
      }
      const total = Number(loan.totalRepayment);
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: total } },
        data: { available: { decrement: total } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient available balance to repay loan');
      }
      await tx.wallet.update({
        where: { userId: loan.lenderId },
        data: { available: { increment: total } },
      });
      const updated = await tx.lendLoan.update({
        where: { id: loanId },
        data: { status: 'REPAID', repaidAt: new Date() },
      });
      const ref = `REP-${randomUUID()}`;
      await tx.transaction.create({
        data: {
          userId: loan.borrowerId,
          type: 'LOAN_REPAYMENT',
          amount: total,
          status: 'COMPLETED',
          reference: ref,
          metadata: { loanId: loan.id },
        },
      });
      await tx.transaction.create({
        data: {
          userId: loan.lenderId,
          type: 'LOAN_REPAYMENT',
          amount: total,
          status: 'COMPLETED',
          reference: `${ref}-IN`,
          metadata: { loanId: loan.id },
        },
      });
      return { loan: updated, reference: ref, wasLate: loan.status === 'LATE' };
    });

    try {
      const early = !result.wasLate && new Date(result.loan.dueAt).getTime() - Date.now() > 86400000;
      await this.score.apply(userId, early ? 'LOAN_REPAID_EARLY' : 'LOAN_REPAID_ON_TIME');
      await this.prisma.notification.create({
        data: {
          userId: result.loan.lenderId,
          title: 'Loan repaid',
          body: `₦${Number(result.loan.totalRepayment).toLocaleString('en-NG')} has been repaid to your wallet.`,
        },
      });
    } catch {
      // non-fatal
    }

    return result;
  }

  async runSweep() {
    const now = new Date();
    const expired = await this.prisma.loanListing.findMany({
      where: { status: 'OPEN', expiresAt: { lte: now } },
    });
    for (const listing of expired) {
      await this.prisma.$transaction(async (tx) => {
        if (listing.direction === 'OFFER') {
          const amt = Number(listing.amount);
          await tx.wallet.updateMany({
            where: { userId: listing.creatorId, escrow: { gte: amt } },
            data: { escrow: { decrement: amt }, available: { increment: amt } },
          });
        }
        await tx.loanListing.update({
          where: { id: listing.id },
          data: { status: 'EXPIRED' },
        });
      });
    }

    const dueLoans = await this.prisma.lendLoan.findMany({
      where: { status: 'ACTIVE', dueAt: { lte: now } },
    });
    for (const loan of dueLoans) {
      const total = Number(loan.totalRepayment);
      let collected = false;
      await this.prisma.$transaction(async (tx) => {
        const debited = await tx.wallet.updateMany({
          where: { userId: loan.borrowerId, available: { gte: total } },
          data: { available: { decrement: total } },
        });
        if (debited.count === 1) {
          collected = true;
          await tx.wallet.update({
            where: { userId: loan.lenderId },
            data: { available: { increment: total } },
          });
          await tx.lendLoan.update({
            where: { id: loan.id },
            data: { status: 'REPAID', repaidAt: new Date() },
          });
          const ref = `AUTO-${randomUUID()}`;
          await tx.transaction.create({
            data: {
              userId: loan.borrowerId,
              type: 'LOAN_REPAYMENT',
              amount: total,
              status: 'COMPLETED',
              reference: ref,
              metadata: { loanId: loan.id, auto: true },
            },
          });
          await tx.transaction.create({
            data: {
              userId: loan.lenderId,
              type: 'LOAN_REPAYMENT',
              amount: total,
              status: 'COMPLETED',
              reference: `${ref}-IN`,
              metadata: { loanId: loan.id, auto: true },
            },
          });
        } else {
          await tx.lendLoan.update({
            where: { id: loan.id },
            data: { status: 'LATE' },
          });
        }
      });

      if (!collected) {
        try {
          const borrower = await this.prisma.user.findUnique({ where: { id: loan.borrowerId } });
          if (borrower) {
            const nextScore = Math.max(LENDING_CONFIG.scoreFloor, borrower.ajoScore - LENDING_CONFIG.latePenalty);
            await this.prisma.$transaction([
              this.prisma.user.update({
                where: { id: borrower.id },
                data: { ajoScore: nextScore },
              }),
              this.prisma.scoreEvent.create({
                data: {
                  userId: borrower.id,
                  event: 'LOAN_LATE_7D',
                  delta: nextScore - borrower.ajoScore,
                  scoreAfter: nextScore,
                },
              }),
              this.prisma.notification.create({
                data: {
                  userId: loan.lenderId,
                  title: 'Loan overdue',
                  body: `A ₦${total.toLocaleString('en-NG')} loan could not be auto-collected and is marked LATE.`,
                },
              }),
            ]);
          }
        } catch {
          // non-fatal
        }
      }
    }
  }
}
