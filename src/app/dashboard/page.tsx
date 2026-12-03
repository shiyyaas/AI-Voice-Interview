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
import { COMPANY_TEMPLATES, getCompanyTemplate } from '@/lib/interview/company-templates';
import { useAuth } from '@/context/AuthContext';
import {
  averageCompetency,
  averageDimensions,
  averageGuestCompetency,
  averageGuestDimensions,
  EMPTY_COMPETENCY,
  EMPTY_DIMENSION_AVERAGES,
  formatRelativeDate,
  guestRecordToPortfolio,
  historySessionToPortfolio,
  strongestAndWeakest,
  strongestAndWeakestDimensions,
  type HistorySession,
  type StoredGuestSession,
} from '@/lib/interview/history';
import { loadGuestSessions, removeGuestSession } from '@/lib/interview/guest-storage';
import { DIMENSION_NAMES, dimensionLabel, weightedOverallScore } from '@/lib/evaluation/dimensions';
import type { ExperienceLevel, InterviewType } from '@/lib/interview/types';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';

interface AnalyticsSummary {
  totalSessions: number;
  completedSessions: number;
  completionRate: number;
  schemaValidity: number;
  evidenceCoverage: number;
  latency?: { count: number; averageMs: number; medianMs: number; p95Ms: number };
}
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
  RotateCcw,
} from 'lucide-react';

export default function DashboardPage() {
  const { user, accessToken, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<'blueprints' | 'analytics'>('blueprints');
  const [selectedRole, setSelectedRole] = useState<string>(INTERVIEW_BLUEPRINTS[0].id);
  const [companyTemplateId, setCompanyTemplateId] = useState<string>('');
  const selectedBlueprint = INTERVIEW_BLUEPRINTS.find((role) => role.id === selectedRole) ?? INTERVIEW_BLUEPRINTS[0];
  const selectedCompanyTemplate = getCompanyTemplate(companyTemplateId);
  const effectiveRoleTitle = selectedCompanyTemplate?.roleTitle ?? selectedBlueprint.title;
  const effectiveSkills = selectedCompanyTemplate?.skills ?? selectedBlueprint.skills;
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(selectedBlueprint.experienceLevel);
  const [interviewType, setInterviewType] = useState<InterviewType>(selectedBlueprint.interviewType);
  const [durationMinutes, setDurationMinutes] = useState<number>(selectedBlueprint.duration);
  const [questionCount, setQuestionCount] = useState<number>(selectedBlueprint.questionCount);
  const [historySessions, setHistorySessions] = useState<HistorySession[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [guestRecords, setGuestRecords] = useState<StoredGuestSession[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedReviewSession, setSelectedReviewSession] = useState<PortfolioExportData | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    setGuestRecords(loadGuestSessions());
  }, []);

  useEffect(() => {
    if (!user || !accessToken) {
      setAnalyticsSummary(null);
      return;
    }
    let active = true;
    fetch('/api/analytics/summary', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && data.success) {
          if (active) setAnalyticsSummary(data as AnalyticsSummary);
        }
      })
      .catch(() => {
        if (active) setAnalyticsSummary(null);
      });
    return () => {
      active = false;
    };
  }, [user, accessToken]);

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

  const resumableSessions = useMemo(
    () =>
      user
        ? historySessions.filter((session) =>
            ['active', 'interrupted', 'connecting'].includes(session.status)
          )
        : [],
    [user, historySessions]
  );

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
  const aggregateDimensions = useMemo(
    () => (user ? averageDimensions(historySessions) : averageGuestDimensions(guestRecords)),
    [user, historySessions, guestRecords]
  );
  const hasDimensionData = DIMENSION_NAMES.some((name) => aggregateDimensions[name] > 0);
  const { strongest: strongestDimension, weakest: weakestDimension } =
    strongestAndWeakestDimensions(hasDimensionData ? aggregateDimensions : EMPTY_DIMENSION_AVERAGES);
  const strongestDisplay = hasDimensionData
    ? { label: strongestDimension.label, value: `${strongestDimension.score.toFixed(1)} / 5` }
    : { label: strongest.label, value: `${strongest.score}% proficiency` };
  const growthDisplay = hasDimensionData
    ? { label: weakestDimension.label, value: `${weakestDimension.score.toFixed(1)} / 5` }
    : { label: weakest.label, value: `${weakest.score}% proficiency` };
  const canonicalTrend = dataPoints.some((point) => typeof point.canonicalOverall === 'number');
  const canonicalPoints = dataPoints.filter((point) => typeof point.canonicalOverall === 'number');
  const averageCanonicalScore =
    canonicalPoints.length > 0
      ? canonicalPoints.reduce((total, point) => total + (point.canonicalOverall ?? 0), 0) /
        canonicalPoints.length
      : 0;
  const launchHref = `/interview/guest?blueprint=${selectedRole}&role=${encodeURIComponent(effectiveRoleTitle)}&skills=${encodeURIComponent(effectiveSkills.join(','))}&experience=${experienceLevel}&type=${interviewType}&duration=${durationMinutes}&questions=${questionCount}`;
  const textModeHref = `/interview/text?role=${encodeURIComponent(effectiveRoleTitle)}&skills=${encodeURIComponent(effectiveSkills.join(','))}&experience=${experienceLevel}&type=${interviewType}`;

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

  const localGuestMetrics = useMemo<AnalyticsSummary>(() => {
    const dimensions = guestRecords.flatMap((record) => record.evaluation?.dimensions ?? []);
    const valid = guestRecords.filter(
      (record) => (record.evaluation?.dimensions?.length ?? 0) === 5
    ).length;
    const evidence = dimensions.filter((dimension) => dimension.evidence?.trim()).length;
    return {
      totalSessions: guestRecords.length,
      completedSessions: guestRecords.length,
      completionRate: guestRecords.length > 0 ? 1 : 0,
      schemaValidity: guestRecords.length > 0 ? valid / guestRecords.length : 0,
      evidenceCoverage: dimensions.length > 0 ? evidence / dimensions.length : 0,
      latency: { count: 0, averageMs: 0, medianMs: 0, p95Ms: 0 },
    };
  }, [guestRecords]);
  const platformMetrics = user ? analyticsSummary : localGuestMetrics;
  const isLoading = authLoading || isHistoryLoading;

  const selectBlueprint = (roleId: string) => {
    const role = INTERVIEW_BLUEPRINTS.find((item) => item.id === roleId);
    setSelectedRole(roleId);
    setCompanyTemplateId('');
    if (role) {
      setExperienceLevel(role.experienceLevel);
      setInterviewType(role.interviewType);
      setDurationMinutes(role.duration);
      setQuestionCount(role.questionCount);
    }
  };

  const loadMoreHistory = async () => {
    if (!accessToken || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await fetch(`/api/interview/history?limit=100&offset=${historyOffset}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setHistorySessions((prev) => [...prev, ...(Array.isArray(data.sessions) ? data.sessions : [])]);
        setHistoryHasMore(Boolean(data.pagination?.hasMore));
        setHistoryOffset((prev) => prev + 100);
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const applyCompanyTemplate = (templateId: string) => {
    setCompanyTemplateId(templateId);
    const template = getCompanyTemplate(templateId);
    if (!template) return;
    setSelectedRole(template.blueprintId);
    setExperienceLevel(template.experienceLevel);
    setInterviewType(template.interviewType);
    setDurationMinutes(template.duration);
    setQuestionCount(template.questionCount);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar isGuest={!user} />

      <main id="main-content" className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        <div className="mb-8 p-6 rounded-[12px] bg-[#d7ffb8] border-2 border-[#a5ed6e] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-circle bg-[#58cc02]" />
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
            <Link href={launchHref}>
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

            <div className="p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4">
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                  Session Setup
                </h2>
                <p className="text-xs font-medium text-[#777777] mt-1">
                  Apply a company preset or fine-tune the interview before launching.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <label className="space-y-1 lg:col-span-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    Company preset
                  </span>
                  <select
                    value={companyTemplateId}
                    onChange={(event) => applyCompanyTemplate(event.target.value)}
                    className="w-full rounded-[12px] border-2 border-[#e5e5e5] bg-white px-3 py-2 text-xs font-bold text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  >
                    <option value="">Custom / role blueprint</option>
                    {COMPANY_TEMPLATES.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.company} — {template.roleTitle}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    Experience
                  </span>
                  <select
                    value={experienceLevel}
                    onChange={(event) => setExperienceLevel(event.target.value as ExperienceLevel)}
                    className="w-full rounded-[12px] border-2 border-[#e5e5e5] bg-white px-3 py-2 text-xs font-bold text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  >
                    {(['intern', 'junior', 'mid', 'senior', 'lead', 'executive'] as ExperienceLevel[]).map((level) => (
                      <option key={level} value={level}>{level}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    Interview type
                  </span>
                  <select
                    value={interviewType}
                    onChange={(event) => setInterviewType(event.target.value as InterviewType)}
                    className="w-full rounded-[12px] border-2 border-[#e5e5e5] bg-white px-3 py-2 text-xs font-bold text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  >
                    {(['technical', 'behavioral', 'system_design', 'mixed'] as InterviewType[]).map((type) => (
                      <option key={type} value={type}>{type.replace('_', ' ')}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    Duration
                  </span>
                  <select
                    value={durationMinutes}
                    onChange={(event) => setDurationMinutes(Number(event.target.value))}
                    className="w-full rounded-[12px] border-2 border-[#e5e5e5] bg-white px-3 py-2 text-xs font-bold text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  >
                    {[5, 10, 15, 20, 30, 45, 60].map((minutes) => (
                      <option key={minutes} value={minutes}>{minutes} min</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#777777]">
                    Questions
                  </span>
                  <select
                    value={questionCount}
                    onChange={(event) => setQuestionCount(Number(event.target.value))}
                    className="w-full rounded-[12px] border-2 border-[#e5e5e5] bg-white px-3 py-2 text-xs font-bold text-[#042c60] focus:border-[#1cb0f6] focus:outline-none"
                  >
                    {[3, 5, 6, 7, 8, 9, 10].map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-xs font-bold text-[#042c60]">
                {effectiveRoleTitle} • {experienceLevel} • {interviewType} • {durationMinutes} min • {questionCount} questions
              </p>
              {selectedCompanyTemplate && (
                <p className="text-xs font-medium text-[#777777]">
                  {selectedCompanyTemplate.description} Focus: {selectedCompanyTemplate.focusAreas.join(', ')}.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {INTERVIEW_BLUEPRINTS.map((role) => {
                const isSelected = selectedRole === role.id;
                return (
                  <div
                    key={role.id}
                    onClick={() => selectBlueprint(role.id)}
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

              <Link href={launchHref} className="w-full sm:w-auto">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Completion Rate
                </div>
                <div className="text-2xl font-extrabold text-[#042c60]">
                  {platformMetrics ? `${Math.round(platformMetrics.completionRate * 100)}%` : '—'}
                </div>
                <div className="text-[11px] text-[#58cc02] font-bold">
                  {platformMetrics
                    ? `${platformMetrics.completedSessions} of ${platformMetrics.totalSessions} sessions`
                    : 'Sign in to load platform metrics'}
                </div>
              </div>
              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Schema Validity
                </div>
                <div className="text-2xl font-extrabold text-[#042c60]">
                  {platformMetrics ? `${Math.round(platformMetrics.schemaValidity * 100)}%` : '—'}
                </div>
                <div className="text-[11px] text-[#1cb0f6] font-bold">
                  Five canonical dimensions present
                </div>
              </div>
              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Evidence Coverage
                </div>
                <div className="text-2xl font-extrabold text-[#042c60]">
                  {platformMetrics ? `${Math.round(platformMetrics.evidenceCoverage * 100)}%` : '—'}
                </div>
                <div className="text-[11px] text-[#ff9600] font-bold">
                  Dimensions with a verbatim quote
                </div>
              </div>
              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Avg Time to First Audio
                </div>
                <div className="text-2xl font-extrabold text-[#042c60]">
                  {platformMetrics?.latency && platformMetrics.latency.count > 0
                    ? `${(platformMetrics.latency.averageMs / 1000).toFixed(2)}s`
                    : '—'}
                </div>
                <div className="text-[11px] text-[#777777] font-bold">
                  {platformMetrics?.latency && platformMetrics.latency.count > 0
                    ? `${platformMetrics.latency.count} samples`
                    : 'No voice latency samples yet'}
                </div>
              </div>
            </div>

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
                  {isLoading || !hasSessions
                    ? '—'
                    : canonicalTrend
                      ? `${averageCanonicalScore.toFixed(1)} / 5`
                      : `${averageScore}%`}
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
                  {hasSessions ? strongestDisplay.label : '—'}
                </div>
                <div className="text-[11px] text-[#1cb0f6] font-bold">
                  {hasSessions ? strongestDisplay.value : 'Complete a session to see this'}
                </div>
              </div>

              <div className="p-5 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-1">
                <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Target Growth Area
                </div>
                <div className="text-xl font-extrabold text-[#042c60] truncate">
                  {hasSessions ? growthDisplay.label : '—'}
                </div>
                <div className="text-[11px] text-[#ff9600] font-bold">
                  {hasSessions ? growthDisplay.value : 'Complete a session to see this'}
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
              ) : dataPoints.length === 0 && resumableSessions.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-extrabold text-[#042c60] uppercase tracking-[0.053em]">
                    No sessions recorded yet
                  </p>
                  <p className="text-xs text-[#777777]">
                    Complete a mock interview to populate your ledger and export a portfolio.
                  </p>
                  <Link href={launchHref} className="inline-block pt-2">
                    <Button variant="primary" size="sm">
                      Start your first session
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y-2 border-[#e5e5e5]">
                  {resumableSessions.length > 0 && (
                    <div className="py-4 space-y-3">
                      <div className="flex items-center space-x-2 text-[#1cb0f6]">
                        <RotateCcw className="w-4 h-4" />
                        <h4 className="text-xs font-extrabold uppercase tracking-[0.053em]">
                          Resume interrupted sessions
                        </h4>
                      </div>
                      {resumableSessions.map((session) => (
                        <div
                          key={`resume-${session.id}`}
                          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-[12px] border-2 border-[#1cb0f6] bg-[#f0f9ff] p-3"
                        >
                          <div>
                            <div className="text-sm font-extrabold text-[#042c60]">{session.roleTitle}</div>
                            <div className="text-xs font-medium text-[#777777]">
                              {session.status} • started {formatRelativeDate(session.startedAt ?? session.createdAt)}
                            </div>
                          </div>
                          <Link
                            href={`/interview/guest?resumeSession=${session.id}&role=${encodeURIComponent(session.roleTitle)}&type=technical`}
                          >
                            <Button variant="blue" size="sm">
                              <RotateCcw className="w-3.5 h-3.5 mr-1" />
                              Resume
                            </Button>
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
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
                            Score {session.canonicalOverall?.toFixed(1) ?? session.overallScore}
                            {session.canonicalOverall ? ' / 5' : '%'}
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
          onDelete={async () => {
            const sessionId = selectedReviewSession.sessionId;
            if (user && accessToken) {
              const res = await fetch(`/api/interviews/${sessionId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              if (!res.ok) return;
              setHistorySessions((prev) => prev.filter((session) => session.id !== sessionId));
            } else {
              removeGuestSession(sessionId);
              setGuestRecords(loadGuestSessions());
            }
            setSelectedReviewSession(null);
          }}
          onCreateShareLink={
            user && accessToken
              ? async () => {
                  const res = await fetch(`/api/interviews/${selectedReviewSession.sessionId}/share`, {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${accessToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({}),
                  });
                  const data = await res.json();
                  return res.ok && typeof data.url === 'string' ? data.url : null;
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
