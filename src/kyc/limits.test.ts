import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  KYC_LIMITS,
  enumForTier,
  startOfLagosDay,
  tierOf,
} from './limits';

describe('KYC tier helpers', () => {
  it('maps Prisma KycTier enums and numbers to tier 1..3', () => {
    assert.equal(tierOf('TIER0'), 1);
    assert.equal(tierOf('TIER1'), 2);
    assert.equal(tierOf('TIER2'), 3);
    assert.equal(tierOf(2), 2);
    assert.equal(tierOf('unknown'), 1);
  });

  it('maps numeric tiers back to Prisma KycTier enum names', () => {
    assert.equal(enumForTier(1), 'TIER0');
    assert.equal(enumForTier(2), 'TIER1');
    assert.equal(enumForTier(3), 'TIER2');
    assert.equal(enumForTier(9), 'TIER2');
  });

  it('defines strictly increasing transaction and balance limits per tier', () => {
    assert.ok(KYC_LIMITS[1].single < KYC_LIMITS[2].single);
    assert.ok(KYC_LIMITS[2].single < KYC_LIMITS[3].single);
    assert.ok(KYC_LIMITS[1].daily < KYC_LIMITS[2].daily);
    assert.ok(KYC_LIMITS[2].daily < KYC_LIMITS[3].daily);
    assert.equal(KYC_LIMITS[3].maxBalance, null);
  });

  it('computes startOfLagosDay aligned to UTC+1 midnight', () => {
    const start = startOfLagosDay();
    assert.ok(start instanceof Date);
    assert.equal(start.getUTCHours(), 23);
    assert.equal(start.getUTCMinutes(), 0);
    assert.equal(start.getUTCSeconds(), 0);
  });
});
