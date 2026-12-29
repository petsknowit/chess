import React, { useEffect, useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(ios);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    canInstallNative: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}

export const PWAInstallCard: React.FC = () => {
  const { canInstallNative, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-[#22C55E]">
        <Check className="h-4 w-4 shrink-0" />
        <span className="font-semibold">Gambit Academy is installed as an app on this device.</span>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E5B85C]/15">
            <Smartphone className="h-5 w-5 text-[#C6922B] dark:text-[#E5B85C]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              Install Gambit Academy App
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
              Add to your home screen for full-screen mobile boards, faster launches, and offline opening shell access.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (canInstallNative) {
              void promptInstall();
            } else {
              setShowGuide(true);
            }
          }}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975]"
        >
          <Download className="h-3.5 w-3.5" />
          {canInstallNative ? 'Install App' : isIOS ? 'How to Install' : 'Install Guide'}
        </button>
      </div>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#182235]">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                Add to Home Screen
              </h4>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">1.</span>
                  <span>
                    Tap the <Share className="inline h-3.5 w-3.5" /> <strong>Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">2.</span>
                  <span>Scroll down and choose <strong>Add to Home Screen</strong>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">3.</span>
                  <span>Tap <strong>Add</strong> in the top-right corner to launch full-screen.</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">1.</span>
                  <span>Open your browser menu (three dots or share icon).</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">2.</span>
                  <span>Select <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#E5B85C]">3.</span>
                  <span>Confirm to launch Gambit Academy like a native app.</span>
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl bg-[#E5B85C] py-2 text-xs font-bold text-[#101827]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
