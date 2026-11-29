export interface UsdcToNgnQuoteMath {
  amountUsdc: number;
  rateNgnPerUsdc: number;
  feeBps: number;
  feeUsdc: number;
  feeNgn: number;
  grossNgn: number;
  netNgn: number;
}

export function calculateUsdcToNgnQuote(
  amountUsdc: number,
  rateNgnPerUsdc: number,
  feeBps = 2,
): UsdcToNgnQuoteMath {
  if (!Number.isFinite(amountUsdc) || amountUsdc <= 0) {
    throw new Error('USDC amount must be greater than zero');
  }
  if (!Number.isFinite(rateNgnPerUsdc) || rateNgnPerUsdc <= 0) {
    throw new Error('Exchange rate must be greater than zero');
  }
  if (!Number.isFinite(feeBps) || feeBps < 0 || feeBps >= 10000) {
    throw new Error('Invalid fee basis points');
  }

  const normalizedUsdc = Number(amountUsdc.toFixed(6));
  const normalizedRate = Number(rateNgnPerUsdc.toFixed(2));
  const grossNgn = Number((normalizedUsdc * normalizedRate).toFixed(2));
  const feeUsdc = Number(((normalizedUsdc * feeBps) / 10000).toFixed(6));
  const feeNgn = Number((feeUsdc * normalizedRate).toFixed(2));
  const netNgn = Number(Math.max(0, grossNgn - feeNgn).toFixed(2));

  return {
    amountUsdc: normalizedUsdc,
    rateNgnPerUsdc: normalizedRate,
    feeBps,
    feeUsdc,
    feeNgn,
    grossNgn,
    netNgn,
  };
}

export function estimateUsdcIndicativeNgn(
  usdcBalance: number,
  rateNgnPerUsdc: number,
): number {
  if (!Number.isFinite(usdcBalance) || usdcBalance <= 0) return 0;
  if (!Number.isFinite(rateNgnPerUsdc) || rateNgnPerUsdc <= 0) return 0;
  return Number((usdcBalance * rateNgnPerUsdc).toFixed(2));
}
