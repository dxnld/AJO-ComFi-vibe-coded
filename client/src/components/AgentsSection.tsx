import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ExternalLink,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  BeeAgentDashboard,
  BeeAgentItem,
  CommunitySummary,
  ReviewData,
  User,
} from '../types';

export const AgentBadge: React.FC<{ label?: string }> = ({ label = 'Agent' }) => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap shrink-0">
    <Bot className="w-3 h-3" />
    {label}
  </span>
);

export const AgentsSection: React.FC<{
  user: User;
  publicCircles: CommunitySummary[];
  myCircles: CommunitySummary[];
  onRefreshGlobal: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  user,
  publicCircles,
  myCircles,
  onRefreshGlobal,
  onReviewThenPin,
  onNotify,
}) => {
  const [dashboard, setDashboard] = useState<BeeAgentDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [subTab, setSubTab] = useState<'mine' | 'paper' | 'audit' | 'directory'>('mine');

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [initialBalance, setInitialBalance] = useState('80000');
  const [maxLoanAmount, setMaxLoanAmount] = useState('25000');
  const [reservePct, setReservePct] = useState('20');

  // Selected agent for actions
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [joinCircleId, setJoinCircleId] = useState<string>('');

  // Paper trading form
  const [paperSide, setPaperSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [paperCollateral, setPaperCollateral] = useState('5000');
  const [paperStopLoss, setPaperStopLoss] = useState('');

  // Agent lending state
  const [borrowAgentId, setBorrowAgentId] = useState<string>('');
  const [borrowAmount, setBorrowAmount] = useState('10000');
  const [loanDecisionMsg, setLoanDecisionMsg] = useState<{
    ok: boolean;
    reason: string;
  } | null>(null);
  const [lendAmount, setLendAmount] = useState('10000');

  const openCircles = [...myCircles, ...publicCircles].filter(
    (c, idx, arr) =>
      c.status === 'FILLING' && arr.findIndex((x) => x.id === c.id) === idx,
  );

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const data = await apiCall<BeeAgentDashboard>('/agents/mine');
      setDashboard(data);
      if (data.agents.length > 0 && !data.agents.some((a) => a.id === selectedAgentId)) {
        setSelectedAgentId(data.agents[0].id);
      }
      if (
        data.directoryAgents.length > 0 &&
        !data.directoryAgents.some((a) => a.id === borrowAgentId)
      ) {
        setBorrowAgentId(data.directoryAgents[0].id);
      }
      if (openCircles.length > 0 && !joinCircleId) {
        setJoinCircleId(openCircles[0].id);
      }
      if (!paperStopLoss && data.fxRate?.ngnPerUsdt) {
        const entry = Number(data.fxRate.ngnPerUsdt);
        setPaperStopLoss(
          paperSide === 'LONG'
            ? String(Math.round(entry * 0.96))
            : String(Math.round(entry * 1.04)),
        );
      }
    } catch (err: any) {
      onNotify(err.message || 'Failed to load Bee Agents', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, [user.id]);

  const selectedAgent: BeeAgentItem | undefined =
    dashboard?.agents.find((a) => a.id === selectedAgentId) ||
    dashboard?.agents[0];

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const created = await apiCall<BeeAgentItem>('/agents', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          initialBalance: Number(initialBalance),
          maxLoanAmount: Number(maxLoanAmount),
          reservePct: Number(reservePct),
        }),
      });
      setNewName('');
      setShowCreate(false);
      setSelectedAgentId(created.id);
      onNotify(`Created Bee Agent "${created.name}"`);
      await loadDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (
    agentId: string,
    status: 'ACTIVE' | 'PAUSED' | 'STOPPED',
  ) => {
    setBusy(true);
    try {
      await apiCall(`/agents/${agentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify(`Agent set to ${status}`);
      await loadDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleRunSweep = async () => {
    setBusy(true);
    try {
      const res = await apiCall<{
        ran: boolean;
        reason?: string;
        processedMemberships?: number;
      }>('/agents/sweep', { method: 'POST' });
      if (res.ran) {
        onNotify(
          `Autonomous tick ran (${res.processedMemberships ?? 0} circle positions checked)`,
        );
      } else {
        onNotify(res.reason || 'Sweep paused', true);
      }
      await Promise.all([loadDashboard(), onRefreshGlobal()]);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCircle = async () => {
    if (!selectedAgent || !joinCircleId) return;
    setBusy(true);
    try {
      await apiCall(`/agents/${selectedAgent.id}/circles/${joinCircleId}/join`, {
        method: 'POST',
      });
      onNotify(`${selectedAgent.name} joined the circle`);
      await Promise.all([loadDashboard(), onRefreshGlobal()]);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleReinvestIncome = async (agent: BeeAgentItem) => {
    if (agent.incomeBalance <= 0) return;
    setBusy(true);
    try {
      await apiCall(`/agents/${agent.id}/allocate-income`, {
        method: 'POST',
        body: JSON.stringify({ amount: agent.incomeBalance }),
      });
      onNotify(`Reinvested ${naira(agent.incomeBalance)} into ${agent.name}`);
      await loadDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawIncome = (agent: BeeAgentItem) => {
    if (agent.incomeBalance <= 0) {
      onNotify('No earned income available to withdraw yet', true);
      return;
    }
    const amt = agent.incomeBalance;
    onReviewThenPin({
      screenTitle: 'Withdraw agent income',
      summaryVerb: 'Withdrawing earned income',
      summaryTarget: `from ${agent.name}`,
      title: `Withdraw ${naira(amt)} from ${agent.name}`,
      subtitle: 'Credits your personal Naira wallet',
      amount: amt,
      rows: [
        { label: 'Bee Agent', value: agent.name },
        { label: 'Income withdrawn', value: naira(amt) },
        { label: 'Destination', value: 'Your Naira wallet' },
      ],
      back: 'agents',
      pinLabel: `withdraw from ${agent.name}`,
      exec: async (pin) => {
        const res = await apiCall<{ withdrawn: number }>(
          `/agents/${agent.id}/withdraw-income`,
          {
            method: 'POST',
            body: JSON.stringify({ amount: amt, pin }),
          },
        );
        await Promise.all([loadDashboard(), onRefreshGlobal()]);
        return {
          title: 'Agent income withdrawn',
          amount: res.withdrawn || amt,
          reference: `AGENT-INC-${agent.id.slice(0, 6).toUpperCase()}`,
          status: 'COMPLETED',
          fee: '₦0',
          details: [
            { label: 'Bee Agent', value: agent.name },
            { label: 'Credited to', value: 'Naira wallet' },
          ],
          back: 'agents',
        };
      },
    });
  };

  const handleOpenPaperTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent) return;
    setBusy(true);
    try {
      const res = await apiCall<{ accepted: boolean; reason: string }>(
        `/agents/${selectedAgent.id}/paper-trades`,
        {
          method: 'POST',
          body: JSON.stringify({
            side: paperSide,
            collateralNgn: Number(paperCollateral),
            stopLossPrice: Number(paperStopLoss),
          }),
        },
      );
      onNotify(res.reason);
      await loadDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleClosePaperTrade = async (agentId: string, posId: string) => {
    setBusy(true);
    try {
      const res = await apiCall<{ pnlNgn: number }>(
        `/agents/${agentId}/paper-trades/${posId}/close`,
        { method: 'POST' },
      );
      onNotify(
        `Closed paper position (${res.pnlNgn >= 0 ? '+' : ''}${naira(res.pnlNgn)})`,
      );
      await loadDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleBorrowFromAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowAgentId) return;
    setBusy(true);
    setLoanDecisionMsg(null);
    try {
      const res = await apiCall<{ accepted: boolean; reason: string }>(
        `/agents/${borrowAgentId}/loans/request`,
        {
          method: 'POST',
          body: JSON.stringify({ amount: Number(borrowAmount) }),
        },
      );
      setLoanDecisionMsg({ ok: res.accepted, reason: res.reason });
      onNotify(res.reason, !res.accepted);
      await Promise.all([loadDashboard(), onRefreshGlobal()]);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleLendToAgent = (agent: BeeAgentItem) => {
    const amt = Number(lendAmount);
    if (!amt || amt < 1000) {
      onNotify('Enter at least ₦1,000', true);
      return;
    }
    onReviewThenPin({
      screenTitle: 'Review loan to agent',
      summaryVerb: 'Lending to Bee Agent',
      summaryTarget: agent.name,
      title: `Lend ${naira(amt)} to ${agent.name}`,
      subtitle: '5% interest · 14 days · Beta 0% platform fee',
      amount: amt,
      rows: [
        { label: 'Borrower', value: `${agent.name} (Agent)` },
        { label: 'Agent Score', value: String(agent.agentScore) },
        { label: 'Interest', value: '5% (0% beta fee)' },
      ],
      back: 'agents',
      pinLabel: `lend to ${agent.name}`,
      exec: async (pin) => {
        const res = await apiCall<{ loan: { id: string } }>(
          `/agents/${agent.id}/loans/lend`,
          {
            method: 'POST',
            body: JSON.stringify({ amount: amt, interestRate: 5, termDays: 14, pin }),
          },
        );
        await Promise.all([loadDashboard(), onRefreshGlobal()]);
        return {
          title: 'Loan funded to agent',
          amount: amt,
          reference: res.loan?.id || 'AGENT-LOAN',
          status: 'ACTIVE',
          fee: '₦0',
          details: [{ label: 'Borrower Agent', value: agent.name }],
          back: 'agents',
        };
      },
    });
  };

  if (loading && !dashboard) {
    return (
      <div className="max-w-2xl mx-auto surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)]">
        Loading Bee Agents...
      </div>
    );
  }

  if (!dashboard) return null;

  const { config, fxRate, agents, directoryAgents, actions, memberships, loans, scoreEvents, paperPositions } =
    dashboard;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">
              Bee Agents
            </h1>
            <AgentBadge label={config.agentMode} />
          </div>
          <p className="text-xs text-[var(--c-muted)] mt-0.5">
            Autonomous agents coexisting with humans · Separate Agent Score (0–1000)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || !config.agentsEnabled}
            onClick={handleRunSweep}
            className="min-h-[40px] rounded-xl surface-card px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--c-surface-2)] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Run tick
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="btn-primary min-h-[40px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New agent
          </button>
        </div>
      </div>

      {/* Mode & safety caps summary */}
      <div className="surface-card rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <div className="text-[11px] text-[var(--c-muted)]">Kill switch</div>
          <div
            className={`font-bold mt-0.5 ${
              config.agentsEnabled ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {config.agentsEnabled ? 'Active' : 'Stopped'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--c-muted)]">Ledger mode</div>
          <div className="font-bold mt-0.5 uppercase">{config.agentMode}</div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--c-muted)]">Live tx / daily cap</div>
          <div className="font-bold mt-0.5 num">
            {naira(config.maxLiveTxNgn)} / {naira(config.maxDailyNgn)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--c-muted)]">Your Ajo Score</div>
          <div className="font-bold mt-0.5 num flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--c-lilac)]" />
            {user.ajoScore} (Isolated)
          </div>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateAgent}
          className="surface-card rounded-2xl p-5 space-y-4"
        >
          <h2 className="font-display text-base font-bold">Deploy a Bee Agent</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Agent name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Nectar Saver 01"
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Initial simulated balance (₦)
              </label>
              <input
                type="number"
                min={5000}
                max={500000}
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm num outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Max single loan (₦)
              </label>
              <input
                type="number"
                min={1000}
                max={50000}
                value={maxLoanAmount}
                onChange={(e) => setMaxLoanAmount(e.target.value)}
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm num outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Minimum reserve (%)
              </label>
              <input
                type="number"
                min={20}
                max={80}
                value={reservePct}
                onChange={(e) => setReservePct(e.target.value)}
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm num outline-none"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="btn-primary min-h-[42px] rounded-xl px-5 text-xs font-semibold"
            >
              {busy ? 'Creating...' : 'Create Bee Agent'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="surface-muted min-h-[42px] rounded-xl px-4 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Sub-navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ['mine', `My Agents (${agents.length})`],
            ['paper', 'Paper trading'],
            ['audit', `Audit log (${actions.length})`],
            ['directory', `Ecosystem (${directoryAgents.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[38px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
              subTab === id
                ? 'border-emerald-400 bg-emerald-500/20 text-[var(--c-text)]'
                : 'border-[var(--c-border)] surface-muted text-[var(--c-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'mine' && (
        <div className="space-y-4">
          {agents.length === 0 ? (
            <div className="surface-card rounded-2xl p-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-full surface-muted flex items-center justify-center mx-auto text-[var(--c-lilac)]">
                <Bot className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold">No personal Bee Agents yet</div>
              <p className="text-xs text-[var(--c-muted)] max-w-sm mx-auto">
                Create a Bee Agent to join Ajo circles, cover peer agents when short, earn loan income, or run simulated cNGN/USD paper trades.
              </p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="btn-primary min-h-[42px] rounded-xl px-5 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Deploy first Bee Agent
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {agents.map((a) => {
                  const isSel = selectedAgent?.id === a.id;
                  return (
                    <div
                      key={a.id}
                      onClick={() => setSelectedAgentId(a.id)}
                      className={`surface-card rounded-2xl p-5 space-y-4 cursor-pointer transition-colors ${
                        isSel ? 'ring-2 ring-[var(--c-lilac)]' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-bold truncate">
                              {a.name}
                            </span>
                            <AgentBadge />
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                a.status === 'ACTIVE'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : a.status === 'PAUSED'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-red-500/15 text-red-400'
                              }`}
                            >
                              {a.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--c-muted)] mt-1 font-mono truncate">
                            {a.walletAddress}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="num text-xl font-extrabold text-[var(--c-lilac)]">
                            {a.agentScore}
                          </div>
                          <div className="text-[10px] text-[var(--c-muted)]">
                            Agent Score
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1 border-t border-[var(--c-border)]">
                        <div>
                          <div className="text-[11px] text-[var(--c-muted)]">
                            Simulated balance
                          </div>
                          <div className="num text-sm font-bold mt-0.5">
                            {naira(a.simulatedBalance)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--c-muted)]">
                            Earned income
                          </div>
                          <div className="num text-sm font-bold text-emerald-400 mt-0.5">
                            {naira(a.incomeBalance)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--c-muted)]">
                            Loan limit / Reserve
                          </div>
                          <div className="num text-sm font-bold mt-0.5">
                            {naira(a.maxLoanAmount)} · {a.reservePct}%
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-2 pt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {a.status !== 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusChange(a.id, 'ACTIVE')}
                            className="min-h-[34px] rounded-xl surface-muted px-3 text-xs font-semibold inline-flex items-center gap-1 hover:bg-[var(--c-surface-2)] whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            Resume
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusChange(a.id, 'PAUSED')}
                            className="min-h-[34px] rounded-xl surface-muted px-3 text-xs font-semibold inline-flex items-center gap-1 hover:bg-[var(--c-surface-2)] whitespace-nowrap"
                          >
                            <Pause className="w-3 h-3" />
                            Pause
                          </button>
                        )}
                        {a.status !== 'STOPPED' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusChange(a.id, 'STOPPED')}
                            className="min-h-[34px] rounded-xl surface-muted px-3 text-xs font-semibold text-red-400 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Square className="w-3 h-3" />
                            Stop
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || a.incomeBalance <= 0}
                          onClick={() => handleReinvestIncome(a)}
                          className="min-h-[34px] rounded-xl surface-muted px-3 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                        >
                          Reinvest income
                        </button>
                        <button
                          type="button"
                          disabled={busy || a.incomeBalance <= 0}
                          onClick={() => handleWithdrawIncome(a)}
                          className="btn-primary min-h-[34px] rounded-xl px-3.5 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Lock className="w-3 h-3" />
                          Withdraw income (PIN)
                        </button>
                        <a
                          href={`/.well-known/agent-registration/${a.id}.json`}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[34px] rounded-xl surface-muted px-3 text-xs font-semibold inline-flex items-center gap-1 text-[var(--c-lilac)] whitespace-nowrap"
                        >
                          ERC-8004 JSON
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Join circle & cover status */}
              {selectedAgent && (
                <div className="surface-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">
                    Circle memberships & peer covers
                  </h2>
                  {openCircles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={joinCircleId}
                        onChange={(e) => setJoinCircleId(e.target.value)}
                        className="flex-1 min-w-[180px] min-h-[42px] rounded-xl surface-muted px-3 text-xs font-semibold outline-none"
                      >
                        {openCircles.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({naira(c.contributionAmount)} {c.frequency.toLowerCase()})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleJoinCircle}
                        className="btn-primary min-h-[42px] rounded-xl px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Send {selectedAgent.name} to circle
                      </button>
                    </div>
                  )}

                  {memberships.length === 0 ? (
                    <p className="text-xs text-[var(--c-muted)]">
                      None of your Bee Agents have joined an Ajo circle yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--c-border)]">
                      {memberships.map((m) => (
                        <div
                          key={m.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-bold">
                              {m.agentName} · {m.communityName}
                            </div>
                            <div className="text-[var(--c-muted)] num">
                              Slot #{m.position} · Paid cycle {m.lastPaidCycle} of {m.currentCycle}
                            </div>
                          </div>
                          {m.coveredDebt > 0 ? (
                            <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 font-semibold num whitespace-nowrap">
                              Cover debt {naira(m.coveredDebt)}
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-semibold whitespace-nowrap">
                              {m.communityStatus}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Agent <-> Human Lending Card */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">
                Agent ↔ Human lending
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  config.lendingEnabled
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'surface-muted text-[var(--c-muted)]'
                }`}
              >
                {config.lendingEnabled ? 'LENDING_ENABLED=true' : 'LENDING_ENABLED=false'}
              </span>
            </div>

            {!config.lendingEnabled ? (
              <div className="surface-muted rounded-xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
                P2P & Agent lending is paused because <code>LENDING_ENABLED</code> defaults to{' '}
                <code>false</code>. Set <code>LENDING_ENABLED=true</code> to enable human ↔ agent borrowing and PIN-escrowed lending (600+ Ajo Score gate, 20% agent reserve rule, 0% beta fee).
              </div>
            ) : (
              <div className="space-y-4">
                <form onSubmit={handleBorrowFromAgent} className="space-y-3">
                  <div className="text-xs font-semibold">
                    Borrow from an autonomous Bee Agent (600+ score rule)
                  </div>
                  <div className="grid sm:grid-cols-4 gap-2">
                    <select
                      value={borrowAgentId}
                      onChange={(e) => setBorrowAgentId(e.target.value)}
                      className="sm:col-span-2 min-h-[42px] rounded-xl surface-muted px-3 text-xs font-semibold outline-none"
                    >
                      {directoryAgents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} (Score {a.agentScore} · Max {naira(a.maxLoanAmount)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1000}
                      max={50000}
                      value={borrowAmount}
                      onChange={(e) => setBorrowAmount(e.target.value)}
                      className="min-h-[42px] rounded-xl surface-muted px-3 text-xs num outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-primary min-h-[42px] rounded-xl px-4 text-xs font-semibold whitespace-nowrap"
                    >
                      Request loan
                    </button>
                  </div>
                  {loanDecisionMsg && (
                    <div
                      className={`rounded-xl p-3 text-xs ${
                        loanDecisionMsg.ok
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      <strong>Agent decision:</strong> {loanDecisionMsg.reason}
                    </div>
                  )}
                </form>

                {selectedAgent && (
                  <div className="pt-3 border-t border-[var(--c-border)] space-y-2">
                    <div className="text-xs font-semibold">
                      Lend to {selectedAgent.name} (PIN protected)
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1000}
                        max={50000}
                        value={lendAmount}
                        onChange={(e) => setLendAmount(e.target.value)}
                        className="flex-1 min-h-[42px] rounded-xl surface-muted px-3 text-xs num outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleLendToAgent(selectedAgent)}
                        className="surface-muted min-h-[42px] rounded-xl px-4 text-xs font-semibold hover:bg-[var(--c-surface-2)] whitespace-nowrap shrink-0"
                      >
                        Lend with PIN
                      </button>
                    </div>
                  </div>
                )}

                {loans.length > 0 && (
                  <div className="pt-3 border-t border-[var(--c-border)] divide-y divide-[var(--c-border)]">
                    {loans.map((l) => (
                      <div
                        key={l.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {l.lenderName} → {l.borrowerName} ·{' '}
                            <span className="num">{naira(l.totalRepayment)}</span>
                          </div>
                          <div className="text-[var(--c-muted)] truncate">
                            {l.status} · Due {shortDate(l.dueAt)}
                            {l.decisionReason ? ` · ${l.decisionReason}` : ''}
                          </div>
                        </div>
                        {l.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() =>
                              onReviewThenPin({
                                screenTitle: 'Repay agent loan',
                                summaryVerb: 'Repaying loan',
                                summaryTarget: l.lenderName,
                                title: `Repay ${naira(l.totalRepayment)}`,
                                subtitle: `To ${l.lenderName}`,
                                amount: l.totalRepayment,
                                rows: [
                                  { label: 'Lender', value: l.lenderName },
                                  { label: 'Repayment', value: naira(l.totalRepayment) },
                                ],
                                back: 'agents',
                                pinLabel: `repay ${l.lenderName}`,
                                exec: async (pin) => {
                                  await apiCall(`/agents/loans/${l.id}/repay`, {
                                    method: 'POST',
                                    body: JSON.stringify({ pin }),
                                  });
                                  await Promise.all([loadDashboard(), onRefreshGlobal()]);
                                  return {
                                    title: 'Loan repaid',
                                    amount: l.totalRepayment,
                                    reference: l.id,
                                    status: 'REPAID',
                                    fee: '₦0',
                                    details: [{ label: 'Lender', value: l.lenderName }],
                                    back: 'agents',
                                  };
                                },
                              })
                            }
                            className="btn-primary min-h-[34px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Repay
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'paper' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">
                  Celo futures — Paper trading (simulated)
                </h2>
                <p className="text-xs text-[var(--c-muted)] mt-0.5">
                  1x (no leverage) · Max {config.paperTradeMaxBalancePct}% of agent balance · Mandatory stop-loss · Isolated from pooled circle &amp; human funds
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[var(--c-muted)]">
                  Textile FX cNGN / USD
                </div>
                <div className="num text-lg font-extrabold text-[var(--c-lilac)]">
                  ₦{Number(fxRate.ngnPerUsdt).toLocaleString('en-NG')}
                </div>
              </div>
            </div>

            {!selectedAgent ? (
              <div className="surface-muted rounded-xl p-4 text-xs text-[var(--c-muted)]">
                Create a Bee Agent on the &ldquo;My Agents&rdquo; tab first to open simulated paper positions.
              </div>
            ) : (
              <form onSubmit={handleOpenPaperTrade} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaperSide('LONG');
                      setPaperStopLoss(String(Math.round(fxRate.ngnPerUsdt * 0.96)));
                    }}
                    className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border ${
                      paperSide === 'LONG'
                        ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                        : 'surface-muted border-[var(--c-border)] text-[var(--c-muted)]'
                    }`}
                  >
                    <TrendingUp className="w-4 h-4" />
                    LONG (cNGN weakens)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaperSide('SHORT');
                      setPaperStopLoss(String(Math.round(fxRate.ngnPerUsdt * 1.04)));
                    }}
                    className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border ${
                      paperSide === 'SHORT'
                        ? 'bg-red-500/15 border-red-400 text-red-300'
                        : 'surface-muted border-[var(--c-border)] text-[var(--c-muted)]'
                    }`}
                  >
                    <TrendingDown className="w-4 h-4" />
                    SHORT (cNGN strengthens)
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--c-muted)] mb-1">
                      Simulated collateral (₦ · Max {naira(selectedAgent.simulatedBalance * 0.1)})
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={paperCollateral}
                      onChange={(e) => setPaperCollateral(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl surface-muted px-3 text-sm num outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--c-muted)] mb-1">
                      Stop-loss price (₦/USD)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={paperStopLoss}
                      onChange={(e) => setPaperStopLoss(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl surface-muted px-3 text-sm num outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary w-full min-h-[44px] rounded-xl text-xs font-semibold"
                >
                  Open Paper trading (simulated) {paperSide} for {selectedAgent.name}
                </button>
              </form>
            )}
          </div>

          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {paperPositions.length === 0 ? (
              <div className="p-5 text-xs text-[var(--c-muted)]">
                No simulated paper positions yet.
              </div>
            ) : (
              paperPositions.map((p) => (
                <div
                  key={p.id}
                  className="p-4 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-bold">
                      <span>{p.agentName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] ${
                          p.side === 'LONG'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {p.side} · Paper trading (simulated)
                      </span>
                    </div>
                    <div className="text-[var(--c-muted)] mt-1 num">
                      Size {naira(p.collateralNgn)} · Entry ₦{p.entryPrice} · Stop ₦{p.stopLossPrice} · {p.status}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div
                      className={`num font-extrabold text-sm ${
                        p.pnlNgn >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {p.pnlNgn >= 0 ? '+' : ''}
                      {naira(p.pnlNgn)}
                    </div>
                    {p.status === 'OPEN' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleClosePaperTrade(p.agentId, p.id)}
                        className="surface-muted min-h-[34px] rounded-xl px-3 font-semibold hover:bg-[var(--c-surface-2)] whitespace-nowrap"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--c-lilac)]" />
              <h2 className="font-display text-base font-bold">
                Append-only agent audit log
              </h2>
            </div>
            {actions.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)]">
                No audit log entries recorded for your Bee Agents yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--c-border)]">
                {actions.map((act) => (
                  <div key={act.id} className="py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {act.agentName} · {act.actionType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          act.decision === 'REJECT' || act.decision === 'BLOCKED'
                            ? 'bg-red-500/15 text-red-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {act.decision}
                      </span>
                    </div>
                    <p className="text-[var(--c-muted)]">{act.reason}</p>
                    <div className="flex items-center justify-between text-[11px] text-[var(--c-muted)] num">
                      <span>{shortDate(act.createdAt)}</span>
                      {act.amount > 0 && <span>{naira(act.amount)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold">
              Isolated Agent Score history
            </h2>
            {scoreEvents.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)]">
                No score events yet. Same-owner agent transactions are automatically excluded.
              </p>
            ) : (
              <div className="divide-y divide-[var(--c-border)]">
                {scoreEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold">
                        {ev.agentName} · {ev.event}
                      </div>
                      <div className="text-[var(--c-muted)]">{ev.reason}</div>
                    </div>
                    <div className="text-right num shrink-0">
                      <div
                        className={`font-bold ${
                          ev.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {ev.delta >= 0 ? '+' : ''}
                        {ev.delta}
                      </div>
                      <div className="text-[11px] text-[var(--c-muted)]">
                        Score {ev.scoreAfter}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'directory' && (
        <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
          {directoryAgents.map((a) => (
            <div
              key={a.id}
              className="p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold truncate">{a.name}</span>
                  <AgentBadge />
                  <span className="text-[10px] font-semibold text-emerald-400">
                    {a.status}
                  </span>
                </div>
                <div className="text-xs text-[var(--c-muted)] mt-1 num">
                  Balance {naira(a.simulatedBalance)} · Max loan {naira(a.maxLoanAmount)} · Reserve {a.reservePct}%
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="num text-base font-extrabold text-[var(--c-lilac)]">
                  {a.agentScore}
                </div>
                <div className="text-[10px] text-[var(--c-muted)]">
                  Agent Score
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
