'use client';
import { collectAdminPages } from '@/services/adminListPaging';
import AdminListPagination from '../AdminListPagination';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import LearningQualityPanel from '@/components/admin/LearningQualityPanel';
import {
  createLearningStudioAssessment,
  createLearningStudioQuestion,
  getLearningStudioAssessments,
  getLearningStudioConcepts,
  getLearningStudioQuestions,
  updateLearningStudioAssessmentAccess,
  updateLearningStudioAssessmentStatus,
  updateLearningStudioQuestionStatus,
  type LearningAccessRequirement,
  type LearningCognitiveSkill,
  type LearningReviewStatus,
  type LearningStudioAssessment,
  type LearningVisibility,
  type SaveLearningStudioAssessment,
  type SaveLearningStudioQuestion,
} from '@/services/adminLearningService';
import { apiErrorText } from '@/utils/errors';

const REVIEW_TRANSITIONS: Record<LearningReviewStatus, LearningReviewStatus[]> = {
  DRAFT: ['SUBMITTED', 'ARCHIVED'],
  SUBMITTED: ['DRAFT', 'ACADEMIC_REVIEW', 'ARCHIVED'],
  ACADEMIC_REVIEW: ['SUBMITTED', 'APPROVED', 'ARCHIVED'],
  APPROVED: ['ACADEMIC_REVIEW', 'PUBLISHED', 'ARCHIVED'],
  PUBLISHED: ['ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};
const COGNITIVE: LearningCognitiveSkill[] = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYSE', 'EVALUATE', 'CREATE'];
const ACCESS_OPTIONS: Array<{ value: LearningAccessRequirement; label: string }> = [
  { value: 'PUBLIC', label: 'Public Free' },
  { value: 'REGISTERED', label: 'Registered Free' },
  { value: 'SUBSCRIBER', label: 'Subscriber' },
];
const VISIBILITIES: LearningVisibility[] = ['PUBLIC', 'REGISTERED', 'CLASS_ONLY', 'SCHOOL_ONLY'];
const inputStyle = { width: '100%', marginTop: 5, padding: '9px 10px', minHeight: 42, borderRadius: 10, background: '#FFFFFF', color: '#14213D', border: '1px solid #AEBBD0' } as const;
const labelStyle = { display: 'block', color: '#53627B', fontSize: 12, fontWeight: 800 } as const;
const miniSelectStyle = { ...inputStyle, width: 'auto', marginTop: 0, fontSize: 13 } as const;

const INITIAL_QUESTION: SaveLearningStudioQuestion = {
  prompt: '', promptHi: '', questionType: 'MCQ_SINGLE', difficulty: 'MEDIUM', cognitiveSkill: 'UNDERSTAND',
  correctAnswer: { option: 'A' }, marks: 1, negativeMarks: 0, explanation: '', explanationHi: '',
  classMin: 8, classMax: 8, sourceCode: 'VIDYASETU_ORIGINAL', licence: 'VIDYASETU_ORIGINAL',
  visibility: 'REGISTERED', reviewStatus: 'DRAFT', boardCodes: ['COMMON'], conceptIds: [], skillCode: '',
  learningOutcomeCode: '', misconceptionCode: '', misconceptionText: '', misconceptionTextHi: '',
  options: [
    { key: 'A', text: '', textHi: '' }, { key: 'B', text: '', textHi: '' },
    { key: 'C', text: '', textHi: '' }, { key: 'D', text: '', textHi: '' },
  ],
};

const INITIAL_ASSESSMENT: SaveLearningStudioAssessment = {
  title: '', titleHi: '', summary: '', assessmentType: 'PRACTICE', visibility: 'REGISTERED', accessRequirement: 'REGISTERED', reviewStatus: 'DRAFT',
  classMin: 8, classMax: 8, timeLimitMins: 10, passingPct: 40, shuffleQuestions: false,
  isFeaturedPublic: false, boardCodes: ['COMMON'], questionIds: [], conceptIds: [],
};

function statusLabel(value: string): string { return value.replaceAll('_', ' '); }
function accessLabel(value: LearningAccessRequirement): string { return ACCESS_OPTIONS.find((option) => option.value === value)?.label || value; }

export default function LearningPracticeStudioPage() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<'questions' | 'assessments'>('questions');
  const [question, setQuestion] = useState<SaveLearningStudioQuestion>(INITIAL_QUESTION);
  const [assessment, setAssessment] = useState<SaveLearningStudioAssessment>(INITIAL_ASSESSMENT);
  const [selectedQuality, setSelectedQuality] = useState<{ type: 'QUESTION' | 'ASSESSMENT'; id: string } | null>(null);

  const classNumber = question.classMin || 8;
  const conceptsQuery = useQuery({
    queryKey: ['learning-studio-concepts', classNumber],
    queryFn: () => collectAdminPages(getLearningStudioConcepts,{class:classNumber}),
  });
  const assessmentClass = assessment.classMin || 8;
  const assessmentConceptsQuery = useQuery({
    queryKey: ['learning-studio-concepts', assessmentClass],
    queryFn: () => collectAdminPages(getLearningStudioConcepts,{class:assessmentClass}),
  });
  const [questionPage,setQuestionPage]=useState(1);
  const [assessmentPage,setAssessmentPage]=useState(1);
  const [pickerPage,setPickerPage]=useState(1);
  const [questionSearch,setQuestionSearch]=useState('');
  const [assessmentSearch,setAssessmentSearch]=useState('');
  const questionsQuery = useQuery({ queryKey: ['learning-studio-questions',questionPage,questionSearch], queryFn: () => getLearningStudioQuestions({page:questionPage,limit:25,search:questionSearch}).then(r=>r.data) });
  const assessmentsQuery = useQuery({ queryKey: ['learning-studio-assessments',assessmentPage,assessmentSearch], queryFn: () => getLearningStudioAssessments({page:assessmentPage,limit:25,search:assessmentSearch}).then(r=>r.data) });
  const pickerQuery=useQuery({queryKey:['learning-studio-questions','picker',pickerPage,assessment.classMin],queryFn:()=>getLearningStudioQuestions({page:pickerPage,limit:25,class:assessment.classMin || undefined}).then(r=>r.data)});
  useEffect(()=>setPickerPage(1),[assessment.classMin]);
  const selectedQuestions = useMemo(() => new Set(assessment.questionIds), [assessment.questionIds]);

  const questionMutation = useMutation({
    mutationFn: () => createLearningStudioQuestion({ ...question, reviewStatus: 'DRAFT', negativeMarks: 0 }),
    onSuccess: async () => {
      toast.success('Question saved as governed DRAFT');
      setQuestion(INITIAL_QUESTION);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['learning-studio-questions'] }), queryClient.invalidateQueries({ queryKey: ['learning-coverage'] })]);
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Could not create question')),
  });

  const assessmentMutation = useMutation({
    mutationFn: () => createLearningStudioAssessment({ ...assessment, reviewStatus: 'DRAFT' }),
    onSuccess: async () => {
      toast.success('Assessment saved as governed DRAFT');
      setAssessment(INITIAL_ASSESSMENT);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['learning-studio-assessments'] }), queryClient.invalidateQueries({ queryKey: ['learning-coverage'] })]);
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Could not create assessment')),
  });

  const questionStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LearningReviewStatus }) => updateLearningStudioQuestionStatus(id, status),
    onSuccess: async (_response, variables) => {
      toast.success(`Question moved to ${statusLabel(variables.status)}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['learning-studio-questions'] }),
        queryClient.invalidateQueries({ queryKey: ['learning-studio-assessments'] }),
        queryClient.invalidateQueries({ queryKey: ['learning-readiness', 'QUESTION', variables.id] }),
        queryClient.invalidateQueries({ queryKey: ['learning-coverage'] }),
      ]);
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Question review transition blocked')),
  });

  const assessmentStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LearningReviewStatus }) => updateLearningStudioAssessmentStatus(id, status),
    onSuccess: async (_response, variables) => {
      toast.success(`Assessment moved to ${statusLabel(variables.status)}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['learning-studio-assessments'] }),
        queryClient.invalidateQueries({ queryKey: ['learning-readiness', 'ASSESSMENT', variables.id] }),
        queryClient.invalidateQueries({ queryKey: ['learning-coverage'] }),
      ]);
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Assessment review transition blocked')),
  });

  const assessmentAccessMutation = useMutation({
    mutationFn: ({ id, visibility, accessRequirement }: { id: string; visibility: LearningVisibility; accessRequirement: LearningAccessRequirement }) =>
      updateLearningStudioAssessmentAccess(id, { visibility, accessRequirement }),
    onSuccess: async (_response, variables) => {
      toast.success(`Assessment access updated to ${accessLabel(variables.accessRequirement)}`);
      await queryClient.invalidateQueries({ queryKey: ['learning-studio-assessments'] });
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Could not update assessment access')),
  });

  function setOption(index: number, field: 'text' | 'textHi', value: string): void {
    setQuestion((current) => ({ ...current, options: (current.options || []).map((option, i) => i === index ? { ...option, [field]: value } : option) }));
  }

  function toggleQuestion(id: string): void {
    setAssessment((current) => ({ ...current, questionIds: selectedQuestions.has(id) ? current.questionIds.filter((q) => q !== id) : [...current.questionIds, id] }));
  }

  function changeAssessmentVisibility(visibility: LearningVisibility): void {
    setAssessment((current) => ({
      ...current,
      visibility,
      accessRequirement: visibility === 'PUBLIC' ? 'PUBLIC' : current.accessRequirement === 'PUBLIC' ? 'REGISTERED' : current.accessRequirement,
      isFeaturedPublic: visibility === 'PUBLIC' ? current.isFeaturedPublic : false,
    }));
  }

  function changeAssessmentAccess(accessRequirement: LearningAccessRequirement): void {
    setAssessment((current) => ({
      ...current,
      accessRequirement,
      visibility: accessRequirement === 'PUBLIC' ? 'PUBLIC' : current.visibility === 'PUBLIC' ? 'REGISTERED' : current.visibility,
      isFeaturedPublic: accessRequirement === 'PUBLIC' ? current.isFeaturedPublic : false,
    }));
  }

  function updateExistingVisibility(item: LearningStudioAssessment, visibility: LearningVisibility): void {
    const accessRequirement = visibility === 'PUBLIC' ? 'PUBLIC' : item.access_requirement === 'PUBLIC' ? 'REGISTERED' : item.access_requirement;
    assessmentAccessMutation.mutate({ id: item.id, visibility, accessRequirement });
  }

  function updateExistingAccess(item: LearningStudioAssessment, accessRequirement: LearningAccessRequirement): void {
    const visibility = accessRequirement === 'PUBLIC' ? 'PUBLIC' : item.visibility === 'PUBLIC' ? 'REGISTERED' : item.visibility;
    assessmentAccessMutation.mutate({ id: item.id, visibility, accessRequirement });
  }

  return (
    <div className="admin-page admin-practice" style={{ padding: 8, color: '#14213D' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 34, margin: '5px 0' }}>Question Bank & Assessment Studio</h1>
          <p style={{ color: '#53627B', maxWidth: 950, lineHeight: 1.65 }}>Create and review questions, then assemble them into assessments with the appropriate learner access.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}><Link href="/admin/learning" className="btn-secondary">Content Library</Link><Link href="/admin/learning/coverage" className="btn-secondary">Coverage</Link></div>
      </div>

      <div className="admin-section-tabs" role="group" aria-label="Question Bank sections">
        <button type="button" className="admin-chip" aria-pressed={view === 'questions'} onClick={() => { setView('questions'); setSelectedQuality(null); }}>Questions</button>
        <button type="button" className="admin-chip" aria-pressed={view === 'assessments'} onClick={() => { setView('assessments'); setSelectedQuality(null); }}>Assessments</button>
      </div>
      <div className="admin-form-stack">
        <section hidden={view !== 'questions'} className="admin-panel admin-workspace-form">
          <h2 style={{ marginTop: 0 }}>Author bilingual question</h2>
          <label style={labelStyle}>English prompt<textarea style={{ ...inputStyle, minHeight: 82 }} value={question.prompt} onChange={(e) => setQuestion((q) => ({ ...q, prompt: e.target.value }))} /></label>
          <label style={{ ...labelStyle, marginTop: 9 }}>हिन्दी प्रश्न<textarea style={{ ...inputStyle, minHeight: 82 }} value={question.promptHi || ''} onChange={(e) => setQuestion((q) => ({ ...q, promptHi: e.target.value }))} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 9, marginTop: 9 }}>
            <label style={labelStyle}>Class<input style={inputStyle} type="number" min={1} max={12} value={question.classMin || 8} onChange={(e) => setQuestion((q) => ({ ...q, classMin: Number(e.target.value), classMax: Number(e.target.value), conceptIds: [] }))} /></label>
            <label style={labelStyle}>Difficulty<select style={inputStyle} value={question.difficulty} onChange={(e) => setQuestion((q) => ({ ...q, difficulty: e.target.value as SaveLearningStudioQuestion['difficulty'] }))}>{['FOUNDATION','EASY','MEDIUM','HARD','CHALLENGE'].map((v) => <option key={v}>{v}</option>)}</select></label>
            <label style={labelStyle}>Cognitive skill<select style={inputStyle} value={question.cognitiveSkill} onChange={(e) => setQuestion((q) => ({ ...q, cognitiveSkill: e.target.value as LearningCognitiveSkill }))}>{COGNITIVE.map((v) => <option key={v}>{v}</option>)}</select></label>
          </div>
          <label style={{ ...labelStyle, marginTop: 9 }}>Canonical concept<select style={inputStyle} value={question.conceptIds?.[0] || ''} onChange={(e) => setQuestion((q) => ({ ...q, conceptIds: e.target.value ? [e.target.value] : [] }))}><option value="">Select concept</option>{(conceptsQuery.data || []).map((concept) => <option key={concept.id} value={concept.id}>{concept.code} — {concept.name}</option>)}</select></label>
          {conceptsQuery.isError ? <p role="alert">Could not load curriculum concepts. <button className="btn-secondary" onClick={() => conceptsQuery.refetch()}>Retry</button></p> : conceptsQuery.isSuccess && !conceptsQuery.data.length && <p className="admin-muted">No concepts for this class. <Link href="/admin/learning/syllabus">Open Syllabus</Link>.</p>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginTop: 9 }}>
            <label style={labelStyle}>Skill code<input style={inputStyle} value={question.skillCode || ''} onChange={(e) => setQuestion((q) => ({ ...q, skillCode: e.target.value }))} placeholder="SCI-APPLY-FORCE" /></label>
            <label style={labelStyle}>Learning outcome code<input style={inputStyle} value={question.learningOutcomeCode || ''} onChange={(e) => setQuestion((q) => ({ ...q, learningOutcomeCode: e.target.value }))} /></label>
          </div>

          <div style={{ marginTop: 11 }}>
            <div style={labelStyle}>Answer options · English / हिन्दी</div>
            {(question.options || []).map((option, index) => (
              <div key={option.key} className="admin-answer-row">
                <strong>{option.key}</strong>
                <input aria-label={`Option ${option.key} English`} style={inputStyle} value={option.text} onChange={(e) => setOption(index, 'text', e.target.value)} />
                <input aria-label={`Option ${option.key} Hindi`} style={inputStyle} value={option.textHi || ''} onChange={(e) => setOption(index, 'textHi', e.target.value)} />
                <button type="button" aria-pressed={(question.correctAnswer as { option?: string })?.option === option.key} onClick={() => setQuestion((q) => ({ ...q, correctAnswer: { option: option.key } }))} style={{ padding: 7, borderRadius: 7, border: '1px solid #AEBBD0', background: (question.correctAnswer as { option?: string })?.option === option.key ? '#DCFCE7' : '#FFFFFF', color: '#14213D' }}>{(question.correctAnswer as { option?: string })?.option === option.key ? '✓ Correct' : 'Set correct'}</button>
              </div>
            ))}
          </div>

          <label style={{ ...labelStyle, marginTop: 10 }}>English explanation<textarea style={{ ...inputStyle, minHeight: 78 }} value={question.explanation || ''} onChange={(e) => setQuestion((q) => ({ ...q, explanation: e.target.value }))} /></label>
          <label style={{ ...labelStyle, marginTop: 9 }}>हिन्दी व्याख्या<textarea style={{ ...inputStyle, minHeight: 78 }} value={question.explanationHi || ''} onChange={(e) => setQuestion((q) => ({ ...q, explanationHi: e.target.value }))} /></label>

          <details className="admin-note" style={{ marginTop: 12, padding: 11 }}>
            <summary style={{ fontWeight: 800 }}>Optional misconception diagnostic</summary>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginTop: 7 }}>
              <label style={labelStyle}>Misconception code<input style={inputStyle} value={question.misconceptionCode || ''} onChange={(e) => setQuestion((q) => ({ ...q, misconceptionCode: e.target.value }))} placeholder="FORCE-ONLY-MOTION" /></label>
              <label style={labelStyle}>English misconception<input style={inputStyle} value={question.misconceptionText || ''} onChange={(e) => setQuestion((q) => ({ ...q, misconceptionText: e.target.value }))} /></label>
              <label style={labelStyle}>हिन्दी भ्रांति<input style={inputStyle} value={question.misconceptionTextHi || ''} onChange={(e) => setQuestion((q) => ({ ...q, misconceptionTextHi: e.target.value }))} /></label>
            </div>
          </details>

          <button className="btn-primary" style={{ marginTop: 13 }} disabled={questionMutation.isPending || !question.prompt.trim() || !question.promptHi?.trim() || !(question.conceptIds || []).length || !question.skillCode?.trim() || (question.options || []).some((o) => !o.text.trim() || !o.textHi?.trim())} onClick={() => questionMutation.mutate()}>{questionMutation.isPending ? 'Saving…' : 'Save governed DRAFT question'}</button>
        </section>

        <section hidden={view !== 'assessments'} className="admin-panel admin-workspace-form">
          <h2 style={{ marginTop: 0 }}>Assemble concept assessment</h2>
          <label style={labelStyle}>English title<input style={inputStyle} value={assessment.title} onChange={(e) => setAssessment((a) => ({ ...a, title: e.target.value }))} /></label>
          <label style={{ ...labelStyle, marginTop: 9 }}>हिन्दी शीर्षक<input style={inputStyle} value={assessment.titleHi || ''} onChange={(e) => setAssessment((a) => ({ ...a, titleHi: e.target.value }))} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginTop: 9 }}>
            <label style={labelStyle}>Type<select style={inputStyle} value={assessment.assessmentType} onChange={(e) => setAssessment((a) => ({ ...a, assessmentType: e.target.value as SaveLearningStudioAssessment['assessmentType'] }))}>{['PRACTICE','CHAPTER_TEST','UNIT_TEST','MOCK','DAILY'].map((v) => <option key={v}>{v}</option>)}</select></label>
            <label style={labelStyle}>Class<input style={inputStyle} type="number" min={1} max={12} value={assessment.classMin || 8} onChange={(e) => setAssessment((a) => ({ ...a, classMin: Number(e.target.value), classMax: Number(e.target.value), conceptIds: [], questionIds: [] }))} /></label>
            <label style={labelStyle}>Audience visibility<select style={inputStyle} value={assessment.visibility} onChange={(e) => changeAssessmentVisibility(e.target.value as LearningVisibility)}>{VISIBILITIES.map((v) => <option key={v}>{v}</option>)}</select></label>
            <label style={labelStyle}>Learning access<select style={inputStyle} value={assessment.accessRequirement} onChange={(e) => changeAssessmentAccess(e.target.value as LearningAccessRequirement)}>{ACCESS_OPTIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select></label>
          </div>
          <div style={{ marginTop: 7, color: '#53627B', fontSize: 11 }}>Subscriber requires an active individual Learning subscription or school Learning licence. PUBLIC visibility is always Public Free.</div>
          <label style={{ ...labelStyle, marginTop: 9 }}>Canonical concept<select style={inputStyle} value={assessment.conceptIds?.[0] || ''} onChange={(e) => setAssessment((a) => ({ ...a, conceptIds: e.target.value ? [e.target.value] : [] }))}><option value="">Select concept</option>{(assessmentConceptsQuery.data || []).map((concept) => <option key={concept.id} value={concept.id}>{concept.code} — {concept.name}</option>)}</select></label>
          {assessmentConceptsQuery.isError ? <p role="alert">Could not load curriculum concepts. <button className="btn-secondary" onClick={() => assessmentConceptsQuery.refetch()}>Retry</button></p> : assessmentConceptsQuery.isSuccess && !assessmentConceptsQuery.data.length && <p className="admin-muted">No concepts for this class. <Link href="/admin/learning/syllabus">Open Syllabus</Link>.</p>}
          <label style={{ ...labelStyle, marginTop: 9 }}>Summary<textarea style={{ ...inputStyle, minHeight: 65 }} value={assessment.summary || ''} onChange={(e) => setAssessment((a) => ({ ...a, summary: e.target.value }))} /></label>
          <div style={{ marginTop: 11, color: '#53627B', fontSize: 12 }}>Select questions ({assessment.questionIds.length}). Publication requires the minimum depth for the assessment type and all included questions to be published.</div>
          <AdminListPagination meta={pickerQuery.data?.meta} onPage={setPickerPage}/>
          {pickerQuery.isError&&<p role="alert">Could not load question choices. <button className="btn-secondary" onClick={()=>pickerQuery.refetch()}>Retry</button></p>}
          <div style={{ maxHeight: 385, overflowY: 'auto', marginTop: 8, border: '1px solid #AEBBD0', borderRadius: 9 }}>
            {(pickerQuery.data?.data || []).map((q) => (
              <label key={q.id} style={{ display: 'flex', gap: 9, padding: 9, borderBottom: '1px solid #AEBBD0', cursor: 'pointer' }}>
                <input type="checkbox" checked={selectedQuestions.has(q.id)} onChange={() => toggleQuestion(q.id)} />
                <div><strong style={{ fontSize: 12 }}>{q.public_code}</strong><div style={{ color: '#53627B', fontSize: 12, marginTop: 2 }}>{q.prompt}</div><div style={{ color: '#53627B', fontSize: 12, marginTop: 3 }}>{q.difficulty} · {q.cognitive_skill || 'UNSET'} · {q.review_status}</div></div>
              </label>
            ))}
          </div>
          <button className="btn-primary" style={{ marginTop: 13 }} disabled={assessmentMutation.isPending || !assessment.title.trim() || !assessment.titleHi?.trim() || !assessment.questionIds.length || !(assessment.conceptIds || []).length} onClick={() => assessmentMutation.mutate()}>{assessmentMutation.isPending ? 'Saving…' : 'Save governed DRAFT assessment'}</button>
        </section>
      </div>

      <div className="admin-form-stack">
        <section hidden={view !== 'questions'} className="admin-panel admin-workspace-form">
          <h2 style={{ marginTop: 0 }}>Question review queue</h2>
          <label className="admin-label">Search questions<input className="admin-input" value={questionSearch} onChange={e=>{setQuestionPage(1);setQuestionSearch(e.target.value);}}/></label>
          <AdminListPagination meta={questionsQuery.data?.meta} onPage={setQuestionPage}/>
          {questionsQuery.isLoading ? <p>Loading questions…</p> : questionsQuery.isError ? <p role="alert">Could not load questions. <button className="btn-secondary" onClick={() => questionsQuery.refetch()}>Retry</button></p> : !questionsQuery.data?.data.length && <p className="admin-muted">No questions yet. Create a question above.</p>}
          {(questionsQuery.data?.data || []).map((q) => (
            <div key={q.id} style={{ padding: '10px 0', borderBottom: '1px solid #AEBBD0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><button type="button" onClick={() => setSelectedQuality({ type: 'QUESTION', id: q.id })} style={{ background: 'transparent', border: 0, color: '#14213D', padding: 0, textAlign: 'left' }}><strong>{q.public_code}</strong> · {q.prompt}</button><span style={{ color: q.review_status === 'PUBLISHED' ? '#166534' : '#92400E', fontSize: 12, fontWeight: 900 }}>{statusLabel(q.review_status)}</span></div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>{(REVIEW_TRANSITIONS[q.review_status] || []).map((status) => <button key={status} type="button" onClick={() => questionStatusMutation.mutate({ id: q.id, status })} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #AEBBD0', background: '#FFFFFF', color: '#53627B', fontSize: 12 }}>{statusLabel(status)}</button>)}<button type="button" onClick={() => setSelectedQuality({ type: 'QUESTION', id: q.id })} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #7BA5BE', background: '#E0F2FE', color: '#075985', fontSize: 12 }}>Quality</button></div>
            </div>
          ))}
        </section>
        <section hidden={view !== 'assessments'} className="admin-panel admin-workspace-form">
          <h2 style={{ marginTop: 0 }}>Assessment review queue</h2>
          <label className="admin-label">Search assessments<input className="admin-input" value={assessmentSearch} onChange={e=>{setAssessmentPage(1);setAssessmentSearch(e.target.value);}}/></label>
          <AdminListPagination meta={assessmentsQuery.data?.meta} onPage={setAssessmentPage}/>
          {assessmentsQuery.isLoading ? <p>Loading assessments…</p> : assessmentsQuery.isError ? <p role="alert">Could not load assessments. <button className="btn-secondary" onClick={() => assessmentsQuery.refetch()}>Retry</button></p> : !assessmentsQuery.data?.data.length && <p className="admin-muted">No assessments yet. Create an assessment above.</p>}
          {(assessmentsQuery.data?.data || []).map((a) => (
            <div key={a.id} style={{ padding: '10px 0', borderBottom: '1px solid #AEBBD0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <button type="button" onClick={() => setSelectedQuality({ type: 'ASSESSMENT', id: a.id })} style={{ background: 'transparent', border: 0, color: '#14213D', padding: 0, textAlign: 'left' }}>
                  <strong>{a.title}</strong>
                  <div style={{ color: '#53627B', fontSize: 12 }}>{a.assessment_type} · {a.question_count} questions · {a.published_question_count} published</div>
                  <div style={{ color: a.access_requirement === 'SUBSCRIBER' ? '#9A3412' : '#075985', fontSize: 12, marginTop: 3, fontWeight: 800 }}>{a.visibility} · {accessLabel(a.access_requirement)}</div>
                </button>
                <span style={{ color: a.review_status === 'PUBLISHED' ? '#166534' : '#92400E', fontSize: 12, fontWeight: 900 }}>{statusLabel(a.review_status)}</span>
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                <select aria-label={`Visibility for ${a.title}`} disabled={assessmentAccessMutation.isPending} value={a.visibility} onChange={(e) => updateExistingVisibility(a, e.target.value as LearningVisibility)} style={miniSelectStyle}>{VISIBILITIES.map((v) => <option key={v}>{v}</option>)}</select>
                <select aria-label={`Access for ${a.title}`} disabled={assessmentAccessMutation.isPending} value={a.access_requirement} onChange={(e) => updateExistingAccess(a, e.target.value as LearningAccessRequirement)} style={miniSelectStyle}>{ACCESS_OPTIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
                {(REVIEW_TRANSITIONS[a.review_status] || []).map((status) => <button key={status} type="button" onClick={() => assessmentStatusMutation.mutate({ id: a.id, status })} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #AEBBD0', background: '#FFFFFF', color: '#53627B', fontSize: 12 }}>{statusLabel(status)}</button>)}
                <button type="button" onClick={() => setSelectedQuality({ type: 'ASSESSMENT', id: a.id })} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #7BA5BE', background: '#E0F2FE', color: '#075985', fontSize: 12 }}>Quality</button>
              </div>
            </div>
          ))}
        </section>
      </div>

      {selectedQuality && <div style={{ marginTop: 18 }}><LearningQualityPanel entityType={selectedQuality.type} entityId={selectedQuality.id} /></div>}
    </div>
  );
}
