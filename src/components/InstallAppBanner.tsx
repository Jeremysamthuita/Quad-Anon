import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'quadanon.install_banner_dismissed';

// Capture beforeinstallprompt globally in case it fires before React mounts
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
  });
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export const InstallAppBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => capturedDeferredPrompt
  );
  const [showBanner, setShowBanner] = useState(false);
  const [iosGuide, setIosGuide] = useState(false);

  useEffect(() => {
    if (isRunningStandalone()) return;
    if (sessionStorage.getItem(DISMISS_KEY) === '1') return;

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      capturedDeferredPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setIosGuide(false);
      setShowBanner(true);
    };

    const handleInstalled = () => {
      capturedDeferredPrompt = null;
      setDeferredPrompt(null);
      setShowBanner(false);
    };

    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);

    if (capturedDeferredPrompt) {
      setDeferredPrompt(capturedDeferredPrompt);
      setShowBanner(true);
    } else if (isIosSafari()) {
      setIosGuide(true);
      setShowBanner(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (!showBanner) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      capturedDeferredPrompt = null;
      setDeferredPrompt(null);
      setShowBanner(false);
    }
  };

  const handleDismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, '1');
    setShowBanner(false);
  };

  return (
    <div className="mx-auto mb-3 flex w-full max-w-4xl items-center justify-between gap-3 rounded-2xl border border-[var(--accent-blue)]/30 bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-blue)] text-white">
          {iosGuide ? <Share size={15} /> : <Download size={15} />}
        </div>
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-extrabold text-[var(--text)]">
            Install QuadAnon App
          </p>
          <p className="truncate text-[11px] text-[var(--muted)]">
            {iosGuide
              ? 'Tap Share → Add to Home Screen for instant app access.'
              : 'One-tap install for faster access & app alerts.'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!iosGuide && deferredPrompt && (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="rounded-full bg-[var(--accent-blue)] px-3.5 py-1.5 font-mono text-[11px] font-bold text-white transition active:scale-95"
          >
            Install
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install banner"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--text)]"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
};
