import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { IsIn, IsInt, IsOptional, IsString, Matches } from 'class-validator';
import { PrismaService } from '../prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { enumForTier, KYC_LIMITS, tierOf, usedToday } from './limits';

class UpgradeDto {
  @IsInt()
  @IsIn([2, 3])
  tier!: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{11}$/, { message: 'BVN must be 11 digits' })
  bvn?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{11}$/, { message: 'NIN must be 11 digits' })
  nin?: string;
}

function hashIdentity(kind: 'bvn' | 'nin', value: string): string {
  const salt = process.env.KYC_HASH_SALT || process.env.JWT_SECRET || 'ajo-comfi-kyc';
  return createHmac('sha256', salt).update(`${kind}:${value}`).digest('hex');
}

function isTrivialDigits(value: string): boolean {
  return /^(\d)\1{10}$/.test(value) || value === '12345678901' || value === '01234567890';
}

function words(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
}

function assertNameMatch(expectedName: string, providerName?: string) {
  if (!providerName) return;
  const mine = words(expectedName);
  const theirs = words(providerName);
  if (!mine.length || !theirs.length) return;
  const matches = mine.filter((w) => theirs.includes(w)).length;
  const needed = Math.min(2, mine.length);
  if (matches < needed) {
    throw new BadRequestException(
      'Name on your BVN/NIN does not match your AJO ComFi profile name.',
    );
  }
}

async function verifyWithLiveProvider(
  displayName: string,
  bvn?: string,
  nin?: string,
): Promise<{ provider: string } | null> {
  const premblyKey = process.env.PREMBLY_API_KEY;
  if (premblyKey) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': premblyKey,
      ...(process.env.PREMBLY_APP_ID ? { app_id: process.env.PREMBLY_APP_ID } : {}),
    };
    if (bvn) {
      const res = await fetch('https://api.prembly.com/identitypass/verification/bvn', {
        method: 'POST',
        headers,
        body: JSON.stringify({ number: bvn }),
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok || json?.status === false) {
        throw new BadRequestException(json?.detail || json?.message || 'BVN verification failed');
      }
      const fullName = [json?.data?.firstName, json?.data?.middleName, json?.data?.lastName]
        .filter(Boolean)
        .join(' ');
      assertNameMatch(displayName, fullName);
    }
    if (nin) {
      const res = await fetch('https://api.prembly.com/identitypass/verification/vnin', {
        method: 'POST',
        headers,
        body: JSON.stringify({ number_nin: nin }),
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok || json?.status === false) {
        throw new BadRequestException(json?.detail || json?.message || 'NIN verification failed');
      }
      const fullName = [json?.data?.firstname, json?.data?.middlename, json?.data?.surname]
        .filter(Boolean)
        .join(' ');
      assertNameMatch(displayName, fullName);
    }
    return { provider: 'PREMBLY' };
  }

  const dojahKey = process.env.DOJAH_API_KEY;
  const dojahAppId = process.env.DOJAH_APP_ID;
  if (dojahKey && dojahAppId) {
    const headers = {
      Authorization: dojahKey,
      AppId: dojahAppId,
    };
    if (bvn) {
      const res = await fetch(
        `https://api.dojah.io/api/v1/kyc/bvn?bvn=${encodeURIComponent(bvn)}`,
        { headers },
      );
      const json: any = await res.json().catch(() => null);
      if (!res.ok || json?.error) {
        throw new BadRequestException(json?.error || 'BVN verification failed');
      }
      const fullName = [
        json?.entity?.first_name,
        json?.entity?.middle_name,
        json?.entity?.last_name,
      ]
        .filter(Boolean)
        .join(' ');
      assertNameMatch(displayName, fullName);
    }
    if (nin) {
      const res = await fetch(
        `https://api.dojah.io/api/v1/kyc/nin?nin=${encodeURIComponent(nin)}`,
        { headers },
      );
      const json: any = await res.json().catch(() => null);
      if (!res.ok || json?.error) {
        throw new BadRequestException(json?.error || 'NIN verification failed');
      }
      const fullName = [
        json?.entity?.first_name,
        json?.entity?.middle_name,
        json?.entity?.last_name,
      ]
        .filter(Boolean)
        .join(' ');
      assertNameMatch(displayName, fullName);
    }
    return { provider: 'DOJAH' };
  }

  return null;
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
      select: {
        kycTier: true,
        email: true,
        phone: true,
        bvnLast4: true,
        bvnVerifiedAt: true,
        ninLast4: true,
        ninVerifiedAt: true,
        kycProvider: true,
      },
    });
    const tier = tierOf(user?.kycTier);
    const lim = KYC_LIMITS[tier];
    const w = await usedToday(this.prisma, userId, 'WITHDRAWAL');
    const t = await usedToday(this.prisma, userId, 'TRANSFER_OUT');
    const hasLiveProvider = Boolean(
      process.env.PREMBLY_API_KEY ||
        (process.env.DOJAH_API_KEY && process.env.DOJAH_APP_ID),
    );
    return {
      tier,
      limits: lim,
      usedToday: { withdrawal: w, transfer: t },
      remainingToday: {
        withdrawal: Math.max(0, lim.daily - w),
        transfer: Math.max(0, lim.daily - t),
      },
      nextTier: tier < 3 ? tier + 1 : null,
      testMode: !hasLiveProvider && process.env.KYC_TEST_MODE === 'true',
      verification: {
        emailVerified: Boolean(user?.email),
        phoneVerified: Boolean(user?.phone),
        bvnVerified: Boolean(user?.bvnVerifiedAt),
        bvnLast4: user?.bvnLast4 || null,
        bvnVerifiedAt: user?.bvnVerifiedAt || null,
        ninVerified: Boolean(user?.ninVerifiedAt),
        ninLast4: user?.ninLast4 || null,
        ninVerifiedAt: user?.ninVerifiedAt || null,
        provider: user?.kycProvider || null,
      },
    };
  }

  @Post('upgrade')
  async upgrade(@Body() d: UpgradeDto, @Req() req: any) {
    const userId = req.user.sub;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        displayName: true,
        kycTier: true,
        bvnHash: true,
        bvnLast4: true,
        bvnVerifiedAt: true,
        ninHash: true,
        ninLast4: true,
        ninVerifiedAt: true,
      },
    });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const bvn = d.bvn?.trim();
    const nin = d.nin?.trim();

    if (!bvn && !nin && !user.bvnVerifiedAt && !user.ninVerifiedAt) {
      throw new BadRequestException('Enter your 11-digit BVN or NIN');
    }

    if (bvn && isTrivialDigits(bvn)) {
      throw new BadRequestException('Enter a valid 11-digit BVN');
    }
    if (nin && isTrivialDigits(nin)) {
      throw new BadRequestException('Enter a valid 11-digit NIN');
    }

    const nextBvnHash = bvn ? hashIdentity('bvn', bvn) : null;
    const nextNinHash = nin ? hashIdentity('nin', nin) : null;

    if (user.bvnHash && nextBvnHash && user.bvnHash !== nextBvnHash) {
      throw new BadRequestException(
        'Submitted BVN does not match your previously verified BVN.',
      );
    }
    if (user.ninHash && nextNinHash && user.ninHash !== nextNinHash) {
      throw new BadRequestException(
        'Submitted NIN does not match your previously verified NIN.',
      );
    }

    if (nextBvnHash) {
      const existingBvn = await this.prisma.user.findFirst({
        where: { bvnHash: nextBvnHash, id: { not: userId } },
        select: { id: true },
      });
      if (existingBvn) {
        throw new BadRequestException(
          'This BVN is already linked to another account.',
        );
      }
    }

    if (nextNinHash) {
      const existingNin = await this.prisma.user.findFirst({
        where: { ninHash: nextNinHash, id: { not: userId } },
        select: { id: true },
      });
      if (existingNin) {
        throw new BadRequestException(
          'This NIN is already linked to another account.',
        );
      }
    }

    const bvnToVerify = bvn && !user.bvnVerifiedAt ? bvn : undefined;
    const ninToVerify = nin && !user.ninVerifiedAt ? nin : undefined;

    const liveResult =
      bvnToVerify || ninToVerify
        ? await verifyWithLiveProvider(user.displayName, bvnToVerify, ninToVerify)
        : null;

    if ((bvnToVerify || ninToVerify) && !liveResult && process.env.KYC_TEST_MODE !== 'true') {
      throw new BadRequestException(
        'Identity verification is not available yet. Connect a BVN/NIN provider or enable KYC_TEST_MODE.',
      );
    }

    const now = new Date();
    const provider = liveResult
      ? liveResult.provider
      : bvnToVerify || ninToVerify
        ? 'SANDBOX_TEST'
        : undefined;
    const mode = liveResult ? 'LIVE' : 'TEST';

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        kycTier: enumForTier(d.tier),
        ...(bvnToVerify
          ? {
              bvnLast4: bvnToVerify.slice(-4),
              bvnHash: nextBvnHash,
              bvnVerifiedAt: now,
            }
          : {}),
        ...(ninToVerify
          ? {
              ninLast4: ninToVerify.slice(-4),
              ninHash: nextNinHash,
              ninVerifiedAt: now,
            }
          : {}),
        ...(provider ? { kycProvider: provider } : {}),
      },
      select: {
        kycTier: true,
        bvnLast4: true,
        bvnVerifiedAt: true,
        ninLast4: true,
        ninVerifiedAt: true,
        kycProvider: true,
      },
    });

    return {
      tier: tierOf(updated.kycTier),
      mode,
      provider: updated.kycProvider,
      bvnVerified: Boolean(updated.bvnVerifiedAt),
      bvnLast4: updated.bvnLast4,
      ninVerified: Boolean(updated.ninVerifiedAt),
      ninLast4: updated.ninLast4,
    };
  }
}
