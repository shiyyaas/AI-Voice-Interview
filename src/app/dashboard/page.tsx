'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/ui/Navbar';
import { Button } from '@/components/ui/Button';
import {
  ScoreProgressionChart,
  type ScoreDataPoint,
} from '@/components/analytics/ScoreProgressionChart';
import { CompetencyRadarChart } from '@/components/analytics/CompetencyRadarChart';
import { SessionReviewDrawer } from '@/components/interview/SessionReviewDrawer';
import { Tooltip } from '@/components/ui/Tooltip';
import { INTERVIEW_BLUEPRINTS } from '@/lib/interview/blueprints';
import { useAuth } from '@/context/AuthContext';
import {
  averageCompetency,
  averageGuestCompetency,
  EMPTY_COMPETENCY,
  formatRelativeDate,
  guestRecordToPortfolio,
  historySessionToPortfolio,
  strongestAndWeakest,
  type HistorySession,
  type StoredGuestSession,
} from '@/lib/interview/history';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';
import {
  Clock,
  Sparkles,
  ChevronRight,
  CheckCircle2,
  TrendingUp,
  Award,
  Layers,
  BarChart3,
  BookOpen,
  AlertCircle,
  Loader2,
  LogIn,
} from 'lucide-react';

export default function DashboardPage() {
  const { user, accessToken, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<'blueprints' | 'analytics'>('blueprints');
  const [selectedRole, setSelectedRole] = useState<string>(INTERVIEW_BLUEPRINTS[0].id);
  const [historySessions, setHistorySessions] = useState<HistorySession[]>([]);
  const [guestRecords, setGuestRecords] = useState<StoredGuestSession[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedReviewSession, setSelectedReviewSession] = useState<PortfolioExportData | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem('vocalprep_guest_sessions');
      const parsed = stored ? JSON.parse(stored) : [];
      if (Array.isArray(parsed)) {
        setGuestRecords(parsed);
      }
    } catch {
      // ignore malformed local history
    }
  }, []);

  useEffect(() => {
    if (!user || !accessToken) {
      setHistorySessions([]);
      setHistoryError(null);
      return;
    }

    let active = true;
    setIsHistoryLoading(true);
    setHistoryError(null);

    fetch('/api/interview/history', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Could not load interview history.');
        }
        if (active) setHistorySessions(Array.isArray(data.sessions) ? data.sessions : []);
      })
      .catch((error: unknown) => {
        if (active) {
          setHistoryError(error instanceof Error ? error.message : 'Could not load interview history.');
        }
      })
      .finally(() => {
        if (active) setIsHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, accessToken]);

  const dataPoints = useMemo<ScoreDataPoint[]>(() => {
    if (user) {
      return historySessions
        .filter((session) => session.feedback)
        .map((session) => ({
          id: session.id,
          sessionId: session.id,
          date: formatRelativeDate(session.createdAt),
          roleTitle: session.roleTitle,
          overallScore: session.feedback!.overallScore,
          technicalScore: session.feedback!.technicalScore,
          communicationScore: session.feedback!.communicationScore,
        }));
    }

    return guestRecords.map((record) => {
      const sessionId = record.sessionId || record.id || 'unknown-session';
      return {
        id: sessionId,
        sessionId,
        date: formatRelativeDate(record.date),
        roleTitle: record.roleTitle,
        overallScore: record.overallScore,
        technicalScore: record.technicalScore,
        communicationScore: record.communicationScore,
      };
    });
  }, [user, historySessions, guestRecords]);

  const chartData = useMemo(() => [...dataPoints].reverse(), [dataPoints]);
  const aggregateCompetency = useMemo(
    () => (user ? averageCompetency(historySessions) : averageGuestCompetency(guestRecords)),
    [user, historySessions, guestRecords]
  );
  const hasSessions = dataPoints.length > 0;
  const averageScore = hasSessions
    ? Math.round(dataPoints.reduce((acc, point) => acc + point.overallScore, 0) / dataPoints.length)
    : 0;
  const { strongest, weakest } = strongestAndWeakest(
    hasSessions ? aggregateCompetency : EMPTY_COMPETENCY
  );

  const openReview = (point: ScoreDataPoint) => {
    if (user) {
      const session = historySessions.find((item) => item.id === point.sessionId);
      if (session) {
        setSelectedReviewSession(historySessionToPortfolio(session));
        setIsReviewOpen(true);
      }
      return;
    }

    const record = guestRecords.find(
      (item) => item.sessionId === point.sessionId || item.id === point.sessionId
    );
    if (record) {
      setSelectedReviewSession(guestRecordToPortfolio(record));
      setIsReviewOpen(true);
    }
  };

  const isLoading = authLoading || isHistoryLoading;

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar isGuest={!user} />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        <div className="mb-8 p-6 rounded-[12px] bg-[#d7ffb8] border-2 border-[#a5ed6e] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#58cc02]" />
              <h2 className="font-extrabold text-lg text-[#042c60] uppercase tracking-[0.053em]">
                {user ? 'Account History Active' : 'Guest Mode Ready'}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#4b4b4b] font-medium">
              {user
                ? `Signed in as ${user.email}. Your sessions are saved to your account and protected by row-level security.`
                : 'Sessions are saved on this device only. Sign in to keep your history across devices.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <Link href="/login">
                <Button size="md" variant="secondary">
                  <LogIn className="w-4 h-4 mr-1.5" />
                  Sign in
                </Button>
              </Link>
            )}
            <Link href={`/interview/guest?blueprint=${selectedRole}`}>
              <Button size="md" variant="primary">
                Launch Instant Session
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 mb-8 border-b-2 border-[#e5e5e5] pb-4">
          <button
            onClick={() => setActiveTab('blueprints')}
            className={`px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.053em] rounded-[12px] transition-all flex items-center space-x-2 border-2 ${
              activeTab === 'blueprints'
                ? 'bg-[#58cc02] text-white border-[#46a302] border-b-[4px]'
                : 'bg-white text-[#777777] border-[#e5e5e5] hover:border-[#3c3c3c]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Interview Tracks & Blueprints</span>
          </button>

          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.053em] rounded-[12px] transition-all flex items-center space-x-2 border-2 ${
              activeTab === 'analytics'
                ? 'bg-[#58cc02] text-white border-[#46a302] border-b-[4px]'
                : 'bg-white text-[#777777] border-[#e5e5e5] hover:border-[#3c3c3c]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Progress Tracking & Analytics</span>
          </button>
        </div>

        {activeTab === 'blueprints' && (
          <div className="space-y-8 animate-in fade-in duration-150">
            <div>
              <h1 className="text-3xl font-extrabold text-[#042c60] tracking-tight">
                Interview Blueprints & Tracks
              </h1>
              <p className="text-sm text-[#777777] font-medium mt-1">
                Select a specialized AI interviewer blueprint to configure your real-time voice session.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {INTERVIEW_BLUEPRINTS.map((role) => {
                const isSelected = selectedRole === role.id;
                return (
                  <div
                    key={role.id}
                    onClick={() => setSelectedRole(role.id)}
                    className={`cursor-pointer p-6 rounded-[12px] border-2 transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'border-[#58cc02] bg-[#f7fff0] border-b-[4px] border-b-[#46a302]'
                        : 'border-[#e5e5e5] bg-white hover:border-[#1cb0f6]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold uppercase tracking-[0.053em] px-2.5 py-1 rounded-[12px] bg-white border border-[#e5e5e5] text-[#042c60]">
                          {role.level}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="w-5 h-5 text-[#58cc02]" />
                        )}
                      </div>

                      <h3 className="font-extrabold text-lg text-[#042c60] mb-2 leading-snug">
                        {role.title}
                      </h3>
                      <p className="text-xs text-[#4b4b4b] mb-4 leading-relaxed">
                        {role.description}
                      </p>
                    </div>

                    <div className="space-y-4 pt-4 border-t border-[#e5e5e5]">
                      <div className="flex flex-wrap gap-1.5">
                        {role.skills.map((skill) => (
                          <span
                            key={skill}
                            className="text-[11px] font-bold px-2 py-0.5 rounded-[12px] bg-white border border-[#e5e5e5] text-[#777777]"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center justify-between text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                        <div className="flex items-center space-x-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{role.duration} min</span>
                        </div>
                        <span>{role.type}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-8 rounded-[12px] border-2 border-[#1cb0f6] bg-[#f0f9ff] flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="space-y-1 text-center sm:text-left">
                <h3 className="text-xl font-extrabold text-[#042c60]">
                  Ready to test your voice readiness?
                </h3>
                <p className="text-xs sm:text-sm text-[#4b4b4b]">
                  Your browser will request native microphone permissions before initializing the Vapi WebRTC session.
                </p>
              </div>

              <Link href={`/interview/guest?blueprint=${selectedRole}`} className="w-full sm:w-auto">
                <Button size="lg" variant="blue" className="w-full sm:w-auto">
                  Start Voice Session
                </Button>
              </Link>
            </div>
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="space-y-8 animate-in fade-in duration-150">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-extrabold text-[#042c60] tracking-tight">
                  Longitudinal Performance Analytics
                </h1>
                <p className="text-sm text-[#777777] font-medium mt-1">
                  Track your overall score progression, multi-axis competency matrices, and historical session portfolios.
                </p>
              </div>

              <Tooltip content="All metrics computed via Gemini 2.5 Flash evaluation">
                <div className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-[12px] bg-[#f7fff0] border-2 border-[#a5ed6e] text-xs font-bold text-[#042c60] uppercase tracking-[0.053em] cursor-help">
                  <Sparkles className="w-3.5 h-3.5 text-[#58cc02]" />
                  <span>AI Evaluator Active</span>
                </div>
              </Tooltip>
            </div>

            {historyError && (
              <div className="p-4 rounded-[12px] border-2 border-[#ff4b4b] bg-[#fff0f0] text-xs font-bold text-[#b30000] flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{historyError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Total Sessions
                </div>
                <div className="text-3xl font-extrabold text-[#042c60]">
                  {isLoading ? '—' : dataPoints.length}
                </div>
                <div className="text-[11px] text-[#58cc02] font-bold">
                  {user ? 'Saved to your account' : 'Saved on this device'}
                </div>
              </div>

              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Average Score
                </div>
                <div className="text-3xl font-extrabold text-[#042c60]">
                  {isLoading || !hasSessions ? '—' : `${averageScore}%`}
                </div>
                <div className="text-[11px] text-[#58cc02] font-bold">
                  {hasSessions ? 'Across completed sessions' : 'No completed sessions yet'}
                </div>
              </div>

              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Strongest Dimension
                </div>
                <div className="text-xl font-extrabold text-[#042c60] truncate">
                  {hasSessions ? strongest.label : '—'}
                </div>
                <div className="text-[11px] text-[#1cb0f6] font-bold">
                  {hasSessions ? `${strongest.score}% proficiency` : 'Complete a session to see this'}
                </div>
              </div>

              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Target Growth Area
                </div>
                <div className="text-xl font-extrabold text-[#042c60] truncate">
                  {hasSessions ? weakest.label : '—'}
                </div>
                <div className="text-[11px] text-[#ff9600] font-bold">
                  {hasSessions ? `${weakest.score}% proficiency` : 'Complete a session to see this'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4">
                <div className="flex items-center justify-between border-b-2 border-[#e5e5e5] pb-3">
                  <div className="flex items-center space-x-2">
                    <TrendingUp className="w-5 h-5 text-[#58cc02]" />
                    <h2 className="text-sm font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                      Score Progression Over Time
                    </h2>
                  </div>
                  <span className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                    Overall Score (0-100)
                  </span>
                </div>

                {isLoading ? (
                  <div className="flex items-center justify-center" style={{ minHeight: 260 }}>
                    <Loader2 className="w-6 h-6 animate-spin text-[#58cc02]" />
                  </div>
                ) : (
                  <ScoreProgressionChart data={chartData} height={260} />
                )}
              </div>

              <div className="lg:col-span-5 p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4">
                <div className="flex items-center justify-between border-b-2 border-[#e5e5e5] pb-3">
                  <div className="flex items-center space-x-2">
                    <Award className="w-5 h-5 text-[#1cb0f6]" />
                    <h2 className="text-sm font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                      Competency Radar Matrix
                    </h2>
                  </div>
                  <span className="text-xs font-bold text-[#1cb0f6] uppercase tracking-[0.053em]">
                    Sub-metrics
                  </span>
                </div>

                <CompetencyRadarChart metrics={aggregateCompetency} size={280} />
              </div>
            </div>

            <div className="p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4">
              <div className="flex items-center justify-between border-b-2 border-[#e5e5e5] pb-3">
                <h3 className="text-sm font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                  Session Ledger & Portfolio Exports
                </h3>
                <span className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  {user ? 'RLS Protected' : 'Local device history'}
                </span>
              </div>

              {isLoading ? (
                <div className="py-8 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[#58cc02]" />
                </div>
              ) : dataPoints.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-extrabold text-[#042c60] uppercase tracking-[0.053em]">
                    No sessions recorded yet
                  </p>
                  <p className="text-xs text-[#777777]">
                    Complete a mock interview to populate your ledger and export a portfolio.
                  </p>
                  <Link href={`/interview/guest?blueprint=${selectedRole}`} className="inline-block pt-2">
                    <Button variant="primary" size="sm">
                      Start your first session
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y-2 border-[#e5e5e5]">
                  {dataPoints.map((session) => (
                    <div
                      key={session.id}
                      className="py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-extrabold text-[#042c60] text-sm">
                            {session.roleTitle}
                          </span>
                          <span className="px-2 py-0.5 rounded-[12px] bg-[#d7ffb8] border border-[#a5ed6e] text-[10px] font-bold text-[#042c60] uppercase">
                            Score {session.overallScore}%
                          </span>
                        </div>
                        <div className="text-xs text-[#777777] font-medium">
                          Completed {session.date} • Session ID: {session.sessionId.slice(0, 8)}...
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 w-full sm:w-auto">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openReview(session)}
                          className="w-full sm:w-auto"
                        >
                          <BookOpen className="w-3.5 h-3.5 mr-1" />
                          View Review & Export
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {selectedReviewSession && (
        <SessionReviewDrawer
          isOpen={isReviewOpen}
          onClose={() => setIsReviewOpen(false)}
          portfolioData={selectedReviewSession}
        />
      )}
    </div>
  );
}
