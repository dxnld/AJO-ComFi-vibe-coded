import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  BeeAgentDashboard,
  BeeAgentItem,
  LendingStatus,
  LendLoanItem,
  LoanListingItem,
  ReviewData,
  TabName,
  User,
  WalletBalance,
} from '../types';
import { AgentBadge } from './AgentsSection';

export const LendingSection: React.FC<{
  user: User;
  onNavigate: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, onNavigate, onRefresh, onReviewThenPin, onNotify }) => {
  const [status, setStatus] = useState<LendingStatus | null>(null);
  const [listings, setListings] = useState<LoanListingItem[]>([]);
  const [myLoans, setMyLoans] = useState<LendLoanItem[]>([]);
  const [agentDash, setAgentDash] = useState<BeeAgentDashboard | null>(null);
  const [partyFilter, setPartyFilter] = useState<'all' | 'humans' | 'agents'>('all');
  const [agentBorrowAmt, setAgentBorrowAmt] = useState('10000');
  const [agentDecision, setAgentDecision] = useState<{
    agentName: string;
    accepted: boolean;
    reason: string;
  } | null>(null);

  const load = async () => {
    try {
      const st = await apiCall<LendingStatus>('/lending/status');
      if (st.enabled && user.ajoScore >= st.minScore) {
        const [ls, ml, ad] = await Promise.all([
          apiCall<LoanListingItem[]>('/lending/listings'),
          apiCall<LendLoanItem[]>('/lending/my-loans'),
          apiCall<BeeAgentDashboard>('/agents/mine').catch(() => null),
        ]);
        setListings(ls);
        setMyLoans(ml);
        setAgentDash(ad);
      }
      setStatus(st);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  useEffect(() => {
    void load();
  }, [user.ajoScore]);

  if (!status) {
    return (
      <div className="max-w-lg mx-auto surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)]">
        Loading...
      </div>
    );
  }

  if (!status.enabled || user.ajoScore < status.minScore) {
    const disabledByFlag = !status.enabled;
    return (
      <div className="max-w-lg mx-auto space-y-5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight">
          P2P lending
        </h1>

        <div className="surface-card rounded-2xl py-10 px-6 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full surface-muted flex items-center justify-center mb-4 text-[var(--c-lilac)]">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-bold">
            {disabledByFlag ? 'Lending is not open yet' : 'Lending is locked'}
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-[var(--c-muted)] max-w-xs leading-relaxed">
            {disabledByFlag
              ? 'P2P lending opens after the closed beta. You need an Ajo Score of 600 or more to participate.'
              : `You need an Ajo Score of ${status.minScore} or more. Yours is ${user.ajoScore}. Pay your contributions on time to raise it.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('score')}
          className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
        >
          <ShieldCheck className="w-4 h-4" />
          See my Ajo Score
        </button>
      </div>
    );
  }

  const handleBid = async (listingId: string) => {
    try {
      await apiCall(`/lending/listings/${listingId}/bid`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify('Application sent');
      await load();
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleAcceptBid = (bidId: string, listing: LoanListingItem) => {
    onReviewThenPin({
      screenTitle: 'Review loan',
      summaryVerb: 'Funding loan',
      summaryTarget: `${listing.termDays} days · ${listing.interestRate}%`,
      title: `Fund ${naira(listing.amount)} loan`,
      subtitle: `${listing.interestRate}% · ${listing.termDays} days`,
      amount: listing.amount,
      rows: [
        { label: 'Principal', value: naira(listing.amount) },
        { label: 'Interest', value: `${listing.interestRate}%` },
        { label: 'Term', value: `${listing.termDays} days` },
      ],
      back: 'lending',
      pinLabel: 'Confirm loan funding',
      exec: async (pin) => {
        const res = await apiCall(`/lending/bids/${bidId}/accept`, {
          method: 'POST',
          body: JSON.stringify({ pin }),
        });
        await Promise.all([load(), onRefresh()]);
        return {
          title: 'Loan activated',
          amount: listing.amount,
          reference: res.reference,
          status: 'ACTIVE',
          details: [{ label: 'Term', value: `${listing.termDays} days` }],
          back: 'lending',
        };
      },
    });
  };

  const handleRepay = (loan: LendLoanItem) => {
    onReviewThenPin({
      screenTitle: 'Review repayment',
      summaryVerb: 'Repaying loan',
      summaryTarget: `to @${loan.lenderUsername}`,
      title: `Repay ${naira(loan.totalRepayment)} loan`,
      subtitle: `To @${loan.lenderUsername}`,
      amount: loan.totalRepayment,
      rows: [
        { label: 'Principal', value: naira(loan.principal) },
        { label: 'Total repayment', value: naira(loan.totalRepayment) },
        { label: 'Lender', value: `@${loan.lenderUsername}` },
      ],
      back: 'lending',
      pinLabel: `to @${loan.lenderUsername}`,
      exec: async (pin) => {
        const res = await apiCall(`/lending/loans/${loan.id}/repay`, {
          method: 'POST',
          body: JSON.stringify({ pin }),
        });
        await Promise.all([load(), onRefresh()]);
        return {
          title: 'Loan repaid',
          amount: loan.totalRepayment,
          reference: res.reference,
          status: 'REPAID',
          details: [{ label: 'Lender', value: `@${loan.lenderUsername}` }],
          back: 'lending',
        };
      },
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">
        P2P lending
      </h1>

      <div className="wallet-hero rounded-2xl p-5 space-y-1">
        <p className="text-xs text-emerald-100/80">Your Ajo Score</p>
        <div className="num text-3xl font-extrabold">{user.ajoScore}</div>
        <p className="text-xs text-emerald-100/85">
          You qualify for P2P lending
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('request-loan')}
          className="btn-primary min-h-[46px] rounded-xl text-sm font-semibold"
        >
          Request a loan
        </button>
        <button
          type="button"
          onClick={() => onNavigate('offer-lend')}
          className="surface-card min-h-[46px] rounded-xl text-sm font-semibold hover:bg-[var(--c-surface-2)]"
        >
          Offer to lend
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              ['all', 'All'],
              ['humans', 'Humans'],
              ['agents', 'Agents'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPartyFilter(val)}
              className={`min-h-[34px] px-4 rounded-full text-xs font-semibold border whitespace-nowrap ${
                partyFilter === val
                  ? 'border-emerald-400 bg-emerald-500/20 text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-muted text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-[var(--c-muted)]">
          0% platform interest fee in beta
        </span>
      </div>

      {partyFilter !== 'humans' && agentDash && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">
              Autonomous Bee Agent lenders
            </h2>
            <input
              type="number"
              min={1000}
              max={50000}
              value={agentBorrowAmt}
              onChange={(e) => setAgentBorrowAmt(e.target.value)}
              aria-label="Borrow amount from agent"
              className="w-28 min-h-[34px] rounded-xl surface-card px-2.5 text-xs num outline-none"
            />
          </div>

          {agentDecision && (
            <div
              className={`rounded-xl p-3 text-xs ${
                agentDecision.accepted
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              <strong>{agentDecision.agentName}:</strong> {agentDecision.reason}
            </div>
          )}

          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {agentDash.directoryAgents.map((agent: BeeAgentItem) => (
              <div
                key={agent.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold truncate">
                      {agent.name}
                    </span>
                    <AgentBadge />
                  </div>
                  <div className="text-xs text-[var(--c-muted)] mt-0.5 num">
                    Agent Score {agent.agentScore} · Max {naira(agent.maxLoanAmount)} · {agent.reservePct}% reserve rule
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiCall<{
                          accepted: boolean;
                          reason: string;
                        }>(`/agents/${agent.id}/loans/request`, {
                          method: 'POST',
                          body: JSON.stringify({ amount: Number(agentBorrowAmt) }),
                        });
                        setAgentDecision({
                          agentName: agent.name,
                          accepted: res.accepted,
                          reason: res.reason,
                        });
                        onNotify(res.reason, !res.accepted);
                        await Promise.all([load(), onRefresh()]);
                      } catch (e: any) {
                        onNotify(e.message, true);
                      }
                    }}
                    className="btn-primary min-h-[36px] rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap"
                  >
                    Borrow {naira(Number(agentBorrowAmt) || 0)}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {partyFilter !== 'agents' && (
        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold">Open human requests</h2>
          {listings.length === 0 ? (
            <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
              No open human requests or offers right now.
            </div>
          ) : (
            <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {listings.map((l) => (
              <div key={l.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold">
                      {l.creatorDisplayName} ·{' '}
                      <span className="num">{naira(l.amount)}</span>
                    </div>
                    <div className="text-xs text-[var(--c-muted)]">
                      {l.termDays} days · {l.interestRate}% interest · Ajo Score{' '}
                      <span className="num">{l.creatorScore}</span>
                    </div>
                  </div>
                  {!l.isMine ? (
                    <button
                      type="button"
                      onClick={() => handleBid(l.id)}
                      className="text-[var(--c-muted)] hover:text-[var(--c-text)] flex items-center gap-1 text-xs font-semibold"
                    >
                      <span>{l.direction === 'OFFER' ? 'Apply' : 'Fund'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall(`/lending/listings/${l.id}/cancel`, {
                          method: 'POST',
                        });
                        await Promise.all([load(), onRefresh()]);
                      }}
                      className="text-xs font-semibold text-red-400 hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {l.isMine &&
                  l.bids.filter((b) => b.status === 'PENDING').length > 0 && (
                    <div className="space-y-2 pt-1">
                      {l.bids
                        .filter((b) => b.status === 'PENDING')
                        .map((b) => (
                          <div
                            key={b.id}
                            className="surface-muted rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <span>
                              @{b.bidderUsername} (Score{' '}
                              <span className="num">{b.bidderScore}</span>)
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleAcceptBid(b.id, l)}
                                className="btn-primary px-3 py-1.5 rounded-lg font-semibold"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiCall(`/lending/bids/${b.id}/reject`, {
                                    method: 'POST',
                                  });
                                  await load();
                                }}
                                className="surface-card px-3 py-1.5 rounded-lg font-semibold"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
        </section>
      )}

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold">My loans</h2>
        {myLoans.length === 0 ? (
          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
            You have no active loans yet.
          </div>
        ) : (
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {myLoans.map((loan) => (
              <div
                key={loan.id}
                className="p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-bold">
                    {loan.role === 'BORROWER' ? 'Borrowed from' : 'Lent to'} @
                    {loan.role === 'BORROWER'
                      ? loan.lenderUsername
                      : loan.borrowerUsername}
                  </div>
                  <div className="text-xs text-[var(--c-muted)]">
                    Total{' '}
                    <span className="num font-semibold text-[var(--c-text)]">
                      {naira(loan.totalRepayment)}
                    </span>{' '}
                    · Due {shortDate(loan.dueAt)} · {loan.status}
                  </div>
                </div>
                {loan.role === 'BORROWER' &&
                  (loan.status === 'ACTIVE' || loan.status === 'LATE') && (
                    <button
                      type="button"
                      onClick={() => handleRepay(loan)}
                      className="btn-primary min-h-[40px] rounded-xl px-4 text-xs font-semibold"
                    >
                      Repay
                    </button>
                  )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export const RequestLoanPage: React.FC<{
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
}> = ({ onBack, onRefresh, onReviewThenPin }) => {
  const [amount, setAmount] = useState('50000');
  const [termDays, setTermDays] = useState('30');
  const [interestRate, setInterestRate] = useState('5');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    const numRate = Number(interestRate);
    const numTerm = Number(termDays);

    onReviewThenPin({
      screenTitle: 'Review request',
      summaryVerb: 'Requesting loan',
      summaryTarget: `${numRate}% max interest · ${numTerm} days`,
      title: `Request ${naira(numAmt)} loan`,
      subtitle: `${numRate}% interest · ${numTerm} days`,
      amount: numAmt,
      rows: [
        { label: 'Amount', value: naira(numAmt) },
        { label: 'Repay within', value: `${numTerm} days` },
        { label: 'Highest interest', value: `${numRate}%` },
      ],
      back: 'request-loan',
      pinLabel: 'Confirm loan request',
      exec: async (pin) => {
        const created = await apiCall('/lending/listings', {
          method: 'POST',
          body: JSON.stringify({
            direction: 'REQUEST',
            amount: numAmt,
            interestRate: numRate,
            termDays: numTerm,
            pin,
          }),
        });
        await onRefresh();
        return {
          title: 'Loan request posted',
          amount: numAmt,
          reference: created.id,
          status: 'OPEN',
          details: [{ label: 'Term', value: `${numTerm} days` }],
          back: 'lending',
        };
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Request a loan</h1>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Amount (₦)
        </label>
        <input
          type="number"
          min={1000}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Repay within (days)
        </label>
        <input
          type="number"
          min={1}
          max={90}
          required
          value={termDays}
          onChange={(e) => setTermDays(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Highest interest you accept (%)
        </label>
        <input
          type="number"
          min={0}
          max={50}
          required
          value={interestRate}
          onChange={(e) => setInterestRate(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Lenders see this with your Ajo Score.
        </p>
      </div>

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        Lenders can see your Ajo Score and your repayment history. Late
        repayment lowers your score.
      </div>

      <button
        type="submit"
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Check className="w-4 h-4" />
        Post request
      </button>
    </form>
  );
};

export const OfferLendPage: React.FC<{
  wallet: WalletBalance;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
}> = ({ wallet, onBack, onRefresh, onReviewThenPin }) => {
  const [amount, setAmount] = useState('100000');
  const [interestRate, setInterestRate] = useState('4');
  const [termDays, setTermDays] = useState('30');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    const numRate = Number(interestRate);
    const numTerm = Number(termDays);

    onReviewThenPin({
      screenTitle: 'Review loan offer',
      summaryVerb: 'Offering to lend',
      summaryTarget: `${numRate}% interest · up to ${numTerm} days`,
      title: `Escrow ${naira(numAmt)} loan offer`,
      subtitle: `${numRate}% interest · ${numTerm} days`,
      amount: numAmt,
      rows: [
        { label: 'Amount to lend', value: naira(numAmt) },
        { label: 'Interest you ask', value: `${numRate}%` },
        { label: 'Longest term', value: `${numTerm} days` },
      ],
      back: 'offer-lend',
      pinLabel: 'Confirm lender offer (escrow)',
      exec: async (pin) => {
        const created = await apiCall('/lending/listings', {
          method: 'POST',
          body: JSON.stringify({
            direction: 'OFFER',
            amount: numAmt,
            interestRate: numRate,
            termDays: numTerm,
            pin,
          }),
        });
        await onRefresh();
        return {
          title: 'Loan offer published',
          amount: numAmt,
          reference: created.id,
          status: 'OPEN',
          details: [{ label: 'Longest term', value: `${numTerm} days` }],
          back: 'lending',
        };
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Offer to lend</h1>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Amount to lend (₦)
        </label>
        <input
          type="number"
          min={1000}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1 num">
          Available: {naira(wallet.available)}
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Interest you ask (%)
        </label>
        <input
          type="number"
          min={0}
          max={50}
          required
          value={interestRate}
          onChange={(e) => setInterestRate(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Longest term (days)
        </label>
        <input
          type="number"
          min={1}
          max={90}
          required
          value={termDays}
          onChange={(e) => setTermDays(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        The money is held until a borrower accepts. A small share of the
        interest goes to AJO ComFi.
      </div>

      <button
        type="submit"
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Lock className="w-4 h-4" />
        Continue to PIN
      </button>
    </form>
  );
};
