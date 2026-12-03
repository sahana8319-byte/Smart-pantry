import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  User,
  X,
} from 'lucide-react';
import { AuthScreenMode } from '../types/pantry';
import { useAuth, validatePasswordStrength } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

interface AuthViewProps {
  initialMode: AuthScreenMode;
  onBackToLanding: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ initialMode, onBackToLanding }) => {
  const {
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    sendPasswordReset,
    enterDemoWorkspace,
    isLoading,
    isFirebaseConfigured,
  } = useAuth();

  const [mode, setMode] = useState<AuthScreenMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const passwordValidation = validatePasswordStrength(password);

  const switchMode = (next: AuthScreenMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'login') {
      const res = await loginWithEmail(email, password);
      if (!res.ok) setErrorMsg(res.message ?? 'Could not sign in.');
      return;
    }

    if (mode === 'register') {
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      const res = await registerWithEmail(name, email, password);
      if (!res.ok) setErrorMsg(res.message ?? 'Registration failed.');
      return;
    }

    if (mode === 'forgot-password') {
      const res = await sendPasswordReset(email);
      if (!res.ok) {
        setErrorMsg(res.message ?? 'Unable to process reset request.');
      } else {
        setInfoMsg(res.message ?? 'Password reset requested.');
      }
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await loginWithGoogle();
    if (!res.ok) setErrorMsg(res.message ?? 'Google Sign-In failed.');
  };

  return (
    <div className="min-h-screen bg-[#F8F9F7] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBackToLanding}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#4B584E] hover:text-[#14532D] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Smart Pantry home
        </button>

        <div className="rounded-2xl border border-[#E3E7E1] bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <BrandMark size={32} />
            <div>
              <h1 className="font-display text-xl font-bold text-[#141D16]">
                {mode === 'login' && 'Sign in to Smart Pantry'}
                {mode === 'register' && 'Create your Smart Pantry account'}
                {mode === 'forgot-password' && 'Reset your password'}
              </h1>
              <p className="text-xs text-[#4B584E]">
                {mode === 'login' && 'Access your personal pantry, expiry alerts, and receipts.'}
                {mode === 'register' && 'Start tracking grocery purchases and reducing waste.'}
                {mode === 'forgot-password' && 'Enter your email address to request a reset link.'}
              </p>
            </div>
          </div>

          {!isFirebaseConfigured && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#D4DDD1] bg-[#F0F7F2] p-3.5 text-xs text-[#14532D]">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                Firebase Authentication is not configured yet.
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <X className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
            >
              <Check className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode !== 'forgot-password' && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleGoogle}
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-[#D4DDD1] bg-white px-4 py-2.5 text-sm font-semibold text-[#141D16] hover:bg-[#F8F9F7] transition-colors cursor-pointer disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="my-5 flex items-center gap-3 text-xs text-[#6A766D]">
                <div className="h-px flex-1 bg-[#E3E7E1]" />
                <span>or continue with email</span>
                <div className="h-px flex-1 bg-[#E3E7E1]" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-[#141D16] mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sahana Sharma"
                    className="w-full rounded-lg border border-[#D4DDD1] bg-white pl-9 pr-3 py-2.5 text-sm text-[#141D16] placeholder:text-[#8B978E] focus:border-[#14532D] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[#D4DDD1] bg-white pl-9 pr-3 py-2.5 text-sm text-[#141D16] placeholder:text-[#8B978E] focus:border-[#14532D] focus:outline-none"
                />
              </div>
            </div>

            {mode !== 'forgot-password' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#141D16]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot-password')}
                      className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-[#D4DDD1] bg-white pl-9 pr-10 py-2.5 text-sm text-[#141D16] placeholder:text-[#8B978E] focus:border-[#14532D] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6A766D] hover:text-[#141D16] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === 'register' && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    {passwordValidation.checks.map((chk) => (
                      <div
                        key={chk.label}
                        className={`flex items-center gap-1.5 text-[11px] ${
                          chk.passed ? 'text-[#15803D] font-medium' : 'text-[#6A766D]'
                        }`}
                      >
                        <Check
                          className={`h-3 w-3 shrink-0 ${
                            chk.passed ? 'text-[#15803D]' : 'text-[#B5BFB7]'
                          }`}
                        />
                        <span>{chk.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm"
                  className="block text-xs font-semibold text-[#141D16] mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-lg border border-[#D4DDD1] bg-white pl-9 pr-3 py-2.5 text-sm text-[#141D16] placeholder:text-[#8B978E] focus:border-[#14532D] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' && 'Sign In'}
              {mode === 'register' && 'Create Account'}
              {mode === 'forgot-password' && 'Send Reset Link'}
            </button>
          </form>

          <div className="mt-5 flex flex-col gap-3 border-t border-[#E3E7E1] pt-5 text-center text-xs text-[#4B584E]">
            {mode === 'login' && (
              <p>
                New to Smart Pantry?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            )}
            {mode === 'register' && (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            )}
            {mode === 'forgot-password' && (
              <p>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Back to sign in
                </button>
              </p>
            )}

            <button
              type="button"
              onClick={enterDemoWorkspace}
              className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
            >
              Skip sign-in and explore Demo Workspace
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
