import { createHmac, timingSafeEqual } from 'crypto';

export function toKobo(amountNgn: number): number {
  const n = Number(amountNgn);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error('Amount must be greater than zero');
  }
  return Math.round(n * 100);
}

export function fromKobo(amountKobo: number): number {
  const k = Number(amountKobo);
  if (!Number.isFinite(k) || k < 0) {
    throw new Error('Invalid kobo amount');
  }
  return Number((k / 100).toFixed(2));
}

export function verifyPaystackSignature(
  rawBody: string | Buffer,
  signature: string | undefined,
  secretKey: string,
): boolean {
  const sig = (signature || '').trim();
  const key = (secretKey || '').trim();
  if (!sig || !key) return false;
  const computed = createHmac('sha512', key).update(rawBody).digest('hex');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isVerifiedPaystackCharge(input: {
  status?: string;
  currency?: string;
  paidKobo?: number;
  expectedKobo: number;
}): boolean {
  const statusOk = (input.status || '').toLowerCase() === 'success';
  const currencyOk = (input.currency || 'NGN').toUpperCase() === 'NGN';
  const amountOk =
    Number.isFinite(Number(input.paidKobo)) &&
    Number(input.paidKobo) >= Number(input.expectedKobo) &&
    Number(input.expectedKobo) > 0;
  return statusOk && currencyOk && amountOk;
}

export function classifyPaystackTransferStatus(
  status?: string,
): 'COMPLETED' | 'FAILED' | 'REVERSED' | 'PENDING' {
  const s = (status || '').trim().toLowerCase();
  if (s === 'success') return 'COMPLETED';
  if (s === 'failed') return 'FAILED';
  if (s === 'reversed') return 'REVERSED';
  return 'PENDING';
}

