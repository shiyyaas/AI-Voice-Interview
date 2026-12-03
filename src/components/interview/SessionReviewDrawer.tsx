'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CompetencyRadarChart } from '@/components/analytics/CompetencyRadarChart';
import {
  generateSessionPortfolioMarkdown,
  downloadMarkdownFile,
  type PortfolioExportData,
} from '@/lib/export/session-portfolio';
import { exportSessionScorecardPdf } from '@/lib/export/pdf-scorecard';
import { dimensionLabel, weightedOverallScore, type DimensionName } from '@/lib/evaluation/dimensions';
import { analyzeDelivery } from '@/lib/evaluation/delivery';
import {
  X,
  Download,
  Printer,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Award,
  Sparkles,
  Quote,
  MessageSquare,
  Gauge,
  Share2,
  Copy,
  Trash2,
} from 'lucide-react';

interface SessionReviewDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  portfolioData: PortfolioExportData;
  onCreateShareLink?: () => Promise<string | null>;
  onDelete?: () => Promise<void>;
}

export function SessionReviewDrawer({
  isOpen,
  onClose,
  portfolioData,
  onCreateShareLink,
  onDelete,
}: SessionReviewDrawerProps) {
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDownloadMarkdown = () => {
    const markdown = generateSessionPortfolioMarkdown(portfolioData);
    const filename = `interview-portfolio-${portfolioData.sessionId.slice(0, 8)}.md`;
    downloadMarkdownFile(filename, markdown);
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 2500);
  };

  const handleDownloadPdf = () => {
    void exportSessionScorecardPdf(portfolioData);
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleShare = async () => {
    if (!onCreateShareLink || isSharing) return;
    setIsSharing(true);
    setShareError(null);
    try {
      const url = await onCreateShareLink();
      if (!url) {
        setShareError('This session is not saved yet, so it cannot be shared.');
        return;
      }
      setShareUrl(url);
    } catch {
      setShareError('Could not create a share link.');
    } finally {
      setIsSharing(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || isDeleting) return;
    if (typeof window !== 'undefined' && !window.confirm('Delete this interview and its feedback?')) {
      return;
    }
    setIsDeleting(true);
    try {
      await onDelete();
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyShare = async () => {
    if (!shareUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const evalData = portfolioData.evaluation;
  const dimensions = evalData.dimensions ?? [];
  const hasCanonical = dimensions.length === 5;
  const canonicalOverall = hasCanonical
    ? evalData.canonical_overall_score ??
      weightedOverallScore(
        Object.fromEntries(dimensions.map((dimension) => [dimension.name, dimension.score])) as Partial<
          Record<DimensionName, number>
        >,
        evalData.interview_type ?? 'technical'
      )
    : null;
  const improvements = evalData.improvements ?? evalData.weaknesses;
  const transcript = portfolioData.transcript;
  const delivery = analyzeDelivery(transcript, portfolioData.durationSeconds);

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-none flex justify-end animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-drawer-title"
    >
      <div className="w-full max-w-2xl bg-white h-full border-l-4 border-[#042c60] flex flex-col shadow-none overflow-y-auto">
        <div className="p-6 border-b-2 border-[#e5e5e5] bg-[#ffffff] sticky top-0 z-10 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-[12px] bg-[#d7ffb8] border-2 border-[#a5ed6e] flex items-center justify-center text-[#58cc02]">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-[#777777] uppercase tracking-[0.053em]">
                Session Portfolio Review
              </div>
              <h2 id="review-drawer-title" className="text-xl font-extrabold text-[#042c60]">
                {portfolioData.roleTitle}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-[12px] border-2 border-[#e5e5e5] hover:border-[#3c3c3c] flex items-center justify-center text-[#4b4b4b] transition-all"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8 flex-1">
          <div className="p-6 rounded-[12px] bg-[#f7fff0] border-2 border-[#a5ed6e] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-xs font-extrabold text-[#58cc02] uppercase tracking-[0.053em]">
                {hasCanonical ? 'Weighted Overall' : 'Legacy Overall Score'}
              </span>
              <div className="text-4xl font-extrabold text-[#042c60]">
                {hasCanonical ? canonicalOverall?.toFixed(1) : evalData.overall_score}
                <span className="text-lg text-[#777777]">
                  {hasCanonical ? ' / 5' : ' / 100'}
                </span>
              </div>
              {hasCanonical && (
                <p className="text-[10px] font-bold text-[#777777] uppercase tracking-[0.053em]">
                  Confidence is an estimate, not a psychological assessment.
                </p>
              )}
            </div>

            {hasCanonical ? (
              <div className="grid grid-cols-2 gap-2">
                {dimensions.map((dimension) => (
                  <div
                    key={dimension.name}
                    className="text-center px-3 py-2 rounded-[12px] bg-white border-2 border-[#e5e5e5]"
                  >
                    <div className="text-[10px] font-bold text-[#777777] uppercase">
                      {dimensionLabel(dimension.name)}
                    </div>
                    <div className="text-base font-extrabold text-[#042c60]">
                      {dimension.score} / 5
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center space-x-3">
                <div className="text-center px-4 py-2 rounded-[12px] bg-white border-2 border-[#e5e5e5]">
                  <div className="text-[10px] font-bold text-[#777777] uppercase">Technical</div>
                  <div className="text-base font-extrabold text-[#042c60]">{evalData.technical_score}%</div>
                </div>
                <div className="text-center px-4 py-2 rounded-[12px] bg-white border-2 border-[#e5e5e5]">
                  <div className="text-[10px] font-bold text-[#777777] uppercase">Fluency</div>
                  <div className="text-base font-extrabold text-[#042c60]">{evalData.communication_score}%</div>
                </div>
                <div className="text-center px-4 py-2 rounded-[12px] bg-white border-2 border-[#e5e5e5]">
                  <div className="text-[10px] font-bold text-[#777777] uppercase">Confidence (est.)</div>
                  <div className="text-base font-extrabold text-[#042c60]">{evalData.confidence_score}%</div>
                </div>
              </div>
            )}
          </div>

          {hasCanonical && (
            <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-4">
              <div className="flex items-center justify-between border-b-2 border-[#e5e5e5] pb-3">
                <h3 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                  Evidence Scorecard
                </h3>
                <span className="text-[11px] font-bold text-[#58cc02] uppercase tracking-[0.053em]">
                  {dimensions.length} dimensions
                </span>
              </div>

              <div className="space-y-4">
                {dimensions.map((dimension) => (
                  <div key={dimension.name} className="rounded-[12px] border-2 border-[#e5e5e5] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                        {dimensionLabel(dimension.name)}
                      </span>
                      <span className="text-sm font-extrabold text-[#58cc02]">{dimension.score} / 5</span>
                    </div>
                    <p className="text-xs text-[#4b4b4b] font-medium leading-relaxed">
                      {dimension.justification}
                    </p>
                    <blockquote className="flex items-start space-x-2 rounded-[12px] bg-[#f7fff0] border border-[#a5ed6e] p-3">
                      <Quote className="w-3.5 h-3.5 text-[#58cc02] shrink-0 mt-0.5" />
                      <span className="text-xs text-[#042c60] font-medium italic">{dimension.evidence}</span>
                    </blockquote>
                    <p className="text-[11px] text-[#1cb0f6] font-bold">
                      Next step: {dimension.improvement}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {delivery.available && (
            <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-4">
              <div className="flex items-center space-x-2 text-[#042c60]">
                <Gauge className="w-4 h-4 text-[#58cc02]" />
                <h3 className="text-xs font-extrabold uppercase tracking-[0.053em]">
                  Delivery Metrics
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-[12px] border-2 border-[#e5e5e5] p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-[#777777]">Words / min</div>
                  <div className="text-base font-extrabold text-[#042c60]">{delivery.wordsPerMinute ?? '—'}</div>
                </div>
                <div className="rounded-[12px] border-2 border-[#e5e5e5] p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-[#777777]">Fillers</div>
                  <div className="text-base font-extrabold text-[#042c60]">{delivery.fillerCount}</div>
                  <div className="text-[10px] text-[#777777]">{delivery.fillerRatePer100Words} / 100 words</div>
                </div>
                <div className="rounded-[12px] border-2 border-[#e5e5e5] p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-[#777777]">Longest gap</div>
                  <div className="text-base font-extrabold text-[#042c60]">
                    {delivery.longestGapSeconds !== null ? `${delivery.longestGapSeconds}s` : '—'}
                  </div>
                </div>
                <div className="rounded-[12px] border-2 border-[#e5e5e5] p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-[#777777]">Words</div>
                  <div className="text-base font-extrabold text-[#042c60]">{delivery.wordCount}</div>
                </div>
              </div>
              {delivery.fillerWords.length > 0 && (
                <p className="text-[11px] font-bold text-[#777777]">
                  Most frequent: {delivery.fillerWords.slice(0, 3).map((item) => `${item.word} (${item.count})`).join(', ')}
                </p>
              )}
            </div>
          )}

          <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-4">
            <div className="flex items-center justify-between border-b-2 border-[#e5e5e5] pb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                Competency Radar Matrix
              </h3>
              <span className="text-[11px] font-bold text-[#58cc02] uppercase tracking-[0.053em]">
                5 Dimensions
              </span>
            </div>
            <CompetencyRadarChart metrics={evalData.competency_scores} size={300} />
          </div>

          <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60] flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-[#58cc02]" />
              <span>Evaluator Critique</span>
            </h3>
            <p className="text-sm text-[#4b4b4b] leading-relaxed font-medium">
              {evalData.key_takeaways}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border-2 border-[#a5ed6e] bg-[#f7fff0] rounded-[12px] p-5 space-y-3">
              <div className="flex items-center space-x-2 text-[#58cc02]">
                <CheckCircle2 className="w-4 h-4" />
                <h4 className="text-xs font-extrabold uppercase tracking-[0.053em]">Key Strengths</h4>
              </div>
              <ul className="space-y-2 text-xs text-[#042c60] font-medium">
                {evalData.strengths.map((strength, index) => (
                  <li key={index} className="flex items-start space-x-1.5">
                    <span className="text-[#58cc02] font-bold">•</span>
                    <span>{strength}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-2 border-[#1cb0f6] bg-[#f0f9ff] rounded-[12px] p-5 space-y-3">
              <div className="flex items-center space-x-2 text-[#1cb0f6]">
                <AlertCircle className="w-4 h-4" />
                <h4 className="text-xs font-extrabold uppercase tracking-[0.053em]">Priority Improvements</h4>
              </div>
              <ul className="space-y-2 text-xs text-[#042c60] font-medium">
                {improvements.map((improvement, index) => (
                  <li key={index} className="flex items-start space-x-1.5">
                    <span className="text-[#1cb0f6] font-bold">•</span>
                    <span>{improvement}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-4">
            <div className="flex items-center space-x-2 text-[#042c60]">
              <BookOpen className="w-4 h-4 text-[#58cc02]" />
              <h3 className="text-xs font-extrabold uppercase tracking-[0.053em]">Targeted Practice Drills</h3>
            </div>
            <div className="space-y-2.5">
              {evalData.suggested_exercises.map((exercise, index) => (
                <div
                  key={index}
                  className="p-3.5 rounded-[12px] bg-white border-2 border-[#e5e5e5] hover:border-[#a5ed6e] transition-all text-xs text-[#4b4b4b] font-medium flex items-start space-x-2"
                >
                  <span className="font-extrabold text-[#58cc02] shrink-0">{index + 1}.</span>
                  <span>{exercise}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-2 border-[#e5e5e5] rounded-[12px] p-6 bg-white space-y-4">
            <div className="flex items-center space-x-2 text-[#042c60]">
              <MessageSquare className="w-4 h-4 text-[#1cb0f6]" />
              <h3 className="text-xs font-extrabold uppercase tracking-[0.053em]">Transcript</h3>
            </div>
            {Array.isArray(transcript) ? (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {transcript.map((message) => (
                  <div key={message.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                        {message.role === 'assistant' ? 'Interviewer (AI)' : 'Candidate'}
                      </span>
                      {Number.isFinite(message.timestamp) && (
                        <span className="text-[10px] text-[#777777]">
                          {new Date(message.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4b4b4b] font-medium leading-relaxed whitespace-pre-wrap">
                      {message.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#4b4b4b] font-medium leading-relaxed whitespace-pre-wrap">
                {transcript}
              </p>
            )}
          </div>
        </div>

        <div className="p-6 border-t-2 border-[#e5e5e5] bg-white sticky bottom-0 flex flex-col gap-3">
          {(shareUrl || shareError) && (
            <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {shareUrl ? (
                <>
                  <input
                    readOnly
                    value={shareUrl}
                    aria-label="Shareable scorecard link"
                    className="flex-1 rounded-[12px] border-2 border-[#e5e5e5] px-3 py-2 text-xs font-medium text-[#042c60]"
                  />
                  <Button variant="blue" size="sm" onClick={() => void handleCopyShare()} aria-live="polite">
                    <Copy className="w-4 h-4 mr-1.5" />
                    {copied ? 'Copied!' : 'Copy link'}
                  </Button>
                </>
              ) : (
                <p role="alert" className="text-xs font-bold text-[#d93838]">{shareError}</p>
              )}
            </div>
          )}
          <div className="w-full flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" onClick={handleDownloadMarkdown} className="flex-1 sm:flex-initial">
              <Download className="w-4 h-4 mr-1.5" />
              {downloadSuccess ? 'Downloaded!' : 'Export Portfolio (.md)'}
            </Button>

            <Button variant="secondary" size="md" onClick={handleDownloadPdf} className="flex-1 sm:flex-initial">
              <Download className="w-4 h-4 mr-1.5" />
              Scorecard PDF
            </Button>

            <Button variant="secondary" size="md" onClick={handlePrint} className="flex-1 sm:flex-initial">
              <Printer className="w-4 h-4 mr-1.5" />
              Print Portfolio
            </Button>

            {onCreateShareLink && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => void handleShare()}
                disabled={isSharing}
                className="flex-1 sm:flex-initial"
              >
                <Share2 className="w-4 h-4 mr-1.5" />
                {isSharing ? 'Creating...' : 'Share result'}
              </Button>
            )}

            {onDelete && (
              <Button
                variant="ghost"
                size="md"
                onClick={() => void handleDelete()}
                disabled={isDeleting}
                className="flex-1 sm:flex-initial text-[#d93838] border-[#ff4b4b]"
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                {isDeleting ? 'Deleting...' : 'Delete session'}
              </Button>
            )}
          </div>

          <Button variant="ghost" size="md" onClick={onClose} className="w-full sm:w-auto self-end">
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
