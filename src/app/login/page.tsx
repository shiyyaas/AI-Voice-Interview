'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/ui/Navbar';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { Mail, Lock, Loader2, AlertCircle, CheckCircle2, Mic } from 'lucide-react';

type Mode = 'signin' | 'signup';

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, isConfigured, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace('/dashboard');
    }
  }, [isLoading, user, router]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);

    const result =
      mode === 'signin'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password);

    setIsSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.needsConfirmation) {
      setNotice('Account created. Check your email to confirm your address, then sign in.');
      setMode('signin');
      return;
    }

    router.replace('/dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar isGuest={true} />

      <main id="main-content" className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-[12px] bg-[#58cc02] flex items-center justify-center border-b-4 border-[#46a302]">
              <Mic className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#042c60]">
              {mode === 'signin' ? 'Welcome back' : 'Create your account'}
            </h1>
            <p className="text-sm text-[#777777] font-medium">
              Save your interview history, scores, and exportable portfolios across devices.
            </p>
          </div>

          {!isConfigured && (
            <div className="p-4 rounded-[12px] border-2 border-[#ff9600] bg-[#fff7e6] text-xs font-bold text-[#8a5300] flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Supabase is not configured. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable accounts. Guest interviews
                still work.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 p-1 rounded-[12px] bg-[#f7f7f7] border-2 border-[#e5e5e5]">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 rounded-[10px] text-xs font-extrabold uppercase tracking-[0.053em] transition-colors ${
                mode === 'signin' ? 'bg-white text-[#042c60] border-2 border-[#e5e5e5]' : 'text-[#777777]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 rounded-[10px] text-xs font-extrabold uppercase tracking-[0.053em] transition-colors ${
                mode === 'signup' ? 'bg-white text-[#042c60] border-2 border-[#e5e5e5]' : 'text-[#777777]'
              }`}
            >
              Create account
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4"
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                Email
              </span>
              <div className="flex items-center px-3 rounded-[12px] border-2 border-[#e5e5e5] focus-within:border-[#1cb0f6]">
                <Mail className="w-4 h-4 text-[#777777]" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-2 py-2.5 text-sm font-medium text-[#042c60] outline-none bg-transparent"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                Password
              </span>
              <div className="flex items-center px-3 rounded-[12px] border-2 border-[#e5e5e5] focus-within:border-[#1cb0f6]">
                <Lock className="w-4 h-4 text-[#777777]" />
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-2 py-2.5 text-sm font-medium text-[#042c60] outline-none bg-transparent"
                />
              </div>
            </label>

            {error && (
              <div className="p-3 rounded-[12px] border-2 border-[#ff4b4b] bg-[#fff0f0] text-xs font-bold text-[#b30000] flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="p-3 rounded-[12px] border-2 border-[#a5ed6e] bg-[#f7fff0] text-xs font-bold text-[#2b6b00] flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={isSubmitting || !isConfigured}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Working...
                </>
              ) : mode === 'signin' ? (
                'Sign in'
              ) : (
                'Create account'
              )}
            </Button>
          </form>

          <div className="text-center text-xs font-bold text-[#777777]">
            <span>No account? </span>
            <Link href="/interview/guest" className="text-[#1cb0f6] hover:underline">
              Continue as guest
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
