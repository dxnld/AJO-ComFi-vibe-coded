import { BadRequestException } from '@nestjs/common';

export const KYC_LIMITS: Record<number, { single: number; daily: number; maxBalance: number | null }> = {
  1: { single: 50000, daily: 300000, maxBalance: 300000 },
  2: { single: 100000, daily: 500000, maxBalance: 500000 },
  3: { single: 1000000, daily: 5000000, maxBalance: null },
};

export function tierOf(v: any): number {
  const s = String(v || '');
  if (s === 'TIER0') return 1;
  if (s === 'TIER1') return 2;
  if (s === 'TIER2') return 3;
  const n = parseInt(s.replace(/\D/g, ''), 10);
  return n >= 1 && n <= 3 ? n : 1;
}

export function enumForTier(tier: number): 'TIER0' | 'TIER1' | 'TIER2' {
  if (tier >= 3) return 'TIER2';
  if (tier === 2) return 'TIER1';
  return 'TIER0';
}

// Start of today in Lagos time (UTC+1, no daylight saving)
export function startOfLagosDay(): Date {
  const lagos = new Date(Date.now() + 3600000);
  lagos.setUTCHours(0, 0, 0, 0);
  return new Date(lagos.getTime() - 3600000);
}

const naira = (n: number) => '₦' + n.toLocaleString('en-NG');

export async function usedToday(prisma: any, userId: string, type: string): Promise<number> {
  const a = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: {
      userId,
      type,
      status: { in: ['PENDING', 'COMPLETED'] },
      createdAt: { gte: startOfLagosDay() },
    },
  });
  return Number(a._sum.amount || 0);
}

export async function assertWithin(
  prisma: any,
  userId: string,
  type: 'WITHDRAWAL' | 'TRANSFER_OUT',
  amount: number,
) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { kycTier: true } });
  const tier = tierOf(user?.kycTier);
  const lim = KYC_LIMITS[tier];
  if (amount > lim.single) {
    throw new BadRequestException(
      'Tier ' + tier + ' limit: maximum ' + naira(lim.single) + ' per transaction. Upgrade your verification to raise it.',
    );
  }
  const used = await usedToday(prisma, userId, type);
  if (used + amount > lim.daily) {
    throw new BadRequestException(
      'Tier ' + tier + ' daily limit reached. You can still move ' + naira(Math.max(0, lim.daily - used)) + ' today.',
    );
  }
}

export async function assertBalanceCap(prisma: any, userId: string, amount: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { kycTier: true } });
  const tier = tierOf(user?.kycTier);
  const cap = KYC_LIMITS[tier].maxBalance;
  if (cap === null) return;
  const w = await prisma.wallet.findUnique({ where: { userId } });
  const total = Number(w?.available || 0) + Number(w?.pending || 0) + Number(w?.escrow || 0) + amount;
  if (total > cap) {
    throw new BadRequestException(
      'Tier ' + tier + ' wallets can hold at most ' + naira(cap) + '. Upgrade your verification to hold more.',
    );
  }
}
