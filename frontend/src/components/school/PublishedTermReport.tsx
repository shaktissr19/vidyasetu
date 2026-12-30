'use client';
import {TERMS,type TermReport,type ManualResult} from '@/services/schoolAcademicService';
export function PublishedTermReport({report}:{report:TermReport}){
  const identity=report.snapshot.identity;
  const scores=report.snapshot.marks;
  const graded=scores.filter(m=>!m.absent&&m.marks!==null);
  const max=graded.reduce((n,m)=>n+Number(m.max_marks),0);const obtained=graded.reduce((n,m)=>n+Number(m.marks),0);
  return <article className="card published-term-report my-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-lg">{identity.school_name} — {TERMS[report.term]} Report</h2><p>{identity.student_name} · {identity.student_code} · Class {identity.class_name}-{identity.section} · {report.academic_year}</p></div><button className="btn-outline print:hidden" onClick={()=>window.print()}>Print / Save PDF</button></div>
  <div className="overflow-x-auto mt-4"><table className="tbl"><thead><tr><th>Assessment</th><th>Subject</th><th>Marks</th><th>Remarks</th></tr></thead><tbody>{scores.map(m=><tr key={m.id}><td>{m.title}</td><td>{m.subject_code}</td><td>{m.absent?'Absent':`${m.marks}/${m.max_marks}`}</td><td>{m.remarks||'—'}</td></tr>)}</tbody></table></div>
  <p className="font-semibold mt-3">Scored assessments: {obtained}/{max} {max>0?`(${(obtained/max*100).toFixed(1)}%)`:''}</p><p className="text-xs">Absences are reported separately and excluded from this calculation.</p>{report.remarks&&<p className="mt-3">School remarks: {report.remarks}</p>}<p className="text-xs mt-3">Published {new Date(report.published_at).toLocaleDateString('en-IN')}</p></article>
}
export function ReleasedManualResults({results=[],reports=[]}:{results?:ManualResult[];reports?:TermReport[]}){
  if(!results.length&&!reports.length)return null;
  return <section className="mt-5">{!!results.length&&<div className="card"><h2 className="font-bold mb-3">Released classroom assessments</h2><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Assessment</th><th>Term</th><th>Subject</th><th>Marks</th><th>Remarks</th></tr></thead><tbody>{results.map(r=><tr key={r.exam_id}><td>{r.exam_name}</td><td>{TERMS[r.term]}</td><td>{r.subject_codes.join(', ')}</td><td>{r.absent?'Absent':`${r.marks_obtained}/${r.max_marks}`}</td><td>{r.remarks||'—'}</td></tr>)}</tbody></table></div></div>}{reports.map(r=><PublishedTermReport key={r.id} report={r}/>)}</section>
}
