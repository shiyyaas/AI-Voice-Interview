'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Navbar } from '@/components/ui/Navbar';
import { Button } from '@/components/ui/Button';
import { SessionReviewDrawer } from '@/components/interview/SessionReviewDrawer';
import { useAuth } from '@/context/AuthContext';
import { getInterviewBlueprint } from '@/lib/interview/blueprints';
import { defaultTechStackForRole } from '@/lib/interview/roles';
import { assessAnswer, buildProbePrompt } from '@/lib/interview/adaptive';
import { saveGuestSession } from '@/lib/interview/guest-storage';
import { hasConsent } from '@/lib/consent/consent';
import type { ExperienceLevel, InterviewType } from '@/lib/interview/types';
import type { EvaluationPayload } from '@/lib/evaluation/evaluator';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';
import type { VoiceMessage } from '@/lib/voice/types';
import { AlertTriangle, ArrowLeft, Award, RefreshCw, Send, Type } from 'lucide-react';

function buildQuestions(roleTitle: string, interviewType: InterviewType, skills: string[]): string[] {
  const focus = skills[0] ?? 'your core stack';
  if (interviewType === 'behavioral') {
    return [
      `Tell me about your most relevant experience for a ${roleTitle} role.`,
      'Describe a time you disagreed with a teammate. How did you resolve it?',
      'Walk me through a project you owned end to end. What was your contribution?',
      'Tell me about a failure and what you changed afterwards.',
      'How do you prioritise when two urgent requests compete for your time?',
      'What kind of feedback helps you grow fastest?',
    ];
  }
  if (interviewType === 'mixed') {
    return [
      `Walk me through your most relevant experience for a ${roleTitle} role.`,
      `How would you approach a ${focus} problem you have not seen before?`,
      'Describe a production issue you debugged. What was your process?',
      'Tell me about a disagreement with a teammate and how you resolved it.',
      'How do you evaluate trade-offs between speed and maintainability?',
      'What would you do in your first 30 days in this role?',
    ];
  }
  return [
    `Walk me through your most relevant experience for a ${roleTitle} role.`,
    `How would you design a ${focus} feature from scratch?`,
    'Describe a production issue you debugged. What was your process?',
    'How do you evaluate trade-offs between latency, cost, and correctness?',
    'Which failure modes worry you most in a distributed system?',
    'What would you do in your first 30 days in this role?',
  ];
}

function TextInterviewContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { accessToken } = useAuth();
  const blueprint = getInterviewBlueprint(searchParams.get('blueprint'));
  const roleTitle = searchParams.get('role') || blueprint.title;
  const experienceLevel = (searchParams.get('experience') || blueprint.experienceLevel) as ExperienceLevel;
  const interviewType = (searchParams.get('type') || blueprint.interviewType) as InterviewType;
  const skills = useMemo(() => {
    const skillsParam = searchParams.get('skills');
    if (skillsParam) {
      const parsed = skillsParam.split(',').map((skill) => skill.trim()).filter(Boolean);
      if (parsed.length > 0) return parsed;
    }
    return blueprint.title === roleTitle ? blueprint.skills : defaultTechStackForRole(roleTitle);
  }, [blueprint, roleTitle, searchParams]);
  const questions = useMemo(
    () => buildQuestions(roleTitle, interviewType, skills),
    [roleTitle, interviewType, skills]
  );

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<VoiceMessage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activePrompt, setActivePrompt] = useState('');
  const [probeUsedFor, setProbeUsedFor] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [isStarted, setIsStarted] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioExportData | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  const startInterview = async () => {
    if (!hasConsent()) {
      router.push(`/consent?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    setError(null);
    setIsPreparing(true);
    setTranscript([]);
    setCurrentIndex(0);
    setActivePrompt(questions[0]);
    setProbeUsedFor(null);
    setPortfolio(null);
    setIsReviewOpen(false);

    try {
      const res = await fetch('/api/interview/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          job_role: roleTitle,
          experience_level: experienceLevel,
          tech_stack: skills,
          question_count: questions.length,
          interview_type: interviewType,
          duration_minutes: blueprint.duration,
        }),
      });
      const data = await res.json();

      if (res.ok && data.success && data.session_id) {
        setSessionId(data.session_id);
        setGuestToken(typeof data.guest_token === 'string' ? data.guest_token : null);
      } else {
        setSessionId(null);
        setGuestToken(null);
        setError(
          data.error ||
            'This text session is running locally; the evaluation will not be saved to an account.'
        );
        if (accessToken) {
          setIsStarted(false);
          return;
        }
      }

      setTranscript([
        { id: 'assistant-1', role: 'assistant', content: questions[0], timestamp: Date.now() },
      ]);
      setActivePrompt(questions[0]);
      setIsStarted(true);
    } catch (err) {
      setSessionId(null);
      setGuestToken(null);
      setError(err instanceof Error ? err.message : 'Could not create the interview session.');
      if (accessToken) {
        setIsStarted(false);
        return;
      }
      setTranscript([
        { id: 'assistant-1', role: 'assistant', content: questions[0], timestamp: Date.now() },
      ]);
      setActivePrompt(questions[0]);
      setIsStarted(true);
    } finally {
      setIsPreparing(false);
    }
  };

  const evaluate = async (finalTranscript: VoiceMessage[]) => {
    const candidateMessages = finalTranscript.filter(
      (message) => message.role === 'user' && message.content.trim()
    );
    if (candidateMessages.length === 0) {
      setError('No typed answers were captured, so this interview was not evaluated.');
      return;
    }

    setIsEvaluating(true);
    setError(null);

    try {
      const res = await fetch('/api/interview/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          ...(sessionId ? { sessionId } : {}),
          transcript: finalTranscript,
          roleTitle,
          ...(guestToken ? { guestToken } : {}),
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success || !data.evaluation) {
        setError(data.error || 'Evaluation failed. Please retry.');
        return;
      }

      const evaluation: EvaluationPayload = data.evaluation;
      const nextPortfolio: PortfolioExportData = {
        sessionId: sessionId || 'text-session',
        roleTitle,
        candidateType: accessToken && sessionId ? 'Registered Candidate' : 'Guest Candidate',
        date: 'Just now',
        evaluation,
        transcript: finalTranscript,
      };
      setPortfolio(nextPortfolio);
      setIsReviewOpen(true);

      if (!accessToken || !sessionId) {
        try {
          saveGuestSession({
            sessionId: nextPortfolio.sessionId,
            roleTitle,
            date: new Date().toISOString(),
            overallScore: evaluation.overall_score,
            technicalScore: evaluation.technical_score,
            communicationScore: evaluation.communication_score,
            evaluation,
            transcript: finalTranscript,
            candidateType: 'Guest Candidate',
          });
        } catch {
          // Local history is best-effort.
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed. Please retry.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const submitAnswer = async () => {
    if (!answer.trim()) {
      setError('Type an answer before continuing.');
      return;
    }
    setError(null);

    const answerMessage: VoiceMessage = {
      id: `user-${transcript.length + 1}`,
      role: 'user',
      content: answer.trim(),
      timestamp: Date.now(),
    };
    const nextTranscript = [...transcript, answerMessage];
    const assessment = assessAnswer(answer.trim());

    if (assessment.needsProbe && probeUsedFor !== currentIndex) {
      const probe = buildProbePrompt(questions[currentIndex], assessment);
      const probeMessage: VoiceMessage = {
        id: `assistant-${nextTranscript.length + 1}`,
        role: 'assistant',
        content: probe,
        timestamp: Date.now(),
      };
      setTranscript([...nextTranscript, probeMessage]);
      setProbeUsedFor(currentIndex);
      setActivePrompt(probe);
      setAnswer('');
      return;
    }

    const nextIndex = currentIndex + 1;
    setProbeUsedFor(null);
    if (nextIndex < questions.length) {
      const nextQuestion: VoiceMessage = {
        id: `assistant-${nextTranscript.length + 1}`,
        role: 'assistant',
        content: questions[nextIndex],
        timestamp: Date.now(),
      };
      setTranscript([...nextTranscript, nextQuestion]);
      setCurrentIndex(nextIndex);
      setActivePrompt(questions[nextIndex]);
      setAnswer('');
      return;
    }

    setTranscript(nextTranscript);
    setCurrentIndex(nextIndex);
    setAnswer('');
    await evaluate(nextTranscript);
  };

  const retryEvaluation = () => {
    void evaluate(transcript);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar isGuest={!accessToken} />

      <main id="main-content" className="flex-1 max-w-[1000px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 mb-6 border-b-2 border-[#e5e5e5]">
          <div className="flex items-center space-x-3">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm" className="h-9 px-3">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Exit
              </Button>
            </Link>
            <div>
              <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                Text Interview
              </div>
              <h1 className="text-lg font-extrabold text-[#042c60]">{roleTitle}</h1>
              <p className="text-[11px] font-bold text-[#777777] uppercase tracking-[0.053em]">
                {experienceLevel} • {interviewType} • {questions.length} questions
              </p>
            </div>
          </div>
          <Link href={`/interview/guest?role=${encodeURIComponent(roleTitle)}&experience=${experienceLevel}&type=${interviewType}`}>
            <Button size="sm" variant="secondary">
              <Type className="w-4 h-4 mr-1.5" />
              Voice mode
            </Button>
          </Link>
        </div>

        {error && (
          <div role="alert" aria-live="assertive" className="mb-6 p-4 rounded-[12px] bg-[#fff0f0] border-2 border-[#ff4b4b] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-bold text-[#d93838]">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {isStarted && transcript.some((message) => message.role === 'user') && (
              <Button size="sm" variant="ghost" onClick={retryEvaluation} disabled={isEvaluating}>
                Retry evaluation
              </Button>
            )}
          </div>
        )}

        {!isStarted ? (
          <div className="p-8 rounded-[12px] border-2 border-[#1cb0f6] bg-[#f0f9ff] space-y-4 text-center">
            <h2 className="text-xl font-extrabold text-[#042c60]">Type your answers instead of speaking</h2>
            <p className="text-sm text-[#4b4b4b] max-w-xl mx-auto">
              This text session uses the same transcript and evidence-grounded evaluation pipeline as the
              voice room. It is the fallback when a microphone or voice provider is unavailable.
            </p>
            <Button variant="blue" size="lg" onClick={() => void startInterview()} disabled={isPreparing}>
              {isPreparing ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  Preparing...
                </>
              ) : (
                'Start text interview'
              )}
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="p-6 rounded-[12px] border-2 border-[#a5ed6e] bg-[#f7fff0] space-y-2">
                <div className="text-[10px] font-extrabold text-[#58cc02] uppercase tracking-[0.053em]">
                  Question {Math.min(currentIndex + 1, questions.length)} of {questions.length}
                </div>
                <p className="text-base font-extrabold text-[#042c60] leading-snug">
                  {activePrompt || questions[Math.min(currentIndex, questions.length - 1)]}
                </p>
              </div>

              <label className="block space-y-2">
                <span className="text-[10px] font-extrabold text-[#777777] uppercase tracking-[0.053em]">
                  Your answer
                </span>
                <textarea
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  rows={6}
                  className="w-full rounded-[12px] border-2 border-[#e5e5e5] p-4 text-sm font-medium text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  placeholder="Type a specific, evidence-rich answer..."
                  disabled={isEvaluating || currentIndex >= questions.length}
                />
              </label>

              <Button
                variant="primary"
                size="md"
                onClick={() => void submitAnswer()}
                disabled={isEvaluating || currentIndex >= questions.length}
              >
                <Send className="w-4 h-4 mr-1.5" />
                {currentIndex >= questions.length - 1 ? 'Finish and evaluate' : 'Submit answer'}
              </Button>

              {isEvaluating && (
                <p role="status" aria-live="polite" className="text-xs font-bold text-[#1cb0f6] flex items-center space-x-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Evaluating the captured transcript...</span>
                </p>
              )}

              {portfolio && (
                <Button variant="secondary" size="md" onClick={() => setIsReviewOpen(true)}>
                  <Award className="w-4 h-4 mr-1.5" />
                  View evidence scorecard
                </Button>
              )}
            </div>

            <div className="lg:col-span-5 p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-3 max-h-[560px] overflow-y-auto">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                Transcript
              </h2>
              {transcript.map((message) => (
                <div key={message.id} className="space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    {message.role === 'assistant' ? 'Interviewer (AI)' : 'You'}
                  </div>
                  <p className="text-xs text-[#4b4b4b] font-medium leading-relaxed whitespace-pre-wrap">
                    {message.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {portfolio && (
        <SessionReviewDrawer
          isOpen={isReviewOpen}
          onClose={() => setIsReviewOpen(false)}
          portfolioData={portfolio}
          onCreateShareLink={async () => {
            if (!sessionId) return null;
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
            const res = await fetch(`/api/interviews/${sessionId}/share`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ guestToken: guestToken ?? undefined }),
            });
            const data = await res.json();
            return res.ok && typeof data.url === 'string' ? data.url : null;
          }}
        />
      )}
    </div>
  );
}

export default function TextInterviewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center font-bold text-sm text-[#042c60]">
          Loading text interview...
        </div>
      }
    >
      <TextInterviewContent />
    </Suspense>
  );
}
