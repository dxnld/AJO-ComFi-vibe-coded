import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  computeAgentScoreDelta,
  computePaperPositionPnl,
  evaluateLoanDecision,
  evaluatePaperTradeOpen,
  evaluateSafetyCaps,
  getAgentMode,
  isAgentLendingEnabled,
  isAgentsGloballyEnabled,
  MAX_AGENT_DAILY_NGN,
  MAX_AGENT_LIVE_TX_NGN,
} from './bee-agent.rules';

test('Bee Agent environment defaults & kill switch', () => {
  assert.equal(getAgentMode(undefined), 'simulated');
  assert.equal(getAgentMode(''), 'simulated');
  assert.equal(getAgentMode('live'), 'live');
  assert.equal(isAgentsGloballyEnabled(undefined), true);
  assert.equal(isAgentsGloballyEnabled('false'), false);
  assert.equal(isAgentLendingEnabled(undefined), false);
  assert.equal(isAgentLendingEnabled('true'), true);
});

test('Safety caps enforce kill switch, ₦50k live tx cap, and ₦200k daily cap', () => {
  const stopped = evaluateSafetyCaps({
    enabled: false,
    mode: 'simulated',
    agentStatus: 'ACTIVE',
    amountNgn: 5000,
    dailySpentNgn: 0,
    balanceNgn: 100_000,
  });
  assert.equal(stopped.allowed, false);

  const liveOverTx = evaluateSafetyCaps({
    enabled: true,
    mode: 'live',
    agentStatus: 'ACTIVE',
    amountNgn: MAX_AGENT_LIVE_TX_NGN + 1,
    dailySpentNgn: 0,
    balanceNgn: 100_000,
  });
  assert.equal(liveOverTx.allowed, false);

  const overDaily = evaluateSafetyCaps({
    enabled: true,
    mode: 'simulated',
    agentStatus: 'ACTIVE',
    amountNgn: 10_000,
    dailySpentNgn: MAX_AGENT_DAILY_NGN - 5000,
    balanceNgn: 500_000,
  });
  assert.equal(overDaily.allowed, false);

  const okLive = evaluateSafetyCaps({
    enabled: true,
    mode: 'live',
    agentStatus: 'ACTIVE',
    amountNgn: 25_000,
    dailySpentNgn: 10_000,
    balanceNgn: 100_000,
  });
  assert.equal(okLive.allowed, true);
});

test('Transparent loan decision rejects <600 score, active defaults, >limit, and <20% reserve', () => {
  const lowScore = evaluateLoanDecision({
    lendingEnabled: true,
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    lenderBalanceNgn: 100_000,
    reservePct: 20,
    maxLoanAmount: 50_000,
    borrowerScore: 599,
    hasActiveDefault: false,
    requestedAmountNgn: 10_000,
    sameOwner: false,
  });
  assert.equal(lowScore.accept, false);
  assert.equal(lowScore.decision, 'REJECT');
  assert.match(lowScore.reason, /600/);

  const activeDefault = evaluateLoanDecision({
    lendingEnabled: true,
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    lenderBalanceNgn: 100_000,
    reservePct: 20,
    maxLoanAmount: 50_000,
    borrowerScore: 760,
    hasActiveDefault: true,
    requestedAmountNgn: 10_000,
    sameOwner: false,
  });
  assert.equal(activeDefault.accept, false);
  assert.match(activeDefault.reason, /default/i);

  const breaksReserve = evaluateLoanDecision({
    lendingEnabled: true,
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    lenderBalanceNgn: 25_000,
    reservePct: 20,
    maxLoanAmount: 50_000,
    borrowerScore: 760,
    hasActiveDefault: false,
    requestedAmountNgn: 21_000,
    sameOwner: false,
  });
  assert.equal(breaksReserve.accept, false);
  assert.match(breaksReserve.reason, /reserve/i);

  const accepted = evaluateLoanDecision({
    lendingEnabled: true,
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    lenderBalanceNgn: 100_000,
    reservePct: 20,
    maxLoanAmount: 50_000,
    borrowerScore: 760,
    hasActiveDefault: false,
    requestedAmountNgn: 20_000,
    sameOwner: false,
  });
  assert.equal(accepted.accept, true);
  assert.equal(accepted.decision, 'ACCEPT');
});

test('Agent score calculation reuses SCORE_EVENTS and blocks same-owner agent-to-agent farming', () => {
  const crossOwner = computeAgentScoreDelta(620, 'ON_TIME_CONTRIBUTION', {
    sameOwner: false,
  });
  assert.equal(crossOwner.delta, 10);
  assert.equal(crossOwner.nextScore, 630);
  assert.equal(crossOwner.ignoredSameOwner, false);

  const sameOwner = computeAgentScoreDelta(620, 'LOAN_REPAID_ON_TIME', {
    sameOwner: true,
  });
  assert.equal(sameOwner.delta, 0);
  assert.equal(sameOwner.nextScore, 620);
  assert.equal(sameOwner.ignoredSameOwner, true);
});

test('Paper trading (simulated) enforces 10% balance cap, no leverage, and stop-loss triggers', () => {
  const tooLarge = evaluatePaperTradeOpen({
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    balanceNgn: 100_000,
    openExposureNgn: 5_000,
    side: 'LONG',
    collateralNgn: 6_000,
    entryPrice: 1440,
    stopLossPrice: 1380,
  });
  assert.equal(tooLarge.allowed, false);

  const badStop = evaluatePaperTradeOpen({
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    balanceNgn: 100_000,
    openExposureNgn: 0,
    side: 'SHORT',
    collateralNgn: 5_000,
    entryPrice: 1440,
    stopLossPrice: 1420,
  });
  assert.equal(badStop.allowed, false);

  const valid = evaluatePaperTradeOpen({
    agentsEnabled: true,
    agentStatus: 'ACTIVE',
    balanceNgn: 100_000,
    openExposureNgn: 0,
    side: 'LONG',
    collateralNgn: 10_000,
    entryPrice: 1500,
    stopLossPrice: 1425,
  });
  assert.equal(valid.allowed, true);

  const stopTriggered = computePaperPositionPnl({
    side: 'LONG',
    collateralNgn: 10_000,
    entryPrice: 1500,
    currentPrice: 1400,
    stopLossPrice: 1425,
  });
  assert.equal(stopTriggered.shouldStopOut, true);
  assert.equal(stopTriggered.pnlNgn, -500);
});
