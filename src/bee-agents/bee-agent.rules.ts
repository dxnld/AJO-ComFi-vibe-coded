import { SCORE_EVENTS } from '../score.service';

export const MAX_AGENT_LIVE_TX_NGN = 50_000;
export const MAX_AGENT_DAILY_NGN = 200_000;
export const MIN_LOAN_BORROWER_SCORE = 600;
export const MIN_AGENT_RESERVE_PCT = 20;
export const MAX_PAPER_TRADE_BALANCE_PCT = 10;

export type AgentMode = 'simulated' | 'live';
export type AgentStatus = 'ACTIVE' | 'PAUSED' | 'STOPPED';
export type PaperSide = 'LONG' | 'SHORT';

export function isAgentsGloballyEnabled(raw = process.env.AGENTS_ENABLED): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

export function getAgentMode(raw = process.env.AGENT_MODE): AgentMode {
  return (raw || '').trim().toLowerCase() === 'live' ? 'live' : 'simulated';
}

export function isAgentLendingEnabled(raw = process.env.LENDING_ENABLED): boolean {
  return (raw || '').trim().toLowerCase() === 'true';
}

export function evaluateSafetyCaps(input: {
  enabled: boolean;
  mode: AgentMode;
  agentStatus: string;
  amountNgn: number;
  dailySpentNgn: number;
  dailyCapNgn?: number;
  balanceNgn: number;
  reservePct?: number;
}): { allowed: boolean; reason: string } {
  if (!input.enabled) {
    return {
      allowed: false,
      reason: 'Global kill switch AGENTS_ENABLED=false is active',
    };
  }
  if (input.agentStatus !== 'ACTIVE') {
    return {
      allowed: false,
      reason: `Agent status is ${input.agentStatus}; must be ACTIVE`,
    };
  }
  if (!Number.isFinite(input.amountNgn) || input.amountNgn <= 0) {
    return { allowed: false, reason: 'Amount must be greater than zero' };
  }
  if (input.amountNgn > input.balanceNgn) {
    return {
      allowed: false,
      reason: `Insufficient agent balance (₦${input.balanceNgn.toLocaleString('en-NG')} available)`,
    };
  }
  const effectiveDailyCap = Math.min(
    MAX_AGENT_DAILY_NGN,
    Math.max(1000, Number(input.dailyCapNgn || MAX_AGENT_DAILY_NGN)),
  );
  if (input.dailySpentNgn + input.amountNgn > effectiveDailyCap) {
    return {
      allowed: false,
      reason: `Exceeds ₦${effectiveDailyCap.toLocaleString('en-NG')} daily per-agent cap`,
    };
  }
  if (input.mode === 'live' && input.amountNgn > MAX_AGENT_LIVE_TX_NGN) {
    return {
      allowed: false,
      reason: `Live mode transaction exceeds ₦${MAX_AGENT_LIVE_TX_NGN.toLocaleString('en-NG')} per-tx cap`,
    };
  }
  return { allowed: true, reason: 'Within safety limits' };
}

export function evaluateLoanDecision(input: {
  lendingEnabled: boolean;
  agentsEnabled: boolean;
  agentStatus: string;
  lenderBalanceNgn: number;
  reservePct: number;
  maxLoanAmount: number;
  borrowerScore: number;
  hasActiveDefault: boolean;
  requestedAmountNgn: number;
  sameOwner: boolean;
}): { accept: boolean; decision: 'ACCEPT' | 'REJECT'; reason: string } {
  if (!input.agentsEnabled) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: 'All agent actions are stopped by AGENTS_ENABLED=false',
    };
  }
  if (!input.lendingEnabled) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: 'Lending is currently disabled (LENDING_ENABLED=false)',
    };
  }
  if (input.agentStatus !== 'ACTIVE') {
    return {
      accept: false,
      decision: 'REJECT',
      reason: `Agent status is ${input.agentStatus} and cannot issue loans`,
    };
  }
  if (!Number.isFinite(input.requestedAmountNgn) || input.requestedAmountNgn <= 0) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: 'Requested loan amount must be greater than zero',
    };
  }
  if (input.borrowerScore < MIN_LOAN_BORROWER_SCORE) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: `Borrower Ajo Score is ${input.borrowerScore}; minimum required is ${MIN_LOAN_BORROWER_SCORE}`,
    };
  }
  if (input.hasActiveDefault) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: 'Borrower has an active late or defaulted loan',
    };
  }
  const effectiveMaxLoan = Math.min(
    MAX_AGENT_LIVE_TX_NGN,
    Math.max(0, Number(input.maxLoanAmount)),
  );
  if (input.requestedAmountNgn > effectiveMaxLoan) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: `Requested ₦${input.requestedAmountNgn.toLocaleString('en-NG')} exceeds agent lending limit of ₦${effectiveMaxLoan.toLocaleString('en-NG')}`,
    };
  }
  const effectiveReservePct = Math.max(
    MIN_AGENT_RESERVE_PCT,
    Math.min(90, Number(input.reservePct || MIN_AGENT_RESERVE_PCT)),
  );
  const minReserveBalance = (input.lenderBalanceNgn * effectiveReservePct) / 100;
  const remainingBalance = input.lenderBalanceNgn - input.requestedAmountNgn;
  if (remainingBalance < minReserveBalance) {
    return {
      accept: false,
      decision: 'REJECT',
      reason: `Cannot keep ${effectiveReservePct}% minimum reserve (₦${minReserveBalance.toLocaleString('en-NG')} required, ₦${Math.max(0, remainingBalance).toLocaleString('en-NG')} would remain)`,
    };
  }
  const scoreNote = input.sameOwner
    ? 'Same-owner loan excluded from Ajo Score changes'
    : 'Score & reserve checks passed';
  return {
    accept: true,
    decision: 'ACCEPT',
    reason: `Approved ₦${input.requestedAmountNgn.toLocaleString('en-NG')} for borrower (Score ${input.borrowerScore} >= ${MIN_LOAN_BORROWER_SCORE}, ${effectiveReservePct}% reserve kept). ${scoreNote}.`,
  };
}

export function computeAgentScoreDelta(
  currentScore: number,
  event: string,
  options?: { sameOwner?: boolean },
): { delta: number; nextScore: number; ignoredSameOwner: boolean } {
  const baseDelta = SCORE_EVENTS[event];
  if (baseDelta === undefined) {
    throw new Error(`Unknown score event: ${event}`);
  }
  if (options?.sameOwner) {
    return {
      delta: 0,
      nextScore: Math.min(1000, Math.max(0, currentScore)),
      ignoredSameOwner: true,
    };
  }
  const nextScore = Math.min(1000, Math.max(0, currentScore + baseDelta));
  return {
    delta: nextScore - currentScore,
    nextScore,
    ignoredSameOwner: false,
  };
}

export function evaluatePaperTradeOpen(input: {
  agentsEnabled: boolean;
  agentStatus: string;
  balanceNgn: number;
  openExposureNgn: number;
  side: PaperSide;
  collateralNgn: number;
  entryPrice: number;
  stopLossPrice: number;
}): { allowed: boolean; reason: string } {
  if (!input.agentsEnabled) {
    return { allowed: false, reason: 'Global kill switch AGENTS_ENABLED=false is active' };
  }
  if (input.agentStatus !== 'ACTIVE') {
    return { allowed: false, reason: `Agent is ${input.agentStatus}` };
  }
  if (!Number.isFinite(input.collateralNgn) || input.collateralNgn <= 0) {
    return { allowed: false, reason: 'Position size must be greater than zero' };
  }
  if (!Number.isFinite(input.entryPrice) || input.entryPrice <= 0) {
    return { allowed: false, reason: 'Invalid FX entry price' };
  }
  if (!Number.isFinite(input.stopLossPrice) || input.stopLossPrice <= 0) {
    return { allowed: false, reason: 'A valid positive stop-loss price is required' };
  }
  if (input.side === 'LONG' && input.stopLossPrice >= input.entryPrice) {
    return {
      allowed: false,
      reason: 'LONG stop-loss must be below the entry price',
    };
  }
  if (input.side === 'SHORT' && input.stopLossPrice <= input.entryPrice) {
    return {
      allowed: false,
      reason: 'SHORT stop-loss must be above the entry price',
    };
  }
  const maxPaperCap = Number(
    ((input.balanceNgn * MAX_PAPER_TRADE_BALANCE_PCT) / 100).toFixed(2),
  );
  if (input.openExposureNgn + input.collateralNgn > maxPaperCap + 0.001) {
    return {
      allowed: false,
      reason: `Paper trading position exceeds 10% balance cap (max ₦${maxPaperCap.toLocaleString('en-NG')} total exposure, 1x no leverage)`,
    };
  }
  return { allowed: true, reason: 'Paper trade within 10% cap and 1x stop-loss bounds' };
}

export function computePaperPositionPnl(input: {
  side: PaperSide;
  collateralNgn: number;
  entryPrice: number;
  currentPrice: number;
  stopLossPrice: number;
}): { pnlNgn: number; shouldStopOut: boolean } {
  if (input.entryPrice <= 0 || input.currentPrice <= 0) {
    return { pnlNgn: 0, shouldStopOut: false };
  }
  const shouldStopOut =
    input.side === 'LONG'
      ? input.currentPrice <= input.stopLossPrice
      : input.currentPrice >= input.stopLossPrice;

  const evalPrice = shouldStopOut ? input.stopLossPrice : input.currentPrice;
  const priceMovePct =
    input.side === 'LONG'
      ? (evalPrice - input.entryPrice) / input.entryPrice
      : (input.entryPrice - evalPrice) / input.entryPrice;

  const rawPnl = input.collateralNgn * priceMovePct;
  const clampedPnl = Math.max(-input.collateralNgn, rawPnl);
  return {
    pnlNgn: Number(clampedPnl.toFixed(2)),
    shouldStopOut,
  };
}
