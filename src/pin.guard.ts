import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from './prisma.service';

@Injectable()
export class PinGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const userId = req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    if (!/^\d{6}$/.test(pin)) {
      throw new BadRequestException('A 6-digit PIN is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, pinHash: true, pinFails: true, pinLockedUntil: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const now = new Date();
    if (user.pinLockedUntil && new Date(user.pinLockedUntil) > now) {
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
        where: { id: userId },
        data: {
          pinFails: fails,
          pinLockedUntil: lockedUntil,
        },
      });
      if (lockedUntil) {
        throw new HttpException(
          'Too many wrong PIN attempts. PIN locked for 15 minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException(`Incorrect PIN (${3 - fails} tries left)`);
    }

    if (user.pinFails > 0 || user.pinLockedUntil) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { pinFails: 0, pinLockedUntil: null },
      });
    }

    if (req.body && 'pin' in req.body) {
      delete req.body.pin;
    }

    return true;
  }
}
