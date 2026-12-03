import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { verifyShareToken } from '@/lib/share/share-token';
import { extractDimensions } from '@/lib/interview/history';
import { dimensionLabel, weightedOverallScore, type DimensionName } from '@/lib/evaluation/dimensions';
import type { InterviewType } from '@/lib/interview/types';

export const dynamic = 'force-dynamic';

interface SharePageProps {
  params: { token: string };
}

export default async function SharedScorecardPage({ params }: SharePageProps) {
  const verification = verifyShareToken(params.token);
  if (!verification.ok) {
    return (
      <main className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-lg p-8 rounded-[12px] border-2 border-[#ff4b4b] bg-[#fff0f0] text-center">
          <h1 className="text-xl font-extrabold text-[#042c60]">This share link is unavailable</h1>
          <p className="text-sm text-[#4b4b4b] mt-2">{verification.error}</p>
          <Link href="/" className="inline-block mt-5 text-sm font-bold text-[#1cb0f6]">
            Go to InterviewLoop
          </Link>
        </div>
      </main>
    );
  }

  try {
    const supabase = getSupabaseServerClient();
    const { data: session } = await supabase
      .from('interview_sessions')
      .select('id, config_id, session_status, created_at, duration_seconds')
      .eq('id', verification.sessionId)
      .maybeSingle();

    if (!session || session.session_status !== 'completed') {
      return (
        <main className="min-h-screen bg-white flex items-center justify-center p-6">
          <p className="text-sm font-bold text-[#042c60]">This interview is not available for sharing.</p>
        </main>
      );
    }

    const [{ data: config }, { data: feedback }] = await Promise.all([
      session.config_id
        ? supabase
            .from('interview_configs')
            .select('role_title, interview_type')
            .eq('id', session.config_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('interview_feedback')
        .select('*')
        .eq('session_id', session.id)
        .maybeSingle(),
    ]);

    if (!feedback) {
      return (
        <main className="min-h-screen bg-white flex items-center justify-center p-6">
          <p className="text-sm font-bold text-[#042c60]">This interview has no published scorecard yet.</p>
        </main>
      );
    }

    const dimensions = extractDimensions(feedback.dimensions);
    const interviewType = (config?.interview_type ?? feedback.interview_type ?? 'technical') as InterviewType;
    const overall =
      feedback.dimensions && dimensions.length === 5
        ? weightedOverallScore(
            Object.fromEntries(dimensions.map((dimension) => [dimension.name, dimension.score])) as Partial<
              Record<DimensionName, number>
            >,
            interviewType
          )
        : null;

    return (
      <main id="main-content" className="min-h-screen bg-white">
        <header className="border-b-2 border-[#e5e5e5]">
          <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
            <Link href="/" className="text-lg font-extrabold text-[#042c60]">
              InterviewLoop
            </Link>
            <span className="text-[10px] font-bold uppercase tracking-[0.053em] text-[#777777]">
              Shared scorecard
            </span>
          </div>
        </header>

        <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="p-6 rounded-[12px] bg-[#f7fff0] border-2 border-[#a5ed6e]">
            <div className="text-xs font-bold uppercase tracking-[0.053em] text-[#58cc02]">
              {config?.role_title ?? 'Mock interview'}
            </div>
            <h1 className="text-2xl font-extrabold text-[#042c60] mt-1">
              {overall !== null ? `${overall.toFixed(1)} / 5 weighted overall` : 'Interview scorecard'}
            </h1>
            <p className="text-xs font-bold text-[#777777] mt-1">
              {new Date(session.created_at).toLocaleDateString()} • {interviewType} •{' '}
              {session.duration_seconds ? `${Math.round(session.duration_seconds / 60)} min` : 'Duration unavailable'}
            </p>
          </div>

          {dimensions.length > 0 && (
            <div className="p-6 rounded-[12px] border-2 border-[#e5e5e5] bg-white space-y-4">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                Evidence scorecard
              </h2>
              {dimensions.map((dimension) => (
                <div key={dimension.name} className="rounded-[12px] border-2 border-[#e5e5e5] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#042c60]">
                      {dimensionLabel(dimension.name)}
                    </span>
                    <span className="text-sm font-extrabold text-[#58cc02]">{dimension.score} / 5</span>
                  </div>
                  <p className="text-xs text-[#4b4b4b] leading-relaxed">{dimension.justification}</p>
                  <blockquote className="rounded-[12px] bg-[#f7fff0] border border-[#a5ed6e] p-3 text-xs italic text-[#042c60]">
                    &ldquo;{dimension.evidence}&rdquo;
                  </blockquote>
                  <p className="text-[11px] font-bold text-[#1cb0f6]">Next step: {dimension.improvement}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-[12px] border-2 border-[#a5ed6e] bg-[#f7fff0]">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#58cc02]">Key strengths</h2>
              <ul className="mt-3 space-y-2 text-xs text-[#042c60]">
                {(feedback.strengths ?? []).map((strength: string) => (
                  <li key={strength}>• {strength}</li>
                ))}
              </ul>
            </div>
            <div className="p-5 rounded-[12px] border-2 border-[#1cb0f6] bg-[#f0f9ff]">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.053em] text-[#1cb0f6]">Priority improvements</h2>
              <ul className="mt-3 space-y-2 text-xs text-[#042c60]">
                {(feedback.improvements ?? feedback.weaknesses ?? []).map((improvement: string) => (
                  <li key={improvement}>• {improvement}</li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-[11px] text-[#777777] text-center">
            Confidence is an estimate, not a psychological assessment. Shared by InterviewLoop.
          </p>
        </div>
      </main>
    );
  } catch {
    return (
      <main className="min-h-screen bg-white flex items-center justify-center p-6">
        <p className="text-sm font-bold text-[#042c60]">The shared scorecard could not be loaded.</p>
      </main>
    );
  }
}
