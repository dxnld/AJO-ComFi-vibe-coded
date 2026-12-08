import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createInMemoryPrisma } from './prisma.in-memory';

function attachInMemoryDelegates(target: any) {
  const mem = createInMemoryPrisma();
  for (const key of Object.keys(mem)) {
    if (key === '$connect' || key === '$disconnect') continue;
    Object.defineProperty(target, key, {
      value: mem[key],
      writable: true,
      configurable: true,
    });
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private useInMemory = false;

  isInMemory(): boolean {
    return this.useInMemory;
  }

  constructor() {
    const dbUrl = process.env.DATABASE_URL;
    super(dbUrl ? { datasources: { db: { url: dbUrl } } } : undefined);
    if (!dbUrl) {
      console.warn('[AJO ComFi] DATABASE_URL not set — running with in-memory store');
      this.useInMemory = true;
      attachInMemoryDelegates(this);
    }
  }

  async onModuleInit() {
    if (this.useInMemory) return;
    let timer: NodeJS.Timeout | undefined;
    try {
      const connectPromise = this.$connect();
      connectPromise.catch(() => {});
      await Promise.race([
        connectPromise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('DB connect timeout')), 6000);
        }),
      ]);
    } catch {
      console.warn('[AJO ComFi] PostgreSQL unreachable — falling back to in-memory store');
      this.useInMemory = true;
      attachInMemoryDelegates(this);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}