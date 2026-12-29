import React, { useEffect, useRef, useState } from 'react';
import { academyApi, setAcademyToken } from '../../lib/api.ts';
import {
  isFirebaseClientReady,
  signInWithApplePopup,
  signInWithGooglePopup,
} from '../../lib/firebaseClient.ts';
import type { AcademyUser } from '../../chess/types.ts';

interface OAuthButtonsProps {
  onSuccess: (token: string, user: AcademyUser) => void;
  onError: (message: string | null) => void;
  disabled?: boolean;
  compact?: boolean;
}

interface ProviderState {
  google: boolean;
  apple: boolean;
  googleMode: 'firebase' | 'oauth' | 'none';
  appleMode: 'oauth' | 'firebase' | 'none';
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

function formatFirebaseAuthError(err: unknown, provider: 'google' | 'apple'): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in window was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups for Gambit Academy and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return provider === 'apple'
      ? 'iCloud (Apple) sign-in needs to be enabled in Firebase Console (Authentication > Sign-in method > Apple), or by adding Apple secrets in Settings > Secrets.'
      : 'Google sign-in is disabled in Firebase Console (Authentication > Sign-in method > Google).';
  }
  return err instanceof Error ? err.message : `Unable to complete ${provider} sign-in.`;
}

export const OAuthButtons: React.FC<OAuthButtonsProps> = ({
  onSuccess,
  onError,
  disabled = false,
  compact = false,
}) => {
  const [providers, setProviders] = useState<ProviderState | null>(null);
  const [activeProvider, setActiveProvider] = useState<'google' | 'apple' | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    academyApi
      .getAuthProviders()
      .then((res) => {
        if (mounted) setProviders(res);
      })
      .catch(() => {
        if (mounted) {
          setProviders({
            google: isFirebaseClientReady,
            apple: isFirebaseClientReady,
            googleMode: isFirebaseClientReady ? 'firebase' : 'none',
            appleMode: isFirebaseClientReady ? 'firebase' : 'none',
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || !data.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        try {
          const session = await academyApi.restoreSession();
          if (session.authenticated) {
            setAcademyToken(session.token);
            onError(null);
            onSuccess(session.token, session.user);
          } else {
            onError('Sign-in succeeded, but your browser blocked the session cookie. Please allow cookies and try again.');
          }
        } catch (err) {
          onError(err instanceof Error ? err.message : 'Unable to finish sign-in.');
        } finally {
          setActiveProvider(null);
        }
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setActiveProvider(null);
        onError(data.error || 'Authentication failed.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [onSuccess, onError]);

  const startFirebaseFlow = async (provider: 'google' | 'apple') => {
    onError(null);
    setActiveProvider(provider);
    try {
      const idToken =
        provider === 'google'
          ? await signInWithGooglePopup()
          : await signInWithApplePopup();
      const res = await academyApi.loginWithFirebase(idToken);
      setAcademyToken(res.token);
      onError(null);
      onSuccess(res.token, res.user);
    } catch (err) {
      onError(formatFirebaseAuthError(err, provider));
    } finally {
      setActiveProvider(null);
    }
  };

  const startServerOAuthFlow = async (provider: 'google' | 'apple') => {
    onError(null);
    setActiveProvider(provider);
    try {
      const { url } = await academyApi.getOAuthUrl(provider);
      const width = 520;
      const height = 640;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        url,
        `gambit_oauth_${provider}`,
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        setActiveProvider(null);
        onError('Popup was blocked by your browser. Please allow popups for Gambit Academy and try again.');
        return;
      }
      popupRef.current = popup;
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          pollRef.current = null;
          popupRef.current = null;
          setActiveProvider(null);
        }
      }, 450);
    } catch (err) {
      setActiveProvider(null);
      onError(err instanceof Error ? err.message : `Unable to start ${provider} sign-in.`);
    }
  };

  const handleClick = (provider: 'google' | 'apple') => {
    if (provider === 'google') {
      const mode = providers?.googleMode ?? (isFirebaseClientReady ? 'firebase' : 'none');
      if (mode === 'firebase' && isFirebaseClientReady) {
        void startFirebaseFlow('google');
        return;
      }
      if (mode === 'oauth') {
        void startServerOAuthFlow('google');
        return;
      }
      onError('Google sign-in is not available right now.');
      return;
    }

    const mode = providers?.appleMode ?? (isFirebaseClientReady ? 'firebase' : 'none');
    if (mode === 'oauth') {
      void startServerOAuthFlow('apple');
      return;
    }
    if (mode === 'firebase' && isFirebaseClientReady) {
      void startFirebaseFlow('apple');
      return;
    }
    onError(
      'iCloud (Apple) sign-in needs to be enabled in Firebase Console (Authentication > Sign-in method > Apple), or by adding Apple secrets in Settings > Secrets.'
    );
  };

  const busy = disabled || activeProvider !== null;
  const pad = compact ? 'py-2 text-xs' : 'py-2.5 text-sm';

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => handleClick('google')}
        className={`flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 ${pad} font-semibold text-slate-900 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600/80 dark:bg-[#F8FAFC] dark:text-[#101827] dark:hover:bg-white`}
      >
        <GoogleMark />
        <span>
          {activeProvider === 'google' ? 'Connecting to Google...' : 'Continue with Google'}
        </span>
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => handleClick('apple')}
        className={`flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-900 bg-[#0B0F17] px-4 ${pad} font-semibold text-white transition hover:bg-slate-900 disabled:opacity-60 dark:border-slate-600/80 dark:bg-[#0B0F17] dark:text-white dark:hover:bg-black`}
      >
        <AppleMark />
        <span>
          {activeProvider === 'apple' ? 'Connecting to iCloud...' : 'Continue with iCloud'}
        </span>
      </button>
    </div>
  );
};
