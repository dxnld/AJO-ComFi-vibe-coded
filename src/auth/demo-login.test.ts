import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  AuthService,
  DEMO_USER_EMAIL,
  DEMO_USER_PIN,
  DEMO_USER_USERNAME,
} from '../auth.service';
import { createInMemoryPrisma } from '../prisma.in-memory';

describe('Judge demo login & seeding', () => {
  it('provisions pre-funded judgedemo user and signs JWT via demoLogin()', async () => {
    const prisma = createInMemoryPrisma();
    const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
    const auth = new AuthService(prisma as any, jwtStub as any);

    const res = await auth.demoLogin();
    assert.equal(res.user.username, DEMO_USER_USERNAME);
    assert.equal(res.user.email, DEMO_USER_EMAIL);
    assert.equal(res.demoPin, DEMO_USER_PIN);
    assert.ok(res.accessToken.startsWith('jwt-'));

    const wallet = await prisma.wallet.findUnique({
      where: { userId: res.user.id },
    });
    assert.equal(Number(wallet.available), 250000);
    assert.equal(Number(wallet.usdcBalance), 150);

    const loginRes = await auth.login(DEMO_USER_USERNAME, DEMO_USER_PIN);
    assert.equal(loginRes.user.id, res.user.id);
  });

  it('never locks judgedemo after repeated wrong PIN attempts', async () => {
    const prisma = createInMemoryPrisma();
    const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
    const auth = new AuthService(prisma as any, jwtStub as any);

    await auth.ensureDemoUser();

    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => auth.login(DEMO_USER_USERNAME, '000000'));
    }

    const ok = await auth.login(DEMO_USER_EMAIL, DEMO_USER_PIN);
    assert.equal(ok.user.username, DEMO_USER_USERNAME);
  });
});
