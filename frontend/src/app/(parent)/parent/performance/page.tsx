'use client';
import { useQuery } from '@tanstack/react-query';
import { getChildPerformance, type ParentSubjectPerformance } from '@/services/parentService';
import { getParentLearningInsight, type LearningMasteryState } from '@/services/learningVisibilityService';
import ParentDiagnosticPanel from '@/components/learning/ParentDiagnosticPanel';
import ParentChildSwitcher from '@/components/parent/ParentChildSwitcher';
import { useParentChildContext } from '@/hooks/useParentChildContext';
import { SectionHeader } from '@/components/ui/index';
import useLanguageStore from '@/store/languageStore';
import { apiErrorText } from '@/utils/errors';
import { getParentSyllabusProgress } from '@/services/syllabusService';

const TREND_LABEL: Record<ParentSubjectPerformance['trend'], { label: string; color: string }> = {
  IMPROVING: { label: '↑ Improving', color: 'var(--forest)' },
  STEADY: { label: '→ Steady', color: 'var(--slate)' },
  DECLINING: { label: '↓ Needs attention', color: '#C62828' },
  NEW: { label: 'New', color: 'var(--accent-ink)' },
};

const MASTERY_LABEL: Record<LearningMasteryState, { label: string; bg: string; color: string }> = {
  NOT_STARTED: { label: 'Not started', bg: '#F4F6F9', color: '#64748B' },
  LEARNING: { label: 'Learning', bg: '#EEF4FF', color: '#2457A6' },
  PRACTISING: { label: 'Practising', bg: '#FFF7E8', color: '#9A6500' },
  NEEDS_REVIEW: { label: 'Needs review', bg: '#FFF0F0', color: '#B42318' },
  MASTERED: { label: 'Mastered', bg: '#ECF8F0', color: '#176B3A' },
};

function scoreAt(subject: ParentSubjectPerformance, index: number) {
  const score = subject.scores[index];
  return score ? `${Math.round(score.percentage)}%` : '—';
}

export default function ParentPerformancePage() {
  const { t } = useLanguageStore();
  const { children, selectedChildId, setSelectedChildId, isLoading: childrenLoading, isError: childrenError, refetchChildren } = useParentChildContext();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['parent-performance', selectedChildId],
    queryFn: async () => {
      if (!selectedChildId) throw new Error('No child selected');
      return getChildPerformance(selectedChildId).then((r) => r.data.data);
    },
    enabled: !!selectedChildId,
  });

  const learningQ = useQuery({
    queryKey: ['parent-learning-insight', selectedChildId],
    queryFn: async () => {
      if (!selectedChildId) throw new Error('No child selected');
      return getParentLearningInsight(selectedChildId).then((r) => r.data.data);
    },
    enabled: !!selectedChildId,
    staleTime: 20_000,
  });
  const syllabusQ=useQuery({queryKey:['parent-syllabus-progress',selectedChildId],queryFn:()=>getParentSyllabusProgress(selectedChildId!).then(r=>r.data.data),enabled:Boolean(selectedChildId)});

  return (
    <div className="animate-fade-up">
      <SectionHeader title={`📊 ${t('विस्तृत प्रदर्शन', 'Detailed Performance')}`} />

      <ParentChildSwitcher
        children={children}
        selectedChildId={selectedChildId}
        onSelect={setSelectedChildId}
        className="mb-5"
      />

      {(childrenLoading || isLoading) ? (
        <div className="card"><div className="skeleton h-56 rounded-xl" /></div>
      ) : childrenError ? (<div role="alert" className="card">Could not load linked children. <button className="btn-outline" onClick={() => refetchChildren()}>Retry</button></div>) : isError ? (<div role="alert" className="card">{apiErrorText(error, 'Could not load performance')} <button className="btn-outline" onClick={() => refetch()}>Retry</button></div>) : !data ? (
        <div className="card text-center py-12" style={{ color: 'var(--slate)' }}>{t('कोई बच्चा लिंक नहीं है', 'No linked child available')}</div>
      ) : (
        <div className="card" style={{ borderLeft: '4px solid var(--forest)' }}>
          <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display font-bold text-lg" style={{ color: 'var(--forest)' }}>
                {t('अंतिम 3 परीक्षा स्कोर', 'Last 3 Exam Scores')} — {data.student.name}
              </h2>
              <p className="text-xs mt-1" style={{ color: 'var(--slate)' }}>
                {data.student.school_name || t('स्वतंत्र विद्यार्थी', 'Independent student')} · {t('कक्षा', 'Class')} {data.student.class_name}{data.student.section ? `-${data.student.section}` : ''}
              </p>
            </div>
            {data.student.academic_year && <span className="status-badge status-active">{data.student.academic_year}</span>}
          </div>

          {data.subjects.length === 0 ? (
            <div className="text-center py-10" style={{ color: 'var(--slate)' }}>
              {t('अभी तक कोई स्कोर की गई स्कूल परीक्षा नहीं है', 'No scored school tests are available yet')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{t('विषय', 'Subject')}</th><th>Exam 1</th><th>Exam 2</th><th>{t('नवीनतम', 'Latest')}</th><th>{t('रुझान', 'Trend')}</th></tr></thead>
                <tbody>
                  {data.subjects.map((subject) => {
                    const trend = TREND_LABEL[subject.trend];
                    const latestIndex = Math.max(0, subject.scores.length - 1);
                    return (
                      <tr key={subject.subjectCode}>
                        <td className="font-semibold">{subject.subjectName}</td>
                        <td>{scoreAt(subject, 0)}</td>
                        <td>{scoreAt(subject, subject.scores.length >= 3 ? 1 : -1)}</td>
                        <td><strong>{scoreAt(subject, latestIndex)}</strong></td>
                        <td style={{ color: trend.color, fontWeight: 700 }}>{trend.label}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {selectedChildId ? <div className="mt-5"><ParentDiagnosticPanel studentId={selectedChildId} /></div> : null}

      {syllabusQ.isError && <div role="alert" className="card mt-5">{apiErrorText(syllabusQ.error, 'Could not load syllabus progress')} <button className="btn-outline" onClick={() => syllabusQ.refetch()}>Retry</button></div>}
      {syllabusQ.data?.subjects?.length ? <section className="card mt-5"><h2 className="font-display font-bold text-lg">Syllabus progress · {syllabusQ.data.boardCode} · {syllabusQ.data.gradeCode}</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{syllabusQ.data.subjects.map(item=><div className="rounded-xl border p-3" key={item.subject}><div className="flex justify-between gap-2"><strong>{item.subject}</strong><span>{Math.round(Number(item.progress_pct||0))}%</span></div><progress className="mt-2 w-full" max={100} value={Number(item.progress_pct||0)} /><p className="mt-1 text-xs text-slate-600">{item.completed_topics}/{item.total_topics} topics completed</p></div>)}</div></section>:null}

      <div className="mt-5">
        {learningQ.isLoading ? (
          <div className="card"><div className="skeleton h-64 rounded-xl" /></div>
        ) : learningQ.isError ? (
          <div className="card" style={{ color: '#B42318' }}>{apiErrorText(learningQ.error, 'Could not load concept learning insights')} <button className="btn-outline" onClick={() => learningQ.refetch()}>Retry</button></div>
        ) : learningQ.data ? (
          <div className="space-y-5">
            <div className="card" style={{ borderLeft: '4px solid var(--saffron)' }}>
              <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
                <div>
                  <h2 className="font-display font-bold text-lg" style={{ color: 'var(--navy)' }}>🧭 {t('कॉन्सेप्ट लर्निंग इनसाइट्स', 'Concept Learning Insights')}</h2>
                  <p className="text-xs mt-1" style={{ color: 'var(--slate)' }}>{learningQ.data.headline}</p>
                </div>
                <span className="text-xs px-3 py-1.5 rounded-full font-bold" style={{ background: 'var(--card-inset)', color: 'var(--slate)' }}>{t('केवल देखने के लिए', 'Read only')}</span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl" style={{ background: '#FFF0F0' }}><div className="text-2xl font-black" style={{ color: '#B42318' }}>{learningQ.data.summary.needsReview}</div><div className="text-xs">Needs review</div></div>
                <div className="p-3 rounded-xl" style={{ background: '#FFF7E8' }}><div className="text-2xl font-black" style={{ color: '#9A6500' }}>{learningQ.data.summary.practising}</div><div className="text-xs">Practising</div></div>
                <div className="p-3 rounded-xl" style={{ background: '#EEF4FF' }}><div className="text-2xl font-black" style={{ color: '#2457A6' }}>{learningQ.data.summary.learning}</div><div className="text-xs">Learning</div></div>
                <div className="p-3 rounded-xl" style={{ background: '#ECF8F0' }}><div className="text-2xl font-black" style={{ color: '#176B3A' }}>{learningQ.data.summary.mastered}</div><div className="text-xs">Mastered</div></div>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-5">
              <div className="card">
                <h3 className="font-display font-bold mb-3" style={{ color: 'var(--navy)' }}>{t('अभी किन कॉन्सेप्ट पर ध्यान है', 'Current concept focus')}</h3>
                {learningQ.data.focusConcepts.length === 0 ? <div className="text-sm py-8 text-center" style={{ color: 'var(--slate)' }}>No concept learning evidence is available yet.</div> : (
                  <div className="space-y-2.5">
                    {learningQ.data.focusConcepts.map((concept) => {
                      const meta = MASTERY_LABEL[concept.state];
                      return (
                        <div key={concept.conceptId} className="p-3 rounded-xl" style={{ border: '1px solid var(--border)' }}>
                          <div className="flex items-start justify-between gap-3"><div><b>{concept.name}</b><div className="text-xs mt-1" style={{ color: 'var(--slate)' }}>{concept.subjectName || concept.subjectCode}{concept.chapterTitle ? ` · ${concept.chapterTitle}` : ''}</div></div><span className="px-2 py-1 rounded-full text-xs font-bold" style={{ background: meta.bg, color: meta.color }}>{meta.label}</span></div>
                          <div className="text-xs mt-2" style={{ color: 'var(--slate)' }}>Lesson progress {Math.round(concept.resourceCompletionPct)}%{concept.practiceBestPct !== null && concept.practiceBestPct !== undefined ? ` · Practice best ${Math.round(concept.practiceBestPct)}%` : ''}{concept.masteryPct !== null && concept.masteryPct !== undefined ? ` · Mastery ${Math.round(concept.masteryPct)}%` : ''}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="card">
                <h3 className="font-display font-bold mb-3" style={{ color: 'var(--navy)' }}>{t('अगले सीखने के कदम', 'Next learning steps')}</h3>
                {learningQ.data.nextActions.length === 0 ? <div className="text-sm py-8 text-center" style={{ color: 'var(--slate)' }}>No published mapped next action is available yet.</div> : (
                  <div className="space-y-3">
                    {learningQ.data.nextActions.map((action) => (
                      <div key={`${action.rank}-${action.conceptCode}`} className="p-3 rounded-xl" style={{ background: action.urgency === 'HIGH' ? '#FFF7F4' : '#F7F9FC', border: '1px solid var(--border)' }}>
                        <div className="flex items-center justify-between gap-2"><b>{action.rank}. {action.title}</b><span className="text-xs font-bold">~{action.estimatedMinutes} min</span></div>
                        <div className="text-xs mt-1" style={{ color: 'var(--slate)' }}>{action.subjectName || action.subjectCode} · {action.conceptName}</div>
                        <p className="text-sm mt-2" style={{ color: 'var(--slate)' }}>{action.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="text-xs mt-4 p-3 rounded-xl" style={{ background: '#FFF8EE', color: '#7A4E00' }}>
                  {t('यह मार्गदर्शन माता-पिता के लिए है। सीखने का कार्य छात्र अपने VidyaSetu खाते में पूरा करता है।', 'This is parent guidance. Learning actions are completed by the Student in their own VidyaSetu account.')}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
