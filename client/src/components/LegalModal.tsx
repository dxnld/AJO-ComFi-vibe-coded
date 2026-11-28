import React from 'react';
import { X } from 'lucide-react';

interface Props {
  kind: 'terms' | 'privacy' | null;
  onClose: () => void;
}

export const LegalModal: React.FC<Props> = ({ kind, onClose }) => {
  if (!kind) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-card w-full max-w-lg rounded-2xl p-6 shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--c-border)]">
          <h2 className="font-display text-lg font-bold">
            {kind === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--c-surface-2)]"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--c-muted)]">
          {kind === 'terms' ? (
            <>
              <p>
                AJO ComFi facilitates digital rotating savings circles (Ajo /
                ROSCA), member wallet transfers, and community reputation
                tracking in Nigerian Naira (NGN).
              </p>
              <p>
                1. <strong className="text-[var(--c-text)]">Circle Participation:</strong>{' '}
                Members agree to contribute the agreed pot amount on schedule.
                Timely contributions improve your Ajo Score; late or missed
                contributions reduce your score.
              </p>
              <p>
                2. <strong className="text-[var(--c-text)]">Withdrawals & Limits:</strong>{' '}
                Bank withdrawals are restricted to NUBAN accounts matching your
                registered name and are governed by your KYC tier limits.
              </p>
              <p>
                3. <strong className="text-[var(--c-text)]">Closed Beta Scope:</strong>{' '}
                During the closed beta, test-mode funding and optional testnet
                rails may be enabled for verification. Always verify live
                transaction caps before moving real funds.
              </p>
            </>
          ) : (
            <>
              <p>
                AJO ComFi collects only the information needed to operate your
                savings circles and protect member funds: your phone number,
                username, display name, NUBAN payout details, and transaction
                ledger.
              </p>
              <p>
                1. <strong className="text-[var(--c-text)]">Security:</strong>{' '}
                Your 6-digit PIN is hashed on the server and never stored or
                transmitted in plain text after authentication. Three wrong
                PIN attempts temporarily lock sensitive actions for 15 minutes.
              </p>
              <p>
                2. <strong className="text-[var(--c-text)]">Visibility:</strong>{' '}
                Other members in your circles can see your username, display
                name, and payout position—never your phone number, PIN, or
                bank account number.
              </p>
            </>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
