'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Navbar } from '@/components/ui/Navbar';
import { Button } from '@/components/ui/Button';
import { recordConsent, safeNextPath } from '@/lib/consent/consent';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';

function ConsentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const [accepted, setAccepted] = useState(false);

  const continueToInterview = () => {
    if (!accepted) return;
    recordConsent();
    router.push(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar isGuest />
      <main id="main-content" className="flex-1 max-w-[820px] w-full mx-auto px-4 sm:px-6 py-10">
        <Link href="/dashboard" className="inline-flex items-center text-xs font-bold text-[#777777] mb-6">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to dashboard
        </Link>

        <div className="p-8 rounded-[12px] border-2 border-[#a5ed6e] bg-[#f7fff0] space-y-6">
          <div className="flex items-start space-x-3">
            <ShieldCheck className="w-8 h-8 text-[#58cc02] shrink-0" />
            <div>
              <h1 className="text-2xl font-extrabold text-[#042c60]">Before your interview</h1>
              <p className="text-sm text-[#4b4b4b] mt-1">
                InterviewLoop processes your transcript to generate evidence-grounded feedback.
                Please confirm how your data is used.
              </p>
            </div>
          </div>

          <ul className="space-y-3 text-sm text-[#4b4b4b]">
            <li className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#58cc02] mt-0.5 shrink-0" />
              <span>Your transcript is sent to the configured AI evaluator to score five dimensions and quote evidence.</span>
            </li>
            <li className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#58cc02] mt-0.5 shrink-0" />
              <span>Guest sessions are stored on this device. Signed-in sessions are stored in your account and can be deleted at any time.</span>
            </li>
            <li className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#58cc02] mt-0.5 shrink-0" />
              <span>Audio recording is not retained by default. Only the transcript and evaluation are kept.</span>
            </li>
          </ul>

          <label className="flex items-start space-x-3 p-4 rounded-[12px] border-2 border-[#e5e5e5] bg-white cursor-pointer">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
              className="mt-1 h-4 w-4 accent-[#58cc02]"
            />
            <span className="text-sm font-bold text-[#042c60]">
              I consent to transcript processing and evaluation for this interview.
            </span>
          </label>

          <Button variant="primary" size="lg" onClick={continueToInterview} disabled={!accepted}>
            Continue to interview
          </Button>
        </div>
      </main>
    </div>
  );
}

export default function ConsentPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm font-bold text-[#042c60]">Loading consent...</div>}>
      <ConsentContent />
    </Suspense>
  );
}
