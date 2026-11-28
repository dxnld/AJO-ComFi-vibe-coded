import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Eye,
  LogOut,
  Pencil,
  ShieldCheck,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  BankAccount,
  KycInfo,
  ScoreEventItem,
  TabName,
  User,
} from '../types';
import { ScoreGaugeArc } from './AjoLogo';

export const AjoScoreView: React.FC<{
  user: User;
  scoreEvents: ScoreEventItem[];
  onBack: () => void;
}> = ({ user, scoreEvents, onBack }) => {
  const monthDelta = scoreEvents.reduce((sum, e) => sum + e.delta, 0);

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Ajo Score</h1>
      </div>

      <div className="surface-card rounded-2xl p-5 sm:p-6 text-center space-y-3">
        <ScoreGaugeArc score={user.ajoScore} />
        {monthDelta !== 0 && (
          <div className="text-xs font-semibold text-emerald-400">
            {monthDelta > 0
              ? `You gained ${monthDelta} points recently`
              : `${monthDelta} points recently`}
          </div>
        )}
        <p className="text-xs text-[var(--c-muted)]">
          Good is 600 to 799. Excellent starts at 800.
        </p>
      </div>

      <div className="surface-card rounded-2xl p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
          <Eye className="w-4 h-4" />
        </div>
        <div>
          <div className="text-sm font-bold">Your score is public</div>
          <p className="text-xs text-[var(--c-muted)] mt-0.5 leading-relaxed">
            People deciding whether to invite you can see it. Your balance, your
            collection position and your transactions stay private.
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold">Recent changes</h2>
        {scoreEvents.length === 0 ? (
          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
            No score changes recorded yet.
          </div>
        ) : (
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {scoreEvents.map((ev) => (
              <div
                key={ev.id}
                className="p-4 flex items-center justify-between gap-3 text-sm"
              >
                <div>
                  <div className="font-semibold">
                    {ev.event.replace(/_/g, ' ')}
                  </div>
                  <div className="text-xs text-[var(--c-muted)]">
                    {shortDate(ev.createdAt)}
                  </div>
                </div>
                <span
                  className={`num font-bold ${
                    ev.delta >= 0 ? 'text-emerald-400' : 'text-[var(--c-muted)]'
                  }`}
                >
                  {ev.delta >= 0 ? `+${ev.delta}` : ev.delta}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold">
          What moves your score
        </h2>
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
          {[
            ['Completing a cycle', '+50', true],
            ['Paying early', '+15', true],
            ['Paying on time', '+10', true],
            ['Paying late, inside the grace period', '-10', false],
            ['Paying after the grace period', '-25', false],
            ['Missing a contribution', '-50', false],
          ].map(([rule, delta, pos]) => (
            <div
              key={String(rule)}
              className="py-3.5 flex items-center justify-between gap-4"
            >
              <span>{rule}</span>
              <span
                className={`num font-bold ${
                  pos ? 'text-emerald-400' : 'text-[var(--c-muted)]'
                }`}
              >
                {delta}
              </span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[var(--c-muted)] px-1">
          The score goes from 0 to 1,000 and never drops below 0.
        </p>
      </section>
    </div>
  );
};

export const ProfileView: React.FC<{
  user: User;
  kyc: KycInfo | null;
  bank: BankAccount | null;
  onBack: () => void;
  onNavigate: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  user,
  kyc,
  bank,
  onBack,
  onNavigate,
  onRefresh,
  onLogout,
  onNotify,
}) => {
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const normalizePhoneForSave = (raw: string) => {
    const clean = raw.replace(/[\s-]/g, '');
    if (!clean) return '';
    if (clean.startsWith('0') && clean.length === 11) {
      return `+234${clean.slice(1)}`;
    }
    return clean;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const formattedPhone = normalizePhoneForSave(phone);
    if (formattedPhone && !/^\+?[0-9]{10,15}$/.test(formattedPhone)) {
      return onNotify('Enter a valid phone number (e.g. +2348012345678)', true);
    }
    setSavingProfile(true);
    try {
      await apiCall('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          phone: formattedPhone,
        }),
      });
      await onRefresh();
      setEditing(false);
      onNotify('Profile updated');
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-xl font-extrabold tracking-tight">
            Profile
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="min-h-[36px] rounded-full surface-card px-4 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--c-surface-2)]"
        >
          <Pencil className="w-3.5 h-3.5" />
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      <div className="flex flex-col items-center text-center pt-1">
        <div className="w-20 h-20 rounded-full surface-muted flex items-center justify-center font-display text-2xl font-bold">
          {initials}
        </div>
        <h2 className="font-display text-xl font-bold mt-3">
          {user.displayName}
        </h2>
        <p className="text-xs text-[var(--c-muted)] mt-0.5">@{user.username}</p>
      </div>

      <section className="space-y-2">
        <h3 className="font-display text-base font-bold">
          Personal information
        </h3>
        {editing ? (
          <form
            onSubmit={handleSaveProfile}
            className="surface-card rounded-2xl p-4 space-y-3"
          >
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Full name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--c-muted)] mb-1">
                Phone number
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+2348144635834"
                className="w-full min-h-[44px] rounded-xl surface-muted px-3.5 text-sm num"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary min-h-[44px] rounded-xl px-5 text-sm font-semibold"
            >
              {savingProfile ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        ) : (
          <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--c-muted)]">Full name</span>
              <span className="font-medium text-right">{user.displayName}</span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--c-muted)]">Username</span>
              <span className="font-medium text-right">{user.username}</span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--c-muted)]">Email</span>
              {user.email ? (
                <span className="font-medium text-right">{user.email}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="font-semibold text-[var(--c-lilac)] hover:underline"
                >
                  Add email
                </button>
              )}
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--c-muted)]">Phone</span>
              {user.phone ? (
                <span className="num font-medium text-right">{user.phone}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="font-semibold text-[var(--c-lilac)] hover:underline"
                >
                  Add phone number
                </button>
              )}
            </div>
          </div>
        )}
        <p className="text-[11px] text-[var(--c-muted)] px-1">
          Your name must match your bank account to withdraw, so changing it may
          need a check.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="font-display text-base font-bold">Tier verification</h3>
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
          <button
            type="button"
            onClick={() => onNavigate('verification')}
            className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
          >
            <span className="text-[var(--c-muted)]">Your tier</span>
            <span className="font-medium inline-flex items-center gap-1">
              Tier {kyc?.tier ?? 1}
              <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
            </span>
          </button>
          {kyc?.nextTier && (
            <button
              type="button"
              onClick={() => onNavigate('upgrade')}
              className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
            >
              <span className="text-[var(--c-muted)]">Upgrade tier</span>
              <span className="font-semibold text-[var(--c-lilac)] inline-flex items-center gap-1">
                Upgrade
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-display text-base font-bold">Account</h3>
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
          <button
            type="button"
            onClick={() => onNavigate('score')}
            className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
          >
            <span className="text-[var(--c-muted)]">Ajo Score</span>
            <span className="num font-medium">{user.ajoScore}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bank')}
            className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
          >
            <span className="text-[var(--c-muted)]">Bank account</span>
            <span className="font-medium text-right inline-flex items-center gap-1">
              {bank
                ? `${bank.bankName} ····${bank.accountNumber.slice(-4)}`
                : 'Add bank'}
              <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('change-pin')}
            className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
          >
            <span className="text-[var(--c-muted)]">Change PIN</span>
            <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:opacity-80"
          >
            <span className="text-[var(--c-muted)]">Settings</span>
            <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
          </button>
        </div>
      </section>

      <button
        type="button"
        onClick={onLogout}
        className="w-full min-h-[48px] rounded-2xl surface-card text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
      >
        <LogOut className="w-4 h-4" />
        Log out
      </button>
    </div>
  );
};

export const VerificationView: React.FC<{
  kyc: KycInfo | null;
  onBack: () => void;
  onUpgrade: () => void;
}> = ({ kyc, onBack, onUpgrade }) => {
  const tier = kyc?.tier ?? 1;
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Verification</h1>
      </div>

      <div className="wallet-hero rounded-2xl p-5 space-y-1">
        <p className="text-xs text-emerald-100/80">Your tier</p>
        <div className="font-display text-3xl font-extrabold">Tier {tier}</div>
        <p className="text-xs text-emerald-100/85">Email verified</p>
      </div>

      {kyc && (
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
          <div className="py-3.5 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">Per transfer</span>
            <span className="num font-semibold">
              Up to {naira(kyc.limits.single)}
            </span>
          </div>
          <div className="py-3.5 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">Daily limit</span>
            <span className="num font-semibold">
              {naira(kyc.limits.daily)}
            </span>
          </div>
          <div className="py-3.5 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">Higher limits</span>
            <span className="font-medium">
              {kyc.nextTier ? `Tier ${kyc.nextTier} and above` : 'Maximum tier'}
            </span>
          </div>
        </div>
      )}

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        Verify your identity with your BVN or NIN to raise your limits. We use
        it only to confirm who you are.
      </div>

      {kyc?.nextTier && (
        <button
          type="button"
          onClick={onUpgrade}
          className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
        >
          <ShieldCheck className="w-4 h-4" />
          Upgrade tier
        </button>
      )}
    </div>
  );
};

export const UpgradeTierView: React.FC<{
  kyc: KycInfo | null;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ kyc, onBack, onRefresh, onNotify }) => {
  const nextTier = kyc?.nextTier ?? 2;
  const [idType, setIdType] = useState<'BVN' | 'NIN'>('BVN');
  const [idNum, setIdNum] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{11}$/.test(idNum.trim())) {
      return onNotify(`Enter your 11-digit ${idType}`, true);
    }
    setBusy(true);
    try {
      await apiCall('/kyc/upgrade', {
        method: 'POST',
        body: JSON.stringify({ tier: nextTier }),
      });
      await onRefresh();
      onNotify(`Upgraded to Tier ${nextTier}`);
      onBack();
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
        <div>
          <h1 className="font-display text-lg font-bold">
            Upgrade to Tier {nextTier}
          </h1>
          <p className="text-xs text-[var(--c-muted)]">Confirm your identity</p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-[var(--c-muted)]">Verify with</div>
        <div className="flex gap-2">
          {(['BVN', 'NIN'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setIdType(t)}
              className={`min-h-[38px] rounded-full px-5 text-xs font-semibold border ${
                idType === t
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          {idType}
        </label>
        <input
          type="text"
          inputMode="numeric"
          maxLength={11}
          required
          value={idNum}
          onChange={(e) => setIdNum(e.target.value.replace(/\D/g, ''))}
          placeholder="11 digits"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          {idType === 'BVN'
            ? '11 digits. Dial *565*0# on your phone to see your BVN.'
            : '11 digits from your National Identity card or slip.'}
        </p>
      </div>

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        Your name on the ID must match your AJO ComFi profile name. Mismatches
        are reviewed before your tier changes.
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Check className="w-4 h-4" />
        {busy ? 'Verifying...' : 'Verify'}
      </button>
    </form>
  );
};

export const ChangePinView: React.FC<{
  onBack: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ onBack, onNotify }) => {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) {
      return onNotify('PIN must be 6 digits', true);
    }
    if (newPin !== confirmPin) {
      return onNotify('New PINs do not match', true);
    }
    setBusy(true);
    try {
      await apiCall('/auth/change-pin', {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin }),
      });
      onNotify('PIN changed successfully');
      onBack();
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
        <h1 className="font-display text-lg font-bold">Change PIN</h1>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Current PIN
        </label>
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          value={currentPin}
          onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
          placeholder="6 digits"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num tracking-[0.2em]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          New PIN
        </label>
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          value={newPin}
          onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
          placeholder="6 digits"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num tracking-[0.2em]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Avoid birthdays and repeated digits.
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Confirm new PIN
        </label>
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          value={confirmPin}
          onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
          placeholder="6 digits"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num tracking-[0.2em]"
        />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Check className="w-4 h-4" />
        {busy ? 'Saving...' : 'Save PIN'}
      </button>
    </form>
  );
};

export const SettingsView: React.FC<{
  dark: boolean;
  onSetTheme: (dark: boolean) => void;
  onBack: () => void;
  onOpenLegal: (kind: 'terms' | 'privacy') => void;
}> = ({ dark, onSetTheme, onBack, onOpenLegal }) => {
  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Settings</h1>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">Appearance</h2>
        <div className="surface-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSetTheme(true)}
              className={`rounded-2xl p-2.5 border-2 transition-colors text-center ${
                dark
                  ? 'border-[var(--c-accent)]'
                  : 'border-[var(--c-border)] opacity-75 hover:opacity-100'
              }`}
            >
              <div className="rounded-xl bg-[#070d09] p-2.5 space-y-1.5 border border-white/10">
                <div className="h-5 rounded-md bg-[#115734]" />
                <div className="h-2.5 rounded bg-[#142119] w-4/5" />
                <div className="h-2.5 rounded bg-[#142119] w-3/5" />
              </div>
              <div className="mt-2 text-xs font-semibold flex items-center justify-center gap-1">
                <span>Dark</span>
                {dark && <Check className="w-3.5 h-3.5 text-[var(--c-accent)]" />}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSetTheme(false)}
              className={`rounded-2xl p-2.5 border-2 transition-colors text-center ${
                !dark
                  ? 'border-[var(--c-accent)]'
                  : 'border-[var(--c-border)] opacity-75 hover:opacity-100'
              }`}
            >
              <div className="rounded-xl bg-[#f4f7dc] p-2.5 space-y-1.5 border border-black/10">
                <div className="h-5 rounded-md bg-[#135736]" />
                <div className="h-2.5 rounded bg-[#fbfcf2] w-4/5" />
                <div className="h-2.5 rounded bg-[#fbfcf2] w-3/5" />
              </div>
              <div className="mt-2 text-xs font-semibold flex items-center justify-center gap-1">
                <span>Light</span>
                {!dark && <Check className="w-3.5 h-3.5 text-[var(--c-accent)]" />}
              </div>
            </button>
          </div>
          <p className="text-xs text-[var(--c-muted)] leading-relaxed">
            Light is a soft lemon-green. Your choice is saved on this device.
          </p>
        </div>
      </section>

      <div className="pt-4 text-center space-y-2">
        <div className="text-xs text-[var(--c-muted)]">
          AJO ComFi · closed beta
        </div>
        <div className="flex items-center justify-center gap-4 text-xs text-[var(--c-muted)]">
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-[var(--c-text)] underline"
          >
            Terms of Service
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="hover:text-[var(--c-text)] underline"
          >
            Privacy Policy
          </button>
        </div>
      </div>
    </div>
  );
};
