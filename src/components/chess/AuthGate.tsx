import React, { useState } from 'react';
import { Crown, Lock, Mail, User, X } from 'lucide-react';
import { academyApi, setAcademyToken } from '../../lib/api.ts';
import type { AcademyUser } from '../../chess/types.ts';
import { OAuthButtons } from './OAuthButtons.tsx';

interface AuthGateProps {
  onAuthenticated: (token: string, user: AcademyUser) => void;
  inviteRoomCode?: string | null;
  overlay?: boolean;
  title?: string;
  subtitle?: string;
  onClose?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onAuthenticated,
  inviteRoomCode,
  overlay = false,
  title,
  subtitle,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await academyApi.login(email, password)
          : await academyApi.register({
              name,
              email,
              password,
              referralCode: referralCode.trim() || undefined,
            });
      setAcademyToken(res.token);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        overlay
          ? 'fixed inset-0 z-[80] flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm'
          : 'flex min-h-screen flex-col items-center justify-center bg-[#101827] px-4 py-10 text-[#F8FAFC]'
      }
      onClick={overlay && onClose ? onClose : undefined}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-slate-700/70 bg-[#182235] p-7 text-[#F8FAFC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {overlay && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-[#202D42] hover:text-white"
            aria-label="Close sign in dialog"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#E5B85C]/15">
            <Crown className="h-6 w-6 text-[#E5B85C]" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#F8FAFC]">
            {title || 'Gambit Academy'}
          </h1>
          <p className="mt-1.5 text-sm text-[#AAB7C9]">
            {subtitle ||
              (inviteRoomCode
                ? `Sign in to join chess room ${inviteRoomCode}`
                : 'Sign in with Google, iCloud, or email to save your progress and play.')}
          </p>
        </div>

        <div className="mt-6">
          <OAuthButtons
            onSuccess={onAuthenticated}
            onError={setError}
            disabled={busy}
          />
        </div>

        <div className="my-5 flex items-center gap-3 text-[11px] font-medium tracking-wider text-slate-400 uppercase">
          <span className="h-px flex-1 bg-slate-700/80" />
          Or continue with email
          <span className="h-px flex-1 bg-slate-700/80" />
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-xl bg-[#101827] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === 'login' ? 'bg-[#202D42] text-[#E5B85C]' : 'text-[#AAB7C9] hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === 'register' ? 'bg-[#202D42] text-[#E5B85C]' : 'text-[#AAB7C9] hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-xl border border-slate-700 bg-[#101827] py-2.5 pr-3.5 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#E5B85C] focus:outline-none"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-slate-700 bg-[#101827] py-2.5 pr-3.5 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#E5B85C] focus:outline-none"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="password"
              required
              minLength={mode === 'register' ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Password (6+ characters)' : 'Password'}
              className="w-full rounded-xl border border-slate-700 bg-[#101827] py-2.5 pr-3.5 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#E5B85C] focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <input
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value)}
              placeholder="Referral code (optional)"
              className="w-full rounded-xl border border-slate-700 bg-[#101827] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#E5B85C] focus:outline-none"
            />
          )}

          {error && (
            <p className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs font-medium text-[#FCA5A5]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#E5B85C] px-4 py-2.5 text-sm font-semibold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-60"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In with Email'
                : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
