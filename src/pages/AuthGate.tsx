import React, { useState } from 'react';
import {
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { evaluatePasswordStrength } from '../lib/securityClient.ts';
import { ErrorBanner } from '../components/ui/Primitives.tsx';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthGate() {
  const {
    signIn,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    authError,
    authNotice,
    authBusy,
    isRedirecting,
    clearAuthFeedback,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    clearAuthFeedback();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthFeedback();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      await resetPassword(trimmedEmail);
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    const strength = evaluatePasswordStrength(password);
    if (mode === 'signup' && !strength.meetsPolicy) {
      setLocalError('Use a stronger password: at least 10 characters with uppercase, lowercase, and a number.');
      return;
    }

    if (mode === 'signin') {
      await signInWithEmail(trimmedEmail, password);
    } else {
      await signUpWithEmail(trimmedEmail, password);
    }
  };

  const activeError = localError || authError;
  const busy = authBusy || isRedirecting;

  return (
    <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F4] flex flex-col lg:flex-row">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:w-[50%] min-h-[220px] lg:min-h-screen overflow-hidden flex flex-col justify-between p-6 pt-[max(1.5rem,env(safe-area-inset-top))] lg:p-12 bg-[#080A09]">
        <img
          src="/src/assets/images/careeros_auth_hero_1798127088976.jpg"
          alt="Obsidian geometric CareerOS sculpture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D0C] via-[#0B0D0C]/45 to-[#0B0D0C]/35" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/src/assets/images/careeros_app_icon_1798127087840.jpg"
            alt="CareerOS emblem"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover"
          />
          <span className="font-display text-xl font-bold tracking-tight">CareerOS</span>
        </div>

        <div className="relative z-10 mt-10 lg:mt-0 max-w-lg">
          <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.1] text-[#F4F6F4]">
            Every Skill. Every Project. Every Achievement. One Journey.
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#A4AEA6] leading-relaxed">
            A private personal career operating system that preserves your verified growth across learning, projects, skills, opportunities, communication, and resumes.
          </p>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="flex-1 flex items-center justify-center p-5 pb-[max(2rem,env(safe-area-inset-bottom))] lg:p-14">
        <div className="w-full max-w-md rounded-2xl bg-[#141715] border border-[#232924] p-6 sm:p-7">
          <h2 className="font-display text-2xl font-bold tracking-tight">
            {mode === 'signin'
              ? 'Sign in to CareerOS'
              : mode === 'signup'
              ? 'Create your account'
              : 'Reset your password'}
          </h2>
          <p className="mt-1.5 text-sm text-[#9AA39C]">
            {mode === 'signin'
              ? 'Use Google or Email / Password to open your private workspace.'
              : mode === 'signup'
              ? 'Set up a popup-free login that works reliably on web and Android.'
              : 'We will send a secure password reset link to your email.'}
          </p>

          {/* Segmented Mode Tabs */}
          <div className="mt-5 grid grid-cols-3 rounded-xl bg-[#0D100E] border border-[#232924] p-1 gap-1">
            {(
              [
                { id: 'signin', label: 'Sign In' },
                { id: 'signup', label: 'Create' },
                { id: 'reset', label: 'Reset' },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#1D241F] text-[#B9FF62] border border-[#2F3B31]'
                      : 'text-[#8E9890] hover:text-[#F4F6F4] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeError && (
            <div className="mt-4">
              <ErrorBanner message={activeError} />
            </div>
          )}

          {authNotice && (
            <div className="mt-4 rounded-xl border border-[#FF7A3D]/35 bg-[#FF7A3D]/10 px-3.5 py-3 text-xs text-[#F8D0BC] flex items-center gap-2">
              {isRedirecting ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[#FF7A3D]" /> : <Mail className="w-4 h-4 shrink-0 text-[#FF7A3D]" />}
              <span>{authNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#A4AEA6] mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D0C] border border-[#262E27] text-sm text-[#F4F6F4] placeholder-[#5F6961] focus:outline-none focus:border-[#B9FF62] transition disabled:opacity-60"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#A4AEA6] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'Min 10 chars, A-z & 0-9' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                    className="w-full min-h-[44px] pl-3.5 pr-12 py-2.5 rounded-xl bg-[#0B0D0C] border border-[#262E27] text-sm text-[#F4F6F4] placeholder-[#5F6961] focus:outline-none focus:border-[#B9FF62] transition disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#8C968E] hover:text-[#F4F6F4] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'signup' && password.length > 0 && (() => {
                  const st = evaluatePasswordStrength(password);
                  const barColor = st.score <= 2 ? 'bg-[#FF7A3D]' : st.score === 3 ? 'bg-amber-400' : 'bg-[#B9FF62]';
                  return (
                    <div className="mt-2 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[#9AA39C]">
                        <span>Password strength</span>
                        <span className="font-semibold text-[#F4F6F4]">{st.label}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#232924] overflow-hidden">
                        <div className={`h-full transition-all ${barColor}`} style={{ width: `${(st.score / 5) * 100}%` }} />
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[#8A958C]">
                        <span className={st.checks.length ? 'text-[#B9FF62]' : ''}>10+ chars</span>
                        <span className={st.checks.upper ? 'text-[#B9FF62]' : ''}>Uppercase</span>
                        <span className={st.checks.lower ? 'text-[#B9FF62]' : ''}>Lowercase</span>
                        <span className={st.checks.digit ? 'text-[#B9FF62]' : ''}>Number</span>
                        <span className={st.checks.symbol ? 'text-[#B9FF62]' : ''}>Symbol</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#a9f24e] active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
            >
              {authBusy && !isRedirecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Reset Link'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {mode !== 'reset' && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-[#6F7971]">
                <div className="flex-1 h-px bg-[#232924]" />
                <span>or</span>
                <div className="flex-1 h-px bg-[#232924]" />
              </div>

              <button
                type="button"
                onClick={signIn}
                disabled={busy}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#1A201B] border border-[#2C352E] text-[#F4F6F4] font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-[#222A23] active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
              >
                {isRedirecting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#B9FF62]" />
                ) : (
                  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.8 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                )}
                <span>{isRedirecting ? 'Redirecting to Google…' : 'Continue with Google'}</span>
              </button>
              <p className="mt-2.5 text-[11px] text-[#7D877F] text-center">
                If popups are blocked or you are on the Android app, Google sign-in switches to a full-page redirect automatically.
              </p>
            </>
          )}

          <div className="mt-7 pt-6 border-t border-[#202621] space-y-3.5">
            {[
              {
                icon: Database,
                title: 'Zero fabricated metrics',
                desc: 'Every chart, streak, and accountability report comes strictly from records you log.',
              },
              {
                icon: ShieldCheck,
                title: 'Private ownership',
                desc: 'Records live in PostgreSQL scoped strictly to your verified account.',
              },
              {
                icon: Smartphone,
                title: 'Offline-first Android & Web',
                desc: 'Bundled APK boots offline with IndexedDB sync and local hourly notifications.',
              },
              {
                icon: Sparkles,
                title: 'Grounded AI career drafts',
                desc: 'Generate skill-gap reviews and resume bullets strictly from your saved history.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#101411] border border-[#242B25] flex items-center justify-center text-[#B9FF62] shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#F4F6F4]">{item.title}</div>
                    <div className="text-[11px] text-[#8C968E] mt-0.5">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
