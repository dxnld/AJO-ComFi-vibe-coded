import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHmac } from 'crypto';
import {
  classifyPaystackTransferStatus,
  fromKobo,
  isVerifiedPaystackCharge,
  toKobo,
  verifyPaystackSignature,
} from './paystack.utils';

describe('Paystack kobo helpers', () => {
  it('converts NGN to integer kobo and back accurately', () => {
    assert.equal(toKobo(20000), 2000000);
    assert.equal(toKobo(123.45), 12345);
    assert.equal(fromKobo(2000000), 20000);
    assert.equal(fromKobo(12345), 123.45);
  });

  it('rejects non-positive NGN or negative kobo', () => {
    assert.throws(() => toKobo(0));
    assert.throws(() => toKobo(-500));
    assert.throws(() => fromKobo(-1));
  });
});

describe('verifyPaystackSignature', () => {
  it('accepts valid HMAC-SHA512 signature and rejects tampered payload or key', () => {
    const secret = 'sk_test_example_secret';
    const payload = JSON.stringify({ event: 'charge.success', data: { reference: 'PSK-123' } });
    const sig = createHmac('sha512', secret).update(payload).digest('hex');

    assert.equal(verifyPaystackSignature(payload, sig, secret), true);
    assert.equal(verifyPaystackSignature(payload + ' ', sig, secret), false);
    assert.equal(verifyPaystackSignature(payload, 'bad-sig', secret), false);
    assert.equal(verifyPaystackSignature(payload, sig, ''), false);
  });
});

describe('isVerifiedPaystackCharge', () => {
  it('verifies status, NGN currency, and kobo threshold', () => {
    assert.equal(
      isVerifiedPaystackCharge({
        status: 'success',
        currency: 'NGN',
        paidKobo: 500000,
        expectedKobo: 500000,
      }),
      true,
    );
    assert.equal(
      isVerifiedPaystackCharge({
        status: 'abandoned',
        currency: 'NGN',
        paidKobo: 500000,
        expectedKobo: 500000,
      }),
      false,
    );
    assert.equal(
      isVerifiedPaystackCharge({
        status: 'success',
        currency: 'USD',
        paidKobo: 500000,
        expectedKobo: 500000,
      }),
      false,
    );
    assert.equal(
      isVerifiedPaystackCharge({
        status: 'success',
        currency: 'NGN',
        paidKobo: 499900,
        expectedKobo: 500000,
      }),
      false,
    );
  });
});

describe('classifyPaystackTransferStatus', () => {
  it('maps Paystack transfer statuses to internal statuses', () => {
    assert.equal(classifyPaystackTransferStatus('success'), 'COMPLETED');
    assert.equal(classifyPaystackTransferStatus('SUCCESS'), 'COMPLETED');
    assert.equal(classifyPaystackTransferStatus('failed'), 'FAILED');
    assert.equal(classifyPaystackTransferStatus('reversed'), 'REVERSED');
    assert.equal(classifyPaystackTransferStatus('pending'), 'PENDING');
    assert.equal(classifyPaystackTransferStatus('otp'), 'PENDING');
    assert.equal(classifyPaystackTransferStatus(undefined), 'PENDING');
  });
});
