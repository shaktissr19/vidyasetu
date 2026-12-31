'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getClasses, getResultDetail, getResults, type SchoolResultSummaryRow } from '@/services/schoolService';
import { SectionHeader, StatCard, TableSkeleton } from '@/components/ui/index';
import useLanguageStore from '@/store/languageStore';
import { apiErrorText } from '@/utils/errors';
import { resultClassKey, resultTotals, resultCsvCell, type ResultClass } from '@/lib/schoolResults';
import { schoolGradeLabel, sortSchoolGradeValues } from '@/lib/schoolGrades';

type CsvCell = string | number | boolean | null | undefined;


function downloadCsv(filename: string, rows: CsvCell[][]) {
  const csv = rows.map((row) => row.map(resultCsvCell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
}

export default function SchoolResultsPage() {
  const { t } = useLanguageStore();
  const [grade, setGrade] = useState('');
  const [classKey, setClassKey] = useState('');
  const [selectedRow, setSelectedRow] = useState<SchoolResultSummaryRow | null>(null);
  const selectedExamId = selectedRow?.exam_id || '';
  const classesQ = useQuery({ queryKey: ['school-result-classes'], queryFn: () => getClasses(true).then(r => r.data.data || []) });
  const resultsQ = useQuery({ queryKey: ['school-results'], queryFn: () => getResults().then((r) => r.data.data || []) });
  const detailQ = useQuery({ queryKey: ['school-result-detail', selectedExamId, selectedRow && resultClassKey(selectedRow)], queryFn: () => getResultDetail(selectedExamId, { classId: selectedRow?.class_id || 'unknown' }).then((r) => r.data.data), enabled: !!selectedExamId });

  const allResults = resultsQ.data || [];
  const detail = detailQ.data;
  const classes = useMemo(() => {
    const map = new Map<string, ResultClass>();
    for (const row of classesQ.data || []) {
      const item = { ...row, class_id: row.id };
      map.set(resultClassKey(item), item);
    }
    for (const row of resultsQ.data || []) map.set(resultClassKey(row), row);
    return [...map.values()];
  }, [classesQ.data, resultsQ.data]);
  const grades = sortSchoolGradeValues([...new Set(classes.map(row => row.class_name).filter((value): value is string => Boolean(value)))]);
  const sections = classes.filter(row => !grade || row.class_name === grade);
  const results = allResults.filter(row => (!grade || row.class_name === grade) && (!classKey || resultClassKey(row) === classKey));
  const totals = resultTotals(results);
  const students = (detail?.students || []).filter(student => selectedRow && resultClassKey(student) === resultClassKey(selectedRow));
  const classLabel = (row: ResultClass) => `${schoolGradeLabel(row.class_name || '', 'en')}${row.section ? '-' + row.section : ''}${row.academic_year ? ' · ' + row.academic_year : ''}`;

  function exportSummary() {
    downloadCsv('school-results-summary.csv', [['Exam', 'Class', 'Section', 'Class academic year', 'Average %', 'Pass Count', 'Attempts'], ...results.map((row) => [row.exam_name, row.class_name, row.section, row.academic_year, row.avg_score, row.pass_count, row.total_attempts])]);
  }
  function exportDetail() {
    if (!detail) return;
    downloadCsv(`${detail.exam.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-results.csv`, [['Student ID', 'Roll Number', 'Student', 'Class', 'Section', 'Marks', 'Percentage', 'Correct', 'Wrong', 'Skipped', 'School Rank', 'Submitted At'], ...students.map((student) => [student.student_code, student.roll_number, student.name, student.class_name, student.section, student.total_marks, student.percentage, student.correct_count, student.wrong_count, student.skipped_count, student.rank_school, student.submitted_at])]);
  }

  if (resultsQ.isError) return <div className="card" style={{ color: '#C62828' }}>{apiErrorText(resultsQ.error)}</div>;

  return <div className="animate-fade-up school-results-page">
    <SectionHeader title={`📊 ${t('परिणाम', 'Results & Report Cards')}`} sub={t('स्कूल परीक्षाओं का प्रदर्शन और छात्रवार परिणाम', 'School exam performance and student-level results')}><button className="btn-outline text-sm" disabled={!results.length} onClick={exportSummary}>📤 {t('एक्सपोर्ट', 'Export Summary')}</button><button className="btn-primary text-sm" disabled={!detail || !students.length || detailQ.isError} onClick={() => window.print()}>🖨️ {t('प्रिंट', 'Print Current Result')}</button></SectionHeader>
    <div className="card mb-5 school-results-filters"><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
      <div><label htmlFor="result-grade" className="block text-sm font-semibold mb-1">Class</label><select id="result-grade" className="input" value={grade} onChange={event => { setGrade(event.target.value); setClassKey(''); setSelectedRow(null); }}><option value="">All Classes</option>{grades.map(value => <option key={value} value={value}>{schoolGradeLabel(value, 'en')}</option>)}</select></div>
      <div><label htmlFor="result-section" className="block text-sm font-semibold mb-1">Class / Section & Session</label><select id="result-section" className="input" value={classKey} onChange={event => { setClassKey(event.target.value); setSelectedRow(null); }}><option value="">All Sections</option>{sections.map(row => <option key={resultClassKey(row)} value={resultClassKey(row)}>{classLabel(row)}</option>)}</select></div>
      <button type="button" className="btn-outline" onClick={() => { setGrade(''); setClassKey(''); setSelectedRow(null); }}>Clear Filters</button>
    </div>{classesQ.isError && <p className="text-sm mt-2">Class list unavailable; filters include classes from scored results.</p>}</div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6"><StatCard label="School Exams" value={totals.exams} sub="with scored results" accent="var(--navy)" /><StatCard label="Attempts" value={totals.attempts} sub="scored submissions" accent="var(--saffron)" /><StatCard label="Average" value={totals.average === null ? '—' : `${totals.average}%`} sub="weighted average in current view" accent="var(--gold)" /><StatCard label="Pass Rate" value={totals.passRate === null ? '—' : `${totals.passRate}%`} sub="33% threshold" accent="var(--forest)" /></div>

    <div className="card mb-5">{resultsQ.isLoading ? <TableSkeleton rows={6} cols={6} /> : results.length === 0 ? <div className="py-12 text-center"><div className="text-4xl mb-3">📊</div><p className="font-display font-bold" style={{ color: 'var(--navy)' }}>{t('कोई परिणाम नहीं', 'No scored results in this view')}</p><p className="text-sm mt-1" style={{ color: 'var(--slate)' }}>Change the filters, or publish and score a school exam to see results.</p></div> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Exam</th><th>Class</th><th>Avg Score</th><th>Pass %</th><th>Attempts</th><th>Action</th></tr></thead><tbody>{results.map((row, i) => { const passPct = Number(row.total_attempts) ? Math.round((Number(row.pass_count) / Number(row.total_attempts)) * 100) : 0; return <tr key={`${row.exam_id}-${row.class_name}-${row.section}-${i}`}><td className="font-semibold">{row.exam_name}</td><td>{classLabel(row)}</td><td><span style={{ color: Number(row.avg_score) >= 75 ? 'var(--forest)' : Number(row.avg_score) >= 50 ? 'var(--saffron)' : '#C62828', fontWeight: 700 }}>{Number(row.avg_score || 0).toFixed(1)}%</span></td><td style={{ color: passPct >= 80 ? 'var(--forest)' : 'var(--saffron)', fontWeight: 700 }}>{passPct}%</td><td>{row.total_attempts}</td><td><button className="text-xs font-semibold px-3 py-1 rounded-lg" style={{ background: 'var(--saffron-pale)', color: 'var(--accent-ink)' }} onClick={() => setSelectedRow(row)}>View Students</button></td></tr>; })}</tbody></table></div>}</div>

    {selectedExamId && <div className="card" id="school-result-detail">{detailQ.isLoading ? <TableSkeleton rows={8} cols={8} /> : detailQ.isError ? <div style={{ color: '#C62828' }}>{apiErrorText(detailQ.error)}</div> : detail ? <><div className="flex flex-wrap items-start justify-between gap-3 mb-4"><div><h3 className="font-display font-bold text-lg" style={{ color: 'var(--navy)' }}>{detail.exam.title}</h3><p className="text-sm font-semibold">{selectedRow && classLabel(selectedRow)}</p><p className="text-xs mt-1" style={{ color: 'var(--slate)' }}>Max marks: {Number(detail.exam.total_questions) * Number(detail.exam.marks_per_question)} · Status: {detail.exam.status}</p></div><div className="flex gap-2"><button className="btn-outline text-xs" disabled={!students.length} onClick={exportDetail}>📥 Export Student Results</button><button className="btn-ghost text-xs" onClick={() => setSelectedRow(null)}>Close</button></div></div><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>School Rank</th><th>Student</th><th>Student ID</th><th>Class</th><th>Marks</th><th>%</th><th>Correct</th><th>Wrong</th><th>Skipped</th></tr></thead><tbody>{students.map((student) => <tr key={student.student_id}><td className="font-bold">{student.rank_school ?? '—'}</td><td className="font-semibold">{student.name}<div className="text-xs font-normal" style={{ color: 'var(--slate)' }}>Roll {student.roll_number || '—'}</div></td><td className="font-mono text-xs">{student.student_code}</td><td>{student.class_name}-{student.section}</td><td className="font-bold">{student.total_marks}</td><td style={{ color: Number(student.percentage) >= 75 ? 'var(--forest)' : Number(student.percentage) >= 33 ? 'var(--saffron)' : '#C62828', fontWeight: 700 }}>{Number(student.percentage || 0).toFixed(1)}%</td><td style={{ color: 'var(--forest)' }}>{student.correct_count}</td><td style={{ color: '#C62828' }}>{student.wrong_count}</td><td>{student.skipped_count}</td></tr>)}</tbody></table>{!students.length && <p className="text-sm py-4">No scored students in this class / section.</p>}</div></> : null}</div>}
  </div>;
}
