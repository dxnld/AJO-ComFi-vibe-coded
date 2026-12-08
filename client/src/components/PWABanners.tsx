import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{
  variant?: 'card' | 'button';
}> = ({ variant = 'button' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    if (variant === 'card') {
      return (
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold">Install AJO ComFi app</div>
            <p className="text-xs text-[var(--c-muted)] mt-0.5">
              Add to your home screen for quick offline-ready access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void install()}
            className="btn-primary min-h-[42px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Install App
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        className="btn-primary min-h-[40px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="surface-card min-h-[42px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--c-surface-2)] whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4 text-[var(--c-lilac)]" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full max-w-sm rounded-2xl surface-card p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="ios-install-title"
                  className="font-display text-base font-bold"
                >
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-9 h-9 rounded-full surface-muted flex items-center justify-center"
                  aria-label="Close install guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs sm:text-sm text-[var(--c-muted)] space-y-2 list-decimal pl-4">
                <li>
                  Tap the <strong className="text-[var(--c-text)]">Share</strong>{' '}
                  button in Safari.
                </li>
                <li>
                  Scroll down and tap{' '}
                  <strong className="text-[var(--c-text)]">
                    Add to Home Screen
                  </strong>
                  .
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-semibold shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — cached view active</span>
    </div>
  );
};
