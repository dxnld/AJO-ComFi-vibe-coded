import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Info,
  ListOrdered,
  Lock,
  MessageSquare,
  MoreVertical,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  createRealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';
import { apiCall, naira, shortDate } from '../api';
import {
  AgentAutonomyMode,
  AgentPayoutDestination,
  AgentRotationStrategy,
  CircleMessage,
  CircleProgress,
  CommunityDetail,
  CommunitySummary,
  ContributionItem,
  FormerMemberItem,
  GroupAgentPolicy,
  GroupAgentState,
  MyPosition,
  ReviewData,
  TabName,
  User,
} from '../types';
import { SegmentedRing } from './AjoLogo';
import { SpiderEmptyState } from './SpiderEmptyState';

export const CirclesListView: React.FC<{
  myCircles: CommunitySummary[];
  publicCircles: CommunitySummary[];
  circleQ: string;
  onSearchChange: (q: string) => void;
  onOpenCircle: (id: string) => void;
  onJoinCircle: (id: string) => Promise<void>;
  onOpenCreate: () => void;
}> = ({
  myCircles,
  publicCircles,
  circleQ,
  onSearchChange,
  onOpenCircle,
  onJoinCircle,
  onOpenCreate,
}) => {
  const joinedIds = new Set(myCircles.map((c) => c.id));
  const query = circleQ.trim().toLowerCase();
  const matchingPublic = query
    ? publicCircles.filter(
        (c) =>
          !joinedIds.has(c.id) &&
          c.status === 'FILLING' &&
          c.name.toLowerCase().includes(query),
      )
    : [];

  return (
    <div className="max-w-2xl mx-auto space-y-5 relative pb-16">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">
        Circles
      </h1>

      <div className="relative">
        <Search className="w-4 h-4 text-[var(--c-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={circleQ}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Find groups to join"
          className="w-full min-h-[48px] rounded-full surface-card pl-11 pr-4 text-sm outline-none focus:ring-2 focus:ring-[var(--c-lilac)]"
        />
      </div>

      {query ? (
        <div className="space-y-3">
          <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
            GROUPS YOU CAN JOIN
          </div>
          {matchingPublic.length === 0 ? (
            <div className="surface-card rounded-2xl p-5 text-xs text-[var(--c-muted)]">
              No open public groups match "{circleQ}".
            </div>
          ) : (
            <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
              {matchingPublic.map((c) => (
                <div
                  key={c.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold shrink-0">
                      {c.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{c.name}</div>
                      <div className="text-xs text-[var(--c-muted)]">
                        {naira(c.contributionAmount)} {c.frequency.toLowerCase()}{' '}
                        ·{' '}
                        <span className="num">
                          {c.memberCount ?? 0} of {c.memberLimit}
                        </span>{' '}
                        joined
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinCircle(c.id)}
                    className="min-h-[36px] rounded-full surface-muted px-4 text-xs font-semibold hover:bg-[var(--c-accent)] hover:text-white transition-colors shrink-0 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-[var(--c-muted)] leading-relaxed">
            Only open groups you have not joined show up. Full and private
            groups are hidden.
          </p>
        </div>
      ) : myCircles.length === 0 ? (
        <SpiderEmptyState
          title="No circles yet"
          body="Search for a group to join, or start your own with the green button."
        />
      ) : (
        <div className="space-y-3">
          <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
            YOUR CIRCLES
          </div>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {myCircles.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onOpenCircle(c.id)}
                className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)] first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold text-[var(--c-lilac)] shrink-0">
                    {c.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{c.name}</div>
                    <div className="text-xs text-[var(--c-muted)]">
                      {naira(c.contributionAmount)} · {c.frequency.toLowerCase()}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--c-muted)] shrink-0" />
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--c-muted)] leading-relaxed">
            Only groups you have joined appear here. Use the search bar to find
            others.
          </p>
        </div>
      )}

      {!query &&
        publicCircles.filter((c) => !joinedIds.has(c.id) && c.status === 'FILLING')
          .length > 0 && (
          <div className="space-y-2.5 pt-2">
            <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
              OPEN PUBLIC GROUPS
            </div>
            <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
              {publicCircles
                .filter((c) => !joinedIds.has(c.id) && c.status === 'FILLING')
                .map((c) => (
                  <div
                    key={c.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold shrink-0">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{c.name}</div>
                        <div className="text-xs text-[var(--c-muted)]">
                          {naira(c.contributionAmount)} {c.frequency.toLowerCase()}{' '}
                          ·{' '}
                          <span className="num">
                            {c.memberCount ?? 0} of {c.memberLimit}
                          </span>{' '}
                          joined
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinCircle(c.id)}
                      className="min-h-[36px] rounded-full surface-muted px-4 text-xs font-semibold hover:bg-[var(--c-accent)] hover:text-white transition-colors shrink-0 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Join
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

      <button
        type="button"
        onClick={onOpenCreate}
        className="btn-primary fixed bottom-20 right-5 lg:bottom-8 lg:right-8 z-30 w-14 h-14 rounded-2xl shadow-xl flex items-center justify-center"
        aria-label="Create an Ajo"
        title="Create an Ajo"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="5" r="2.2" fill="currentColor" />
          <circle cx="12" cy="19" r="2.2" fill="currentColor" />
          <circle cx="5" cy="12" r="2.2" fill="currentColor" />
          <circle cx="19" cy="12" r="2.2" fill="currentColor" />
          <path
            d="M12 8.5V15.5M8.5 12H15.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
};

export const CreateCircleView: React.FC<{
  user: User;
  onBack: () => void;
  onCreated: (id: string) => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, onBack, onCreated, onNotify }) => {
  const [name, setName] = useState('');
  const [contributionAmount, setContributionAmount] = useState('5000');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'>(
    'WEEKLY',
  );
  const [memberLimit, setMemberLimit] = useState('5');
  const [payoutOrder, setPayoutOrder] = useState<'RANDOM' | 'ADMIN_ASSIGNED'>(
    'RANDOM',
  );
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PRIVATE');
  const [graceDays, setGraceDays] = useState('3');
  const [aiAutonomyMode, setAiAutonomyMode] = useState<AgentAutonomyMode>('AUTOPILOT');
  const [aiRotationStrategy, setAiRotationStrategy] = useState<AgentRotationStrategy>('SCORE_WEIGHTED');
  const [aiPayoutDestination, setAiPayoutDestination] = useState<AgentPayoutDestination>('RECIPIENT_WALLET');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await apiCall<{ id: string }>(
        `/communities/owner/${user.id}`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            contributionAmount: Number(contributionAmount),
            frequency,
            memberLimit: Number(memberLimit),
            payoutOrder,
            visibility,
            graceDays: Number(graceDays),
            aiPolicy: {
              autonomyMode: aiAutonomyMode,
              rotationStrategy: aiRotationStrategy,
              payoutDestination: aiPayoutDestination,
            },
          }),
        },
      );
      onNotify('Ajo circle created');
      await onCreated(created.id);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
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
        <h1 className="font-display text-lg font-bold">Create an Ajo</h1>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Group name
        </label>
        <input
          type="text"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Market Women Ajo"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Contribution (₦)
        </label>
        <input
          type="number"
          min={500}
          required
          value={contributionAmount}
          onChange={(e) => setContributionAmount(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Each member pays this every cycle.
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Members
        </label>
        <input
          type="number"
          min={2}
          max={1000}
          required
          value={memberLimit}
          onChange={(e) => setMemberLimit(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Between 2 and 30 (up to 1000).
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">Frequency</label>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['WEEKLY', 'Weekly'],
              ['BIWEEKLY', 'Biweekly'],
              ['MONTHLY', 'Monthly'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFrequency(val)}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold border ${
                frequency === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">
          Who can join
        </label>
        <div className="flex gap-2">
          {(
            [
              ['PRIVATE', 'Private'],
              ['PUBLIC', 'Public'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setVisibility(val)}
              className={`min-h-[38px] rounded-full px-5 text-xs font-semibold border ${
                visibility === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">
          Payout order method
        </label>
        <div className="flex gap-2">
          {(
            [
              ['RANDOM', 'Draw randomly'],
              ['ADMIN_ASSIGNED', 'Set by hand'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPayoutOrder(val)}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold border ${
                payoutOrder === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Grace days after the due date
        </label>
        <input
          type="number"
          min={1}
          max={7}
          required
          value={graceDays}
          onChange={(e) => setGraceDays(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">1 to 7 days.</p>
      </div>

      <div className="surface-card rounded-2xl p-4 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold">AI Group Manager</div>
            <p className="text-xs text-[var(--c-muted)] mt-0.5 leading-relaxed">
              An AI agent runs group rotation and pays the pot into the recipient&apos;s account under your DOs and DON&apos;Ts.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--c-muted)]">Autonomy mode</div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['AUTOPILOT', 'Autopilot'],
                ['SUPERVISED', 'Supervised (admin approves)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAiAutonomyMode(val)}
                className={`min-h-[36px] rounded-full px-4 text-xs font-semibold border ${
                  aiAutonomyMode === val
                    ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                    : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--c-muted)]">AI rotation strategy</div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['SCORE_WEIGHTED', 'Score-weighted'],
                ['FAIR_RANDOM', 'Fair random'],
                ['JOIN_ORDER', 'Join order'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAiRotationStrategy(val)}
                className={`min-h-[36px] rounded-full px-4 text-xs font-semibold border ${
                  aiRotationStrategy === val
                    ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                    : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--c-muted)]">Recipient payout destination</div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['RECIPIENT_WALLET', 'AJO Wallet'],
                ['RECIPIENT_BANK', 'Recipient Bank'],
                ['CELO_CNGN', 'Celo cNGN'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAiPayoutDestination(val)}
                className={`min-h-[36px] rounded-full px-4 text-xs font-semibold border ${
                  aiPayoutDestination === val
                    ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                    : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-[var(--c-muted)]">
          Full DOs and DON&apos;Ts rules can be edited anytime inside the circle&apos;s AI Manager screen.
        </p>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-4 h-4" />
        {busy ? 'Creating...' : 'Create Ajo'}
      </button>
    </form>
  );
};

export const CircleDetailView: React.FC<{
  communityId: string;
  user: User;
  onBack: () => void;
  onRefreshGlobal: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  communityId,
  user,
  onBack,
  onRefreshGlobal,
  onReviewThenPin,
  onNotify,
}) => {
  const [circle, setCircle] = useState<CommunityDetail | null>(null);
  const [progress, setProgress] = useState<CircleProgress | null>(null);
  const [myPos, setMyPos] = useState<MyPosition | null>(null);
  const [contributions, setContributions] = useState<ContributionItem[]>([]);
  const [messages, setMessages] = useState<CircleMessage[]>([]);
  const [former, setFormer] = useState<FormerMemberItem[]>([]);
  const [aiState, setAiState] = useState<GroupAgentState | null>(null);
  const [aiPolicyDraft, setAiPolicyDraft] = useState<GroupAgentPolicy | null>(null);
  const [maxCapInput, setMaxCapInput] = useState('');
  const [newDoRule, setNewDoRule] = useState('');
  const [newDontRule, setNewDontRule] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [msgText, setMsgText] = useState('');
  const [subView, setSubView] = useState<
    'detail' | 'chat' | 'schedule' | 'members' | 'info' | 'admin' | 'former' | 'ai-manager'
  >('detail');
  const [menuOpen, setMenuOpen] = useState(false);
  const [absentIds, setAbsentIds] = useState<string[]>([]);
  const [manualOrder, setManualOrder] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const syncAiDraft = (state: GroupAgentState | null) => {
    setAiState(state);
    if (state?.policy) {
      setAiPolicyDraft(state.policy);
      setMaxCapInput(
        state.policy.maxSinglePayoutNgn !== null &&
          state.policy.maxSinglePayoutNgn !== undefined
          ? String(state.policy.maxSinglePayoutNgn)
          : '',
      );
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const detail = await apiCall<CommunityDetail>(
        `/communities/${communityId}`,
      );
      setCircle(detail);
      setManualOrder(detail.members.map((m) => m.userId));
      const [contribs, msgs] = await Promise.all([
        apiCall<ContributionItem[]>(
          `/communities/${communityId}/contributions`,
        ),
        apiCall<CircleMessage[]>(`/communities/${communityId}/messages`),
      ]);
      setContributions(contribs);
      setMessages(msgs);

      if (detail.isMember || detail.isOwner) {
        const [prog, form, manager] = await Promise.all([
          apiCall<CircleProgress>(`/communities/${communityId}/progress`).catch(
            () => null,
          ),
          apiCall<FormerMemberItem[]>(
            `/communities/${communityId}/former-members`,
          ).catch(() => []),
          apiCall<GroupAgentState>(`/communities/${communityId}/ai-manager`).catch(
            () => null,
          ),
        ]);
        setProgress(prog);
        setFormer(form);
        syncAiDraft(manager);
      }
      if (detail.isMember) {
        const pos = await apiCall<MyPosition>(
          `/communities/${communityId}/my-position`,
        ).catch(() => null);
        setMyPos(pos);
      }
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSubView('detail');
    setMenuOpen(false);
    void loadAll();
  }, [communityId]);

  useEffect(() => {
    if (subView !== 'chat' || (!circle?.isMember && !circle?.isOwner)) return;

    let cancelled = false;
    let client: ReturnType<typeof createRealtimeClient> | null = null;
    let sub: { unsubscribe: () => void; renew: (q: SealedLiveQuery<any>) => Promise<void> } | null = null;
    let renewTimer: number | undefined;

    type LiveMsgRow = {
      id: string;
      communityId: string;
      userId: string;
      content: string;
      createdAt: string | Date;
      username: string;
      displayName: string;
    };

    const scheduleRenew = (expiresAt: number) => {
      const delay = Math.max(10_000, expiresAt - Date.now() - 15_000);
      window.clearTimeout(renewTimer);
      renewTimer = window.setTimeout(async () => {
        if (cancelled || !sub) return;
        try {
          const fresh = await apiCall<{
            realtimeUrl: string | null;
            sealedQuery: SealedLiveQuery<LiveMsgRow>;
          }>(`/realtime/circles/${communityId}/seal`, { method: 'POST' });
          if (!cancelled && fresh.sealedQuery) {
            await sub.renew(fresh.sealedQuery);
            scheduleRenew(fresh.sealedQuery.expiresAt);
          }
        } catch {
          // Graceful fallback to manual/HTTP refresh
        }
      }, delay);
    };

    (async () => {
      try {
        const res = await apiCall<{
          realtimeUrl: string | null;
          sealedQuery: SealedLiveQuery<LiveMsgRow>;
        }>(`/realtime/circles/${communityId}/seal`, { method: 'POST' });
        if (cancelled || !res.realtimeUrl || !res.sealedQuery) return;

        client = createRealtimeClient({ url: res.realtimeUrl });
        const subscription = client.subscribe<LiveMsgRow>(res.sealedQuery);
        sub = subscription;

        subscription.onChange((snapshot) => {
          if (cancelled || !snapshot.data) return;
          setMessages(
            snapshot.data.map((r) => ({
              id: r.id,
              communityId: r.communityId,
              userId: r.userId,
              content: r.content,
              createdAt:
                r.createdAt instanceof Date
                  ? r.createdAt.toISOString()
                  : String(r.createdAt),
              user: {
                username: r.username,
                displayName: r.displayName,
              },
            })),
          );
        });

        scheduleRenew(res.sealedQuery.expiresAt);
      } catch {
        // Fallback silently to standard HTTP fetch
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(renewTimer);
      sub?.unsubscribe();
      client?.close();
    };
  }, [subView, communityId, circle?.isMember, circle?.isOwner]);

  const handleJoin = async () => {
    try {
      await apiCall(`/communities/${communityId}/join/${user.id}`, {
        method: 'POST',
      });
      onNotify('Joined circle');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleRandomDraw = async () => {
    try {
      await apiCall(`/communities/${communityId}/draw`, {
        method: 'POST',
        body: JSON.stringify({ absentUserIds: absentIds }),
      });
      onNotify('Random draw completed');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleAssignOrder = async () => {
    try {
      await apiCall(`/communities/${communityId}/positions`, {
        method: 'POST',
        body: JSON.stringify({ order: manualOrder }),
      });
      onNotify('Payout order saved');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const moveMember = (idx: number, dir: -1 | 1) => {
    const next = [...manualOrder];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setManualOrder(next);
  };

  const handleSaveAiPolicy = async () => {
    if (!aiPolicyDraft) return;
    setAiSaving(true);
    try {
      const parsedCap =
        maxCapInput.trim() === '' ? null : Number(maxCapInput.trim());
      if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 500)) {
        onNotify('Max payout cap must be blank or at least ₦500', true);
        setAiSaving(false);
        return;
      }
      const nextState = await apiCall<GroupAgentState>(
        `/communities/${communityId}/ai-manager/policy`,
        {
          method: 'PUT',
          body: JSON.stringify({
            ...aiPolicyDraft,
            maxSinglePayoutNgn: parsedCap,
          }),
        },
      );
      syncAiDraft(nextState);
      onNotify('AI Manager DOs and DON\'Ts saved');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setAiSaving(false);
    }
  };

  const handleRunAiCheck = async () => {
    setAiRunning(true);
    try {
      const nextState = await apiCall<GroupAgentState>(
        `/communities/${communityId}/ai-manager/run`,
        { method: 'POST' },
      );
      syncAiDraft(nextState);
      onNotify('AI Manager check completed');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setAiRunning(false);
    }
  };

  const handleDecideAiAction = async (
    actionId: string,
    decision: 'APPROVE' | 'REJECT',
  ) => {
    setDecidingId(actionId);
    try {
      const nextState = await apiCall<GroupAgentState>(
        `/communities/${communityId}/ai-manager/actions/${actionId}/decide`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        },
      );
      syncAiDraft(nextState);
      onNotify(
        decision === 'APPROVE'
          ? 'Approved and executed by AI Manager'
          : 'Action rejected by admin',
      );
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setDecidingId(null);
    }
  };

  const addCustomRule = (kind: 'customDos' | 'customDonts') => {
    if (!aiPolicyDraft) return;
    const raw = kind === 'customDos' ? newDoRule.trim() : newDontRule.trim();
    if (!raw) return;
    const list = aiPolicyDraft[kind] || [];
    if (!list.includes(raw) && list.length < 12) {
      setAiPolicyDraft({ ...aiPolicyDraft, [kind]: [...list, raw] });
    }
    if (kind === 'customDos') setNewDoRule('');
    else setNewDontRule('');
  };

  const removeCustomRule = (kind: 'customDos' | 'customDonts', idx: number) => {
    if (!aiPolicyDraft) return;
    const list = aiPolicyDraft[kind] || [];
    setAiPolicyDraft({
      ...aiPolicyDraft,
      [kind]: list.filter((_, i) => i !== idx),
    });
  };

  const handleContribute = () => {
    if (!circle) return;
    const amount = Number(circle.contributionAmount);
    onReviewThenPin({
      screenTitle: 'Review payment',
      summaryVerb: 'Paying into circle',
      summaryTarget: circle.name,
      title: `Contribute ${naira(amount)} to ${circle.name}`,
      subtitle: `Cycle ${progress?.cycle || circle.currentCycle} of ${progress?.totalCycles || circle.memberLimit}`,
      amount,
      rows: [
        { label: 'Circle', value: circle.name },
        { label: 'Cycle', value: `${progress?.cycle || circle.currentCycle}` },
        { label: 'Fee', value: '₦0' },
      ],
      back: 'circle' as TabName,
      pinLabel: `to ${circle.name}`,
      exec: async (pin) => {
        const res = await apiCall(
          `/communities/${communityId}/contribute/${user.id}`,
          {
            method: 'POST',
            body: JSON.stringify({ pin }),
          },
        );
        await Promise.all([loadAll(), onRefreshGlobal()]);
        return {
          title: res.heldByAi
            ? 'Contribution paid · AI held payout'
            : res.cycleComplete
              ? 'Contribution & AI payout complete'
              : 'Contribution paid',
          amount,
          reference: res.contribution?.id || 'CONTRIB',
          status: 'COMPLETED',
          fee: '₦0',
          details: [
            { label: 'Circle', value: circle.name },
            { label: 'Cycle', value: String(res.contribution?.cycle || '') },
            ...(res.payout?.destination
              ? [{ label: 'Payout destination', value: res.payout.destination }]
              : []),
            ...(res.heldByAi && res.holdReason
              ? [{ label: 'AI hold reason', value: res.holdReason }]
              : []),
          ],
          back: 'circle',
        };
      },
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    try {
      await apiCall(`/communities/${communityId}/messages/${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ content: msgText.trim() }),
      });
      setMsgText('');
      const msgs = await apiCall<CircleMessage[]>(
        `/communities/${communityId}/messages`,
      );
      setMessages(msgs);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  if (loading || !circle) {
    return (
      <div className="max-w-lg mx-auto surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)]">
        Loading circle...
      </div>
    );
  }

  const cycleTotal = progress?.totalCycles || circle.memberLimit;
  const currentCycle = progress?.cycle || circle.currentCycle;
  const collected = progress?.collected ?? 0;
  const target =
    progress?.target ?? Number(circle.contributionAmount) * circle.memberLimit;
  const paidIdsThisCycle = new Set(
    contributions
      .filter((c) => c.cycle === currentCycle && c.userId)
      .map((c) => c.userId!),
  );
  const ownerMember = circle.members.find((m) => m.userId === circle.ownerId);
  const latestMsg = messages[messages.length - 1];
  const stepDays =
    circle.frequency === 'MONTHLY'
      ? 30
      : circle.frequency === 'BIWEEKLY'
        ? 14
        : 7;

  const copyInvite = async () => {
    try {
      await navigator.clipboard?.writeText(
        `Join "${circle.name}" on AJO ComFi (${naira(circle.contributionAmount)} ${circle.frequency.toLowerCase()})`,
      );
      onNotify('Invite details copied');
    } catch {
      onNotify(`Share circle name "${circle.name}" to invite members`);
    }
  };

  const goInnerBack = () => {
    if (subView === 'former') setSubView('admin');
    else if (subView !== 'detail') setSubView('detail');
    else onBack();
  };

  return (
    <div className="max-w-lg mx-auto space-y-5 relative">
      {subView === 'detail' && (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBack}
                className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="font-display text-lg font-bold truncate">
                {circle.name}
              </h1>
            </div>
            <span className="px-3 py-1 rounded-full surface-card text-[11px] font-bold text-emerald-400 shrink-0">
              {circle.status}
            </span>
          </div>

          <div className="surface-card rounded-2xl p-6 flex flex-col items-center space-y-5">
            <SegmentedRing
              total={progress?.memberCount || circle.memberLimit}
              paidCount={progress?.contributedCount || 0}
              minePaid={Boolean(progress?.iContributed)}
              size={188}
              strokeWidth={14}
              centerLabel={
                <div className="px-4">
                  <div className="num text-2xl font-extrabold tracking-tight">
                    {naira(collected)}
                  </div>
                  <div className="text-xs text-[var(--c-muted)] mt-0.5">
                    of {naira(target)}
                  </div>
                  <div className="text-[11px] text-[var(--c-muted)] mt-0.5">
                    Cycle {currentCycle} of {cycleTotal}
                  </div>
                </div>
              }
            />

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[var(--c-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-text)]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-lilac)]" />
                You
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-border)]" />
                Not paid yet
              </span>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="num text-lg font-extrabold">
                {naira(circle.contributionAmount)}
              </span>
              <span className="text-xs text-[var(--c-muted)]">
                {circle.status === 'FILLING'
                  ? `${circle.members.length}/${circle.memberLimit} joined`
                  : progress?.finished
                    ? 'All cycles complete'
                    : !progress?.drawn
                      ? 'Waiting for draw'
                      : progress?.iContributed
                        ? 'Paid this cycle'
                        : `Grace: ${circle.graceDays} days`}
              </span>
            </div>

            {!circle.isMember && circle.status === 'FILLING' ? (
              <button
                type="button"
                onClick={handleJoin}
                className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Join circle
              </button>
            ) : circle.isMember &&
              circle.status === 'ACTIVE' &&
              progress?.drawn &&
              !progress.finished &&
              !progress.iContributed ? (
              <button
                type="button"
                onClick={handleContribute}
                className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Pay {naira(circle.contributionAmount)}
              </button>
            ) : (
              <div className="rounded-xl surface-muted px-4 py-2.5 text-xs text-[var(--c-muted)]">
                {progress?.iContributed
                  ? 'You have paid for this cycle.'
                  : circle.status === 'FILLING'
                    ? 'Payments begin once all members join and positions are drawn.'
                    : 'Waiting for payout order draw.'}
              </div>
            )}

            <p className="text-xs text-[var(--c-muted)]">
              Paying after the {circle.graceDays}-day grace period lowers your
              Ajo Score.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSubView('chat')}
            className="w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold">Group chat</div>
                <div className="text-xs text-[var(--c-muted)] truncate">
                  {latestMsg
                    ? `${latestMsg.user?.displayName || 'Member'}: ${latestMsg.content}`
                    : 'Coordinate draw dates and round reminders'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {messages.length > 0 && (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[var(--c-lilac)] text-[#0a120d] text-[11px] font-bold flex items-center justify-center num">
                  {messages.length}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
            </div>
          </button>

          {(circle.isMember || circle.isOwner) && (
            <button
              type="button"
              onClick={() => setSubView('ai-manager')}
              className="w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">AI Group Manager</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        (aiState?.policy.enabled ?? circle.aiManager?.enabled ?? true)
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {(aiState?.policy.enabled ?? circle.aiManager?.enabled ?? true)
                        ? (aiState?.policy.autonomyMode ?? circle.aiManager?.autonomyMode ?? 'AUTOPILOT') === 'AUTOPILOT'
                          ? 'Autopilot'
                          : 'Supervised'
                        : 'Paused'}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--c-muted)] truncate mt-0.5">
                    {(() => {
                      const strat =
                        aiState?.policy.rotationStrategy ??
                        circle.aiManager?.rotationStrategy ??
                        'SCORE_WEIGHTED';
                      const dest =
                        aiState?.policy.payoutDestination ??
                        circle.aiManager?.payoutDestination ??
                        'RECIPIENT_WALLET';
                      const stratLabel =
                        strat === 'SCORE_WEIGHTED'
                          ? 'Score-weighted rotation'
                          : strat === 'FAIR_RANDOM'
                            ? 'Fair random rotation'
                            : 'Join-order rotation';
                      const destLabel =
                        dest === 'RECIPIENT_BANK'
                          ? 'Recipient Bank'
                          : dest === 'CELO_CNGN'
                            ? 'Celo cNGN'
                            : 'AJO Wallet';
                      return `${stratLabel} · ${destLabel}`;
                    })()}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(aiState?.pendingCount ?? circle.aiManager?.pendingCount ?? 0) > 0 && (
                  <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-amber-400 text-[#0a120d] text-[11px] font-bold flex items-center justify-center num">
                    {aiState?.pendingCount ?? circle.aiManager?.pendingCount}
                  </span>
                )}
                <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
              </div>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSubView('schedule')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Calendar className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">Schedule</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('members')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Users className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">
                Members ({circle.members.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('info')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Info className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">Group info</span>
            </button>
            {circle.isOwner && (
              <button
                type="button"
                onClick={() => setSubView('admin')}
                className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
                <span className="text-xs font-semibold">Admin tools</span>
              </button>
            )}
          </div>
        </>
      )}

      {subView === 'chat' && (
        <div className="space-y-4 relative">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={goInnerBack}
                className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base font-bold truncate">
                  {circle.name}
                </h1>
                <p className="text-xs text-[var(--c-muted)] truncate">
                  {circle.members.length} members · {naira(circle.contributionAmount)}{' '}
                  {circle.frequency.toLowerCase()}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
              aria-label="Circle menu"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          {menuOpen && (
            <div className="absolute right-0 top-12 z-30 w-64 surface-card rounded-2xl shadow-2xl p-2 divide-y divide-[var(--c-border)]">
              <div className="space-y-1 pb-1">
                {(
                  [
                    [
                      'schedule',
                      'Schedule',
                      'Your collection date and cycle calendar',
                      Calendar,
                    ],
                    ['members', 'Members', 'Usernames and Ajo Scores', Users],
                    ['info', 'Group info', 'Amount, rules and dates', Info],
                  ] as const
                ).map(([view, title, sub, Icon]) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSubView(view);
                    }}
                    className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[var(--c-surface-2)]"
                  >
                    <div className="w-8 h-8 rounded-lg surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[11px] text-[var(--c-muted)]">{sub}</div>
                    </div>
                  </button>
                ))}
              </div>
              {circle.isOwner && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSubView('admin');
                    }}
                    className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[var(--c-surface-2)]"
                  >
                    <div className="w-8 h-8 rounded-lg surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">Admin tools</div>
                      <div className="text-[11px] text-[var(--c-muted)]">
                        Only the admin sees this
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {progress && (
            <div className="surface-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex-1 space-y-1.5 min-w-0">
                <div className="text-xs font-bold num">
                  Cycle {progress.cycle} of {progress.totalCycles} ·{' '}
                  {progress.contributedCount} of {progress.memberCount} paid
                </div>
                <div className="h-1.5 w-full rounded-full surface-muted overflow-hidden">
                  <div
                    className="h-full bg-[var(--c-accent)] rounded-full"
                    style={{
                      width: `${
                        progress.memberCount > 0
                          ? Math.round(
                              (progress.contributedCount / progress.memberCount) *
                                100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
              {circle.isMember &&
                progress.drawn &&
                !progress.finished &&
                !progress.iContributed && (
                  <button
                    type="button"
                    onClick={handleContribute}
                    className="btn-primary min-h-[36px] rounded-xl px-3.5 text-xs font-semibold shrink-0"
                  >
                    Pay now
                  </button>
                )}
            </div>
          )}

          {circle.drawnAt && (
            <div className="surface-muted rounded-xl px-4 py-2.5 text-center text-[11px] text-[var(--c-muted)]">
              Draw complete. Open the menu (⋮) and tap Schedule to see your turn.
            </div>
          )}

          <div className="space-y-3 min-h-[260px] max-h-[55vh] overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center text-xs text-[var(--c-muted)]">
                No messages yet. Say hello to your circle members.
              </div>
            ) : (
              messages.map((m) => {
                const mine = m.userId === user.id;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      mine ? 'items-end' : 'items-start'
                    }`}
                  >
                    {!mine && (
                      <span className="text-[11px] text-[var(--c-muted)] mb-1 px-1">
                        {m.user?.displayName || 'Member'}
                      </span>
                    )}
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${
                        mine
                          ? 'bg-[var(--c-lilac)] text-[#0a120d] font-medium'
                          : 'surface-card'
                      }`}
                    >
                      {m.content}
                    </div>
                    <span className="text-[10px] text-[var(--c-muted)] mt-1 px-1">
                      {shortDate(m.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {(circle.isMember || circle.isOwner) && (
            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Write a message"
                className="flex-1 min-h-[46px] rounded-full surface-card px-4 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
              />
              <button
                type="submit"
                className="btn-primary w-11 h-11 rounded-full flex items-center justify-center shrink-0"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      )}

      {subView === 'schedule' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Schedule</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <div className="wallet-hero rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-100/80">
                Your collection date
              </span>
              {myPos?.drawn && typeof myPos.daysLeft === 'number' && (
                <span className="px-2.5 py-1 rounded-full bg-black/25 text-xs font-semibold text-[var(--c-lilac)] num">
                  In {myPos.daysLeft} days
                </span>
              )}
            </div>

            <div className="font-display text-2xl font-extrabold leading-tight">
              {myPos?.drawn && myPos.collectionDate
                ? new Date(myPos.collectionDate).toLocaleDateString('en-NG', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Waiting for payout draw'}
            </div>

            <div className="pt-3 border-t border-white/15 flex items-end justify-between">
              <div>
                <div className="text-xs text-emerald-100/80">You will receive</div>
                <div className="num text-2xl font-extrabold mt-0.5">
                  {naira(Number(circle.contributionAmount) * cycleTotal)}
                </div>
              </div>
              {myPos?.drawn && (
                <span className="text-xs text-emerald-100/80 num">
                  Cycle {myPos.position} of {cycleTotal}
                </span>
              )}
            </div>
          </div>

          <section className="space-y-2.5">
            <h2 className="font-display text-base font-bold">Cycle calendar</h2>
            <div className="surface-card rounded-2xl p-4 space-y-4">
              {Array.from({ length: cycleTotal }).map((_, idx) => {
                const cycleNum = idx + 1;
                const done = cycleNum < currentCycle || Boolean(progress?.finished);
                const active = cycleNum === currentCycle && !progress?.finished;
                const isMine = myPos?.drawn && myPos.position === cycleNum;
                let dtLabel = `Cycle ${cycleNum}`;
                if (circle.startedAt) {
                  const d = new Date(circle.startedAt);
                  d.setDate(d.getDate() + cycleNum * stepDays);
                  dtLabel = `Cycle ${cycleNum} · ${d.toLocaleDateString('en-NG', {
                    day: 'numeric',
                    month: 'short',
                  })}`;
                }
                return (
                  <div
                    key={cycleNum}
                    className="flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          done
                            ? 'bg-white text-emerald-950'
                            : isMine
                              ? 'bg-[var(--c-lilac)] text-[#0a120d]'
                              : active
                                ? 'border-2 border-white'
                                : 'border border-[var(--c-border)]'
                        }`}
                      >
                        {done ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : isMine ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : null}
                      </div>
                      <div>
                        <div className="text-sm font-bold">{dtLabel}</div>
                        <div className="text-xs text-[var(--c-muted)]">
                          {isMine
                            ? 'Your turn'
                            : done
                              ? 'Another member collected'
                              : active
                                ? 'Collecting now'
                                : 'Another member'}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`text-xs font-semibold num ${
                        isMine
                          ? 'text-[var(--c-lilac)]'
                          : active
                            ? 'text-[var(--c-text)]'
                            : 'text-[var(--c-muted)]'
                      }`}
                    >
                      {isMine
                        ? `${naira(target)} to you`
                        : done
                          ? 'Paid out'
                          : active
                            ? `${naira(collected)} of ${naira(target)}`
                            : 'Upcoming'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Your payout is released when every member has paid that cycle. Only
            you and the admin can see your position.
          </div>
        </div>
      )}

      {subView === 'members' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Members</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <p className="text-xs text-[var(--c-muted)] num">
            {circle.members.length} of {circle.memberLimit} members joined
          </p>

          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {circle.members.map((m) => (
              <div
                key={m.userId}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-xs font-bold shrink-0">
                    {(m.displayName || m.username || 'M').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold truncate">
                        {m.displayName || m.username || 'Member'}
                      </span>
                      {m.userId === circle.ownerId && (
                        <span className="px-2 py-0.5 rounded-full border border-[var(--c-lilac)]/50 text-[var(--c-lilac)] text-[10px] font-semibold">
                          Admin
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--c-muted)]">
                      @{m.username}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="num text-base font-extrabold">
                    {m.ajoScore}
                  </div>
                  <div className="text-[10px] text-[var(--c-muted)]">
                    Ajo Score
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Members can see each other's usernames and Ajo Scores. Collection
            dates and payment status stay private.
          </div>
        </div>
      )}

      {subView === 'info' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Group info</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <div className="wallet-hero rounded-2xl p-5 space-y-1">
            <p className="text-xs text-emerald-100/80">Pot each cycle</p>
            <div className="num text-3xl font-extrabold">
              {naira(Number(circle.contributionAmount) * circle.memberLimit)}
            </div>
            <p className="text-xs text-emerald-100/85">
              {circle.memberLimit} members × {naira(circle.contributionAmount)}{' '}
              {circle.frequency.toLowerCase()}
            </p>
          </div>

          <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
            {[
              ['Status', circle.status],
              ['Cycle', `${currentCycle} of ${cycleTotal}`],
              ['Started', shortDate(circle.startedAt)],
              ['Grace period', `${circle.graceDays} days`],
              ['Who can join', circle.visibility],
              ['Admin', `@${ownerMember?.username || 'admin'}`],
            ].map(([k, v]) => (
              <div key={k} className="py-3.5 flex items-center justify-between">
                <span className="text-[var(--c-muted)]">{k}</span>
                <span className="font-semibold num">{v}</span>
              </div>
            ))}
          </div>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Paying after the grace period lowers your Ajo Score. Your payout is
            released when every member has paid that cycle.
          </div>
        </div>
      )}

      {subView === 'admin' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Admin tools</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSubView('ai-manager')}
            className="w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold">AI Manager & DO / DON&apos;T Rules</div>
                <div className="text-xs text-[var(--c-muted)] truncate">
                  {aiState?.policy.enabled === false
                    ? 'Paused · Configure rules or resume'
                    : `${aiState?.policy.autonomyMode === 'SUPERVISED' ? 'Supervised' : 'Autopilot'} · Manage rotation, payout rails & guardrails`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(aiState?.pendingCount ?? 0) > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#0a120d] text-[10px] font-bold num">
                  {aiState?.pendingCount} pending
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
            </div>
          </button>

          {circle.status === 'FILLING' ? (
            <>
              <div className="surface-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">
                    Payout order
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)]">
                    Waiting
                  </span>
                </div>
                <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                  {circle.members.length} of {circle.memberLimit} members have
                  joined. You can set the payout order once the group is full.
                </p>
                <div className="h-2 rounded-full surface-muted overflow-hidden">
                  <div
                    className="h-full bg-[var(--c-text)] rounded-full"
                    style={{
                      width: `${Math.round(
                        (circle.members.length / circle.memberLimit) * 100,
                      )}%`,
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 opacity-50 pointer-events-none">
                  <div className="surface-muted rounded-xl py-2.5 text-center text-xs font-semibold">
                    Draw randomly
                  </div>
                  <div className="surface-muted rounded-xl py-2.5 text-center text-xs font-semibold">
                    Set by hand
                  </div>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">
                  Invite members
                </h2>
                <p className="text-xs text-[var(--c-muted)]">
                  Share your circle name. {circle.memberLimit - circle.members.length}{' '}
                  more people can join.
                </p>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="w-full min-h-[44px] rounded-xl surface-muted text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
                >
                  <Share2 className="w-4 h-4" />
                  Share invite code
                </button>
              </div>
            </>
          ) : (
            <>
              {progress && (
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold">
                      This cycle
                    </h2>
                    <span className="text-xs text-[var(--c-muted)] num">
                      Cycle {progress.cycle} of {progress.totalCycles}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--c-muted)]">Paid so far</span>
                    <span className="font-bold num">
                      {progress.contributedCount} of {progress.memberCount}{' '}
                      members
                    </span>
                  </div>
                  <div className="h-2 rounded-full surface-muted overflow-hidden">
                    <div
                      className="h-full bg-[var(--c-text)] rounded-full"
                      style={{
                        width: `${
                          progress.memberCount > 0
                            ? Math.round(
                                (progress.contributedCount /
                                  progress.memberCount) *
                                  100,
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNotify(
                        `Reminder noted for ${
                          progress.memberCount - progress.contributedCount
                        } unpaid member(s)`,
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl surface-muted text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
                  >
                    <Bell className="w-4 h-4" />
                    Remind {progress.memberCount - progress.contributedCount}{' '}
                    unpaid members
                  </button>
                </div>
              )}

              {!circle.drawnAt && (
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold">
                      Payout order
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-lilac)]">
                      Group full
                    </span>
                  </div>
                  <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                    All {circle.memberLimit} members have joined, so you can set
                    who collects in each cycle. Members only see their own date.
                  </p>

                  {circle.payoutOrder === 'RANDOM' ? (
                    <>
                      <div className="space-y-2">
                        {circle.members.map((m) => (
                          <label
                            key={m.userId}
                            className="flex items-center justify-between p-3 rounded-xl surface-muted text-xs cursor-pointer"
                          >
                            <span>
                              {m.displayName} (@{m.username})
                            </span>
                            <input
                              type="checkbox"
                              checked={absentIds.includes(m.userId)}
                              onChange={(e) =>
                                setAbsentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.userId]
                                    : prev.filter((id) => id !== m.userId),
                                )
                              }
                            />
                          </label>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleRandomDraw}
                        className="btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <Shuffle className="w-4 h-4" />
                        Draw randomly
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {manualOrder.map((uid, idx) => {
                          const m = circle.members.find((x) => x.userId === uid);
                          return (
                            <div
                              key={uid}
                              className="flex items-center justify-between p-3 rounded-xl surface-muted text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-full surface-card flex items-center justify-center font-bold num">
                                  {idx + 1}
                                </span>
                                <span className="font-semibold">
                                  {m?.displayName}
                                </span>
                              </div>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, -1)}
                                  className="w-7 h-7 rounded-full surface-card flex items-center justify-center"
                                  aria-label="Move up"
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, 1)}
                                  className="w-7 h-7 rounded-full surface-card flex items-center justify-center"
                                  aria-label="Move down"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleAssignOrder}
                          className="btn-primary flex-1 min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          Save order
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setManualOrder(circle.members.map((m) => m.userId))
                          }
                          className="surface-muted rounded-xl px-4 min-h-[44px] text-xs font-semibold flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">Members</h2>
                  <span className="text-xs text-[var(--c-muted)] num">
                    {circle.members.length} of {circle.memberLimit} joined
                  </span>
                </div>
                <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                  {circle.members.map((m) => {
                    const paid = paidIdsThisCycle.has(m.userId);
                    return (
                      <div
                        key={m.userId}
                        className="p-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center font-bold text-xs shrink-0">
                            {(m.displayName || m.username || 'M').charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold truncate">
                            {m.userId === user.id
                              ? 'You (admin)'
                              : m.displayName || m.username || 'Member'}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            paid
                              ? 'text-emerald-400'
                              : m.userId === user.id
                                ? 'text-[var(--c-lilac)]'
                                : 'text-[var(--c-muted)]'
                          }`}
                        >
                          {paid ? '✓ Paid' : 'Not paid yet'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <button
                type="button"
                onClick={() => setSubView('former')}
                className="w-full surface-card rounded-2xl p-4 flex items-center justify-between text-sm font-semibold hover:bg-[var(--c-surface-2)]"
              >
                <span className="inline-flex items-center gap-2">
                  <ListOrdered className="w-4 h-4 text-[var(--c-lilac)]" />
                  Former members
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
              </button>
            </>
          )}
        </div>
      )}

      {subView === 'former' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Former members</h1>
              <p className="text-xs text-[var(--c-muted)]">Users archive</p>
            </div>
          </div>

          <p className="text-xs text-[var(--c-muted)]">
            {former.length} people from your finished Ajos
          </p>

          {former.length === 0 ? (
            <div className="surface-card rounded-2xl p-5 text-xs text-[var(--c-muted)]">
              No archived members yet.
            </div>
          ) : (
            <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
              {former.map((f) => (
                <div
                  key={f.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-bold text-xs">
                      {f.username.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-bold">@{f.username}</div>
                      <div className="text-xs text-[var(--c-muted)]">
                        {shortDate(f.removedAt)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-base font-extrabold">
                      {f.finalScore}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)]">
                      Ajo Score
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            An Ajo is archived 7 days after its last payout, and you get a
            warning 2 days before. We keep each member&apos;s username and the Ajo
            Score they finished with, so you can invite trusted people again.
          </div>
        </div>
      )}

      {subView === 'ai-manager' && aiPolicyDraft && (
        <div className="space-y-5 pb-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={goInnerBack}
                className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-bold truncate">
                  AI Group Manager
                </h1>
                <p className="text-xs text-[var(--c-muted)] truncate">
                  {circle.name}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full surface-card text-[11px] font-semibold text-[var(--c-lilac)] shrink-0">
              {aiState?.isAdmin ? 'Admin governs' : 'Member view'}
            </span>
          </div>

          <div className="wallet-hero rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bot className="w-5 h-5 text-[var(--c-lilac)]" />
                <span className="font-display text-base font-bold">
                  {aiPolicyDraft.agentName || 'AJO Group Manager'}
                </span>
              </div>
              {aiState?.isAdmin ? (
                <button
                  type="button"
                  onClick={() =>
                    setAiPolicyDraft({
                      ...aiPolicyDraft,
                      enabled: !aiPolicyDraft.enabled,
                    })
                  }
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    aiPolicyDraft.enabled
                      ? 'bg-[var(--c-lilac)] text-[#0a120d]'
                      : 'bg-black/30 text-amber-200'
                  }`}
                >
                  {aiPolicyDraft.enabled ? 'Active' : 'Paused'}
                </button>
              ) : (
                <span className="px-3 py-1 rounded-full bg-black/25 text-xs font-bold">
                  {aiPolicyDraft.enabled ? 'Active' : 'Paused'}
                </span>
              )}
            </div>

            <p className="text-xs text-emerald-100/85 leading-relaxed">
              {aiPolicyDraft.autonomyMode === 'AUTOPILOT'
                ? 'Autopilot mode: AI arranges rotation when the group fills and sends payouts directly into the recipient account unless a DON\'T guardrail blocks it.'
                : 'Supervised mode: AI prepares rotation and collects payouts, holding each execution for group admin approval.'}
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div className="rounded-xl bg-black/20 p-2.5">
                <div className="text-emerald-100/70 text-[11px]">Rotation</div>
                <div className="font-bold mt-0.5">
                  {aiPolicyDraft.rotationStrategy === 'SCORE_WEIGHTED'
                    ? 'Score-weighted'
                    : aiPolicyDraft.rotationStrategy === 'FAIR_RANDOM'
                      ? 'Fair random'
                      : 'Join order'}
                </div>
              </div>
              <div className="rounded-xl bg-black/20 p-2.5">
                <div className="text-emerald-100/70 text-[11px]">Payout account</div>
                <div className="font-bold mt-0.5">
                  {aiPolicyDraft.payoutDestination === 'RECIPIENT_BANK'
                    ? 'Recipient Bank'
                    : aiPolicyDraft.payoutDestination === 'CELO_CNGN'
                      ? 'Celo cNGN'
                      : 'AJO Wallet'}
                </div>
              </div>
            </div>
          </div>

          {!aiState?.isAdmin && (
            <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
              Only the group admin can change these DOs and DON&apos;Ts. All members can inspect active rules and the AI decision log below.
            </div>
          )}

          {aiState &&
            aiState.actions.some((a) => a.status === 'PENDING_APPROVAL') && (
              <section className="space-y-2.5">
                <h2 className="font-display text-sm font-bold text-amber-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4" />
                  Waiting for admin approval
                </h2>
                <div className="space-y-2.5">
                  {aiState.actions
                    .filter((a) => a.status === 'PENDING_APPROVAL')
                    .map((a) => (
                      <div
                        key={a.id}
                        className="surface-card rounded-2xl p-4 space-y-3 border border-amber-400/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold">
                              {a.actionType === 'CYCLE_PAYOUT'
                                ? `Cycle ${a.cycle || ''} Payout`
                                : 'Rotation Draw Order'}
                            </div>
                            <div className="text-xs text-[var(--c-muted)] mt-0.5">
                              {a.reason}
                            </div>
                          </div>
                          {typeof a.amountNgn === 'number' && (
                            <span className="num text-sm font-extrabold text-[var(--c-lilac)] shrink-0">
                              {naira(a.amountNgn)}
                            </span>
                          )}
                        </div>
                        {a.recipientName && (
                          <div className="text-xs text-[var(--c-muted)]">
                            Recipient:{' '}
                            <span className="text-[var(--c-text)] font-semibold">
                              {a.recipientName}
                            </span>
                            {a.destination ? ` → ${a.destination}` : ''}
                          </div>
                        )}
                        {aiState.isAdmin && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={decidingId === a.id}
                              onClick={() =>
                                handleDecideAiAction(a.id, 'APPROVE')
                              }
                              className="btn-primary flex-1 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve &amp; Execute
                            </button>
                            <button
                              type="button"
                              disabled={decidingId === a.id}
                              onClick={() =>
                                handleDecideAiAction(a.id, 'REJECT')
                              }
                              className="surface-muted px-4 min-h-[40px] rounded-xl text-xs font-semibold text-rose-400 inline-flex items-center justify-center gap-1.5"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </section>
            )}

          {aiState?.isAdmin && (
            <section className="surface-card rounded-2xl p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--c-muted)]">
                Autonomy Mode
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['AUTOPILOT', 'Autopilot'],
                    ['SUPERVISED', 'Supervised'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      setAiPolicyDraft({ ...aiPolicyDraft, autonomyMode: mode })
                    }
                    className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold border ${
                      aiPolicyDraft.autonomyMode === mode
                        ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                        : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="surface-card rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-2 text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <h2 className="font-display text-sm font-bold">
                DOs — What the AI should do
              </h2>
            </div>

            <div className="space-y-2">
              {(
                [
                  [
                    'allowAutoDraw',
                    'Auto-arrange rotation when all members join',
                  ],
                  [
                    'allowAutoPayout',
                    'Auto-send pot into recipient account when cycle completes',
                  ],
                  [
                    'allowMemberReminders',
                    'Post AI announcements and unpaid reminders in group chat',
                  ],
                  [
                    'allowAutoRebalance',
                    'Rebalance unpaid slots after missed grace period',
                  ],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl surface-muted text-xs cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    disabled={!aiState?.isAdmin}
                    checked={Boolean(aiPolicyDraft[key])}
                    onChange={(e) =>
                      setAiPolicyDraft({
                        ...aiPolicyDraft,
                        [key]: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--c-muted)]">
                Rotation strategy
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['SCORE_WEIGHTED', 'Score-weighted'],
                    ['FAIR_RANDOM', 'Fair random'],
                    ['JOIN_ORDER', 'Join order'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    disabled={!aiState?.isAdmin}
                    onClick={() =>
                      setAiPolicyDraft({
                        ...aiPolicyDraft,
                        rotationStrategy: val,
                      })
                    }
                    className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold border ${
                      aiPolicyDraft.rotationStrategy === val
                        ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                        : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--c-muted)]">
                Recipient payout account
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['RECIPIENT_WALLET', 'AJO Wallet'],
                    ['RECIPIENT_BANK', 'Recipient Bank'],
                    ['CELO_CNGN', 'Celo cNGN'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    disabled={!aiState?.isAdmin}
                    onClick={() =>
                      setAiPolicyDraft({
                        ...aiPolicyDraft,
                        payoutDestination: val,
                      })
                    }
                    className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold border ${
                      aiPolicyDraft.payoutDestination === val
                        ? 'border-[var(--c-lilac)] surface-muted text-[var(--c-text)]'
                        : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-[var(--c-muted)]">
                Custom DO instructions
              </div>
              <div className="space-y-1.5">
                {aiPolicyDraft.customDos.map((rule, idx) => (
                  <div
                    key={`${rule}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl surface-muted text-xs"
                  >
                    <span>DO: {rule}</span>
                    {aiState?.isAdmin && (
                      <button
                        type="button"
                        onClick={() => removeCustomRule('customDos', idx)}
                        className="text-[var(--c-muted)] hover:text-[var(--c-text)] p-1"
                        aria-label={`Remove DO rule ${rule}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {aiState?.isAdmin && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDoRule}
                    onChange={(e) => setNewDoRule(e.target.value)}
                    placeholder="Add a custom DO rule..."
                    aria-label="New custom DO rule"
                    className="flex-1 min-h-[40px] rounded-xl surface-muted px-3 text-xs outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => addCustomRule('customDos')}
                    className="surface-muted px-3.5 min-h-[40px] rounded-xl text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                  >
                    Add DO
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="surface-card rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-2 text-rose-400">
              <ShieldCheck className="w-4 h-4" />
              <h2 className="font-display text-sm font-bold">
                DON&apos;Ts — Guardrails &amp; Restrictions
              </h2>
            </div>

            <div className="space-y-2">
              {(
                [
                  [
                    'blockPayoutIfUnpaid',
                    'DO NOT release payout if any member has not paid this cycle',
                  ],
                  [
                    'blockEarlyRelease',
                    'DO NOT release funds before the scheduled cycle number',
                  ],
                  [
                    'requireAdminReorderApproval',
                    'DO NOT allow unapproved manual rotation changes',
                  ],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl surface-muted text-xs cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    disabled={!aiState?.isAdmin}
                    checked={Boolean(aiPolicyDraft[key])}
                    onChange={(e) =>
                      setAiPolicyDraft({
                        ...aiPolicyDraft,
                        [key]: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ai-min-score"
                  className="block text-[11px] text-[var(--c-muted)] mb-1"
                >
                  Min recipient Ajo Score (0–1000)
                </label>
                <input
                  id="ai-min-score"
                  type="number"
                  min={0}
                  max={1000}
                  disabled={!aiState?.isAdmin}
                  value={aiPolicyDraft.minRecipientScore}
                  onChange={(e) =>
                    setAiPolicyDraft({
                      ...aiPolicyDraft,
                      minRecipientScore: Number(e.target.value || 0),
                    })
                  }
                  className="w-full min-h-[42px] rounded-xl surface-muted px-3 text-xs num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="ai-max-payout"
                  className="block text-[11px] text-[var(--c-muted)] mb-1"
                >
                  Max auto-payout cap (₦, blank = no cap)
                </label>
                <input
                  id="ai-max-payout"
                  type="number"
                  min={500}
                  disabled={!aiState?.isAdmin}
                  value={maxCapInput}
                  onChange={(e) => setMaxCapInput(e.target.value)}
                  placeholder="No cap"
                  className="w-full min-h-[42px] rounded-xl surface-muted px-3 text-xs num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-[var(--c-muted)]">
                Custom DON&apos;T restrictions
              </div>
              <div className="space-y-1.5">
                {aiPolicyDraft.customDonts.map((rule, idx) => (
                  <div
                    key={`${rule}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl surface-muted text-xs"
                  >
                    <span>DON&apos;T: {rule}</span>
                    {aiState?.isAdmin && (
                      <button
                        type="button"
                        onClick={() => removeCustomRule('customDonts', idx)}
                        className="text-[var(--c-muted)] hover:text-[var(--c-text)] p-1"
                        aria-label={`Remove DON'T rule ${rule}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {aiState?.isAdmin && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDontRule}
                    onChange={(e) => setNewDontRule(e.target.value)}
                    placeholder="Add a custom DON'T rule..."
                    aria-label="New custom DON'T rule"
                    className="flex-1 min-h-[40px] rounded-xl surface-muted px-3 text-xs outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => addCustomRule('customDonts')}
                    className="surface-muted px-3.5 min-h-[40px] rounded-xl text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                  >
                    Add DON&apos;T
                  </button>
                </div>
              )}
            </div>
          </section>

          {aiState?.isAdmin && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={aiSaving}
                onClick={handleSaveAiPolicy}
                className="btn-primary flex-1 min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {aiSaving ? 'Saving rules...' : 'Save AI Rules'}
              </button>
              <button
                type="button"
                disabled={aiRunning}
                onClick={handleRunAiCheck}
                className="surface-card flex-1 min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
              >
                <Play className="w-4 h-4 text-[var(--c-lilac)]" />
                {aiRunning ? 'Running check...' : 'Run AI Check Now'}
              </button>
            </div>
          )}

          <section className="space-y-2.5">
            <h2 className="font-display text-sm font-bold">
              AI Decision &amp; Payout Log
            </h2>
            {!aiState || aiState.actions.length === 0 ? (
              <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
                No AI actions recorded yet. Actions appear automatically as members join, rotations lock, and payouts settle.
              </div>
            ) : (
              <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                {aiState.actions.map((act) => (
                  <div key={act.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {act.actionType.replace(/_/g, ' ')}
                        {act.cycle ? ` · Cycle ${act.cycle}` : ''}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          act.status === 'EXECUTED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : act.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {act.status}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                      {act.reason}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--c-muted)]">
                      {typeof act.amountNgn === 'number' && (
                        <span className="num font-semibold text-[var(--c-text)]">
                          {naira(act.amountNgn)}
                        </span>
                      )}
                      {act.destination && <span>→ {act.destination}</span>}
                      <span>{shortDate(act.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
