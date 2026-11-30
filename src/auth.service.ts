import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  async register(
    email: string,
    username: string,
    displayName: string,
    pin: string,
    phone?: string,
  ) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPhone = phone?.trim() || undefined;

    const verifiedOtp = await this.prisma.otp.findFirst({
      where: { phone: cleanEmail, verified: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!verifiedOtp) {
      throw new BadRequestException(
        'Email not verified. Please verify your email OTP first.',
      );
    }

    const exists = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: cleanEmail },
          { username: cleanUsername },
          ...(cleanPhone ? [{ phone: cleanPhone }] : []),
        ],
      },
    });

    if (exists) {
      throw new BadRequestException('Email or username already exists');
    }

    const pinHash = await bcrypt.hash(pin, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: cleanEmail,
          phone: cleanPhone || null,
          username: cleanUsername,
          displayName: displayName.trim(),
          pinHash,
          ajoScore: 500,
        },
      });

      await tx.wallet.create({
        data: {
          userId: newUser.id,
          available: 0,
          pending: 0,
          escrow: 0,
        },
      });

      return newUser;
    });

    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
    };
  }

  async login(identifier: string, pin: string) {
    const clean = (identifier || '').trim().toLowerCase();
    if (!clean) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = await this.prisma.user.findFirst({
      where: clean.includes('@')
        ? { email: clean }
        : { OR: [{ username: clean }, { email: clean }] },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.pinLockedUntil && new Date(user.pinLockedUntil) > new Date()) {
      throw new HttpException(
        'Too many wrong PIN attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const ok = await bcrypt.compare(pin, user.pinHash);
    if (!ok) {
      const fails = (user.pinFails || 0) + 1;
      const lockedUntil = fails >= 3 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFails: fails, pinLockedUntil: lockedUntil },
      });
      if (lockedUntil) {
        throw new HttpException(
          'Too many wrong PIN attempts. Locked for 15 minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.pinFails > 0 || user.pinLockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFails: 0, pinLockedUntil: null },
      });
    }

    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.safeUser(user);
  }

  async changePin(userId: string, currentPin: string, newPin: string) {
    if (currentPin === newPin) {
      throw new BadRequestException('New PIN must be different from current PIN');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const ok = await bcrypt.compare(currentPin, user.pinHash);
    if (!ok) throw new BadRequestException('Current PIN is incorrect');

    const pinHash = await bcrypt.hash(newPin, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash, pinFails: 0, pinLockedUntil: null },
    });
    return { ok: true };
  }

  async resetPin(
    target: { email?: string; phone?: string },
    newPin: string,
  ) {
    const cleanEmail = target.email?.trim().toLowerCase();
    const cleanPhone = target.phone?.trim();
    const key = cleanEmail || cleanPhone;
    if (!key) {
      throw new BadRequestException('Email address is required');
    }

    const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
    const verifiedOtp = await this.prisma.otp.findFirst({
      where: { phone: key, verified: true, createdAt: { gte: recentCutoff } },
      orderBy: { createdAt: 'desc' },
    });

    if (!verifiedOtp) {
      throw new BadRequestException(
        cleanEmail
          ? 'Verify a fresh OTP for this email first.'
          : 'Verify a fresh OTP for this phone number first.',
      );
    }

    const user = cleanEmail
      ? await this.prisma.user.findFirst({ where: { email: cleanEmail } })
      : await this.prisma.user.findUnique({ where: { phone: cleanPhone } });

    if (!user) {
      throw new BadRequestException('No account found for this email');
    }

    const pinHash = await bcrypt.hash(newPin, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { pinHash, pinFails: 0, pinLockedUntil: null },
    });

    return { ok: true };
  }

  async updateProfile(
    userId: string,
    displayName?: string,
    email?: string,
    phone?: string,
  ) {
    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!currentUser) {
      throw new UnauthorizedException('User not found');
    }

    const data: Record<string, any> = {};
    if (displayName && displayName.trim().length >= 2) {
      data.displayName = displayName.trim();
    }
    if (email !== undefined) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail) {
        const conflict = await this.prisma.user.findFirst({
          where: { email: cleanEmail, id: { not: userId } },
        });
        if (conflict) {
          throw new BadRequestException('Email is already used by another account');
        }
        data.email = cleanEmail;
      }
    }
    if (phone !== undefined) {
      const cleanPhone = phone.trim();
      if (cleanPhone) {
        if (cleanPhone !== (currentUser.phone || '')) {
          const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
          const verifiedOtp = await this.prisma.otp.findFirst({
            where: {
              phone: cleanPhone,
              verified: true,
              createdAt: { gte: recentCutoff },
            },
            orderBy: { createdAt: 'desc' },
          });
          if (!verifiedOtp) {
            throw new BadRequestException(
              'Verify your phone number with the 6-digit code first.',
            );
          }
        }
        const conflict = await this.prisma.user.findFirst({
          where: { phone: cleanPhone, id: { not: userId } },
        });
        if (conflict) {
          throw new BadRequestException('Phone number is already used by another account');
        }
        data.phone = cleanPhone;
      } else {
        data.phone = null;
      }
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return this.safeUser(updated);
  }

  private safeUser(u: any) {
    return {
      id: u.id,
      phone: u.phone || null,
      username: u.username,
      displayName: u.displayName,
      email: u.email || null,
      ajoScore: u.ajoScore,
      kycTier: u.kycTier,
      status: u.status,
      createdAt: u.createdAt,
    };
  }

  private sign(userId: string) {
    return {
      accessToken: this.jwt.sign({ sub: userId }),
    };
  }
}
