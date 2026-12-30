'use client';
import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {SectionHeader} from '@/components/ui';
import {getSubjects} from '@/services/schoolService';
import {getAcademicSetup,listAssessments,createAssessment,getAssessment,saveMarks,publishAssessment,listTermReports,listReportCandidates,publishTermReport,TERMS,type Term,type Mark,type TermReport} from '@/services/schoolAcademicService';
import {apiErrorText} from '@/utils/errors';
import useAuthStore from '@/store/authStore';
import {schoolGradeLabel} from '@/lib/schoolGrades';
import {PublishedTermReport} from '@/components/school/PublishedTermReport';
import toast from 'react-hot-toast';

export default function AssessmentRecordsPage(){
  const role=useAuthStore(s=>s.user?.role);
  const enabled=role==='SCHOOL_ADMIN';
  const qc=useQueryClient();
  const setup=useQuery({queryKey:['school-academic-setup'],queryFn:()=>getAcademicSetup().then(r=>r.data.data),enabled});
  const subjects=useQuery({queryKey:['school-subjects'],queryFn:()=>getSubjects().then(r=>r.data.data||[]),enabled});
  const list=useQuery({queryKey:['school-manual-assessments'],queryFn:()=>listAssessments().then(r=>r.data.data),enabled});
  const reports=useQuery({queryKey:['school-term-reports'],queryFn:()=>listTermReports().then(r=>r.data.data),enabled});
  const [tab,setTab]=useState<'marks'|'reports'>('marks');
  const [showCreate,setShowCreate]=useState(false);
  const [form,setForm]=useState({classId:'',title:'',subjectCode:'',term:'TERM_1' as Term,date:'',maxMarks:100});
  const [selected,setSelected]=useState('');
  const detail=useQuery({queryKey:['school-manual-assessment',selected],queryFn:()=>getAssessment(selected).then(r=>r.data.data),enabled:enabled&&!!selected});
  const [changes,setChanges]=useState<Record<string,Mark>>({});
  const [reportForm,setReportForm]=useState({studentId:'',classId:'',term:'TERM_1' as Term,remarks:''});
  const candidates=useQuery({queryKey:['school-report-candidates',reportForm.classId,reportForm.term],queryFn:()=>listReportCandidates(reportForm.classId,reportForm.term).then(r=>r.data.data),enabled:enabled&&!!reportForm.classId&&tab==='reports'});
  const [preview,setPreview]=useState<TermReport|null>(null);
  const [filterClass,setFilterClass]=useState('');
  const [filterYear,setFilterYear]=useState('');
  const [filterTerm,setFilterTerm]=useState('');
  const [filterSubject,setFilterSubject]=useState('');
  const allClasses=setup.data?.classes||[];
  const classes=allClasses.filter(c=>c.is_active&&c.academic_year===setup.data?.currentYear);
  const invalidate=async()=>{await qc.invalidateQueries({queryKey:['school-manual-assessments']});await qc.invalidateQueries({queryKey:['school-manual-assessment']});await qc.invalidateQueries({queryKey:['school-term-reports']});await qc.invalidateQueries({queryKey:['school-report-candidates']});};
  const create=useMutation({mutationFn:()=>createAssessment(form),onSuccess:async r=>{toast.success('Draft assessment created');setSelected(r.data.data.id);setChanges({});setShowCreate(false);await invalidate();},onError:e=>toast.error(apiErrorText(e))});
  const marks=useMutation({mutationFn:()=>saveMarks(selected,Object.values(changes).map(m=>({studentId:m.student_id,marks:m.marks===''||m.marks===null?null:Number(m.marks),absent:m.absent,remarks:m.remarks}))),onSuccess:async()=>{toast.success('Marks saved');setChanges({});await invalidate();},onError:e=>toast.error(apiErrorText(e))});
  const publish=useMutation({mutationFn:()=>publishAssessment(selected),onSuccess:async()=>{toast.success('Published results are available to students and linked parents');await invalidate();},onError:e=>toast.error(apiErrorText(e))});
  const reportPublish=useMutation({mutationFn:()=>publishTermReport(reportForm),onSuccess:async()=>{toast.success('Term report published');setReportForm({...reportForm,remarks:''});await invalidate();},onError:e=>toast.error(apiErrorText(e))});
  if(!enabled)return <div className="card">School administrator access required.</div>;
  const rows=(list.data||[]).filter(a=>(!filterClass||a.class_id===filterClass)&&(!filterYear||a.academic_year===filterYear)&&(!filterTerm||a.term===filterTerm)&&(!filterSubject||a.subject_code===filterSubject));
  const students=candidates.data||[];
  const reportClasses=Array.from(new Map((list.data||[]).filter(a=>a.status==='PUBLISHED').map(a=>[a.class_id,a])).values());
  const busy=marks.isPending||publish.isPending;
  return <div className="space-y-5 school-assessment-page">
    <SectionHeader title="Assessment Records & Report Cards" sub="Record classroom exam marks and release reviewed term reports."/>
    <div className="flex flex-wrap gap-2"><button className={tab==='marks'?'btn-primary':'btn-outline'} onClick={()=>setTab('marks')}>Manual exam results</button><button className={tab==='reports'?'btn-primary':'btn-outline'} onClick={()=>setTab('reports')}>Published term reports</button></div>
    {(setup.isError||subjects.isError)&&<div role="alert" className="card">School classes or subjects could not be loaded. <button className="btn-outline" onClick={()=>{setup.refetch();subjects.refetch();}}>Retry</button></div>}
    {tab==='marks'&&<>
      <div className="card"><div className="flex flex-wrap justify-between items-center gap-3 mb-3"><h2 className="font-bold">Classroom assessments</h2><button className="btn-primary" onClick={()=>setShowCreate(v=>!v)}>{showCreate?'Cancel':'+ New assessment'}</button></div>
      {showCreate&&<form className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-5" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <label className="text-sm">Assessment title<input className="input" required minLength={3} maxLength={200} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
        <label className="text-sm">Class / Section<select className="input" required value={form.classId} onChange={e=>setForm({...form,classId:e.target.value})}><option value="">Choose class</option>{classes.map(c=><option key={c.id} value={c.id}>{schoolGradeLabel(c.class_name)}-{c.section}</option>)}</select></label>
        <label className="text-sm">Subject<select className="input" required value={form.subjectCode} onChange={e=>setForm({...form,subjectCode:e.target.value})}><option value="">Choose subject</option>{subjects.data?.map(s=><option key={s.code} value={s.code}>{s.name}</option>)}</select></label>
        <label className="text-sm">Term<select className="input" value={form.term} onChange={e=>setForm({...form,term:e.target.value as Term})}>{Object.entries(TERMS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm">Date<input className="input" type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
        <label className="text-sm">Maximum marks<input className="input" required type="number" min=".01" max="999999" step=".01" value={form.maxMarks} onChange={e=>setForm({...form,maxMarks:Number(e.target.value)})}/></label>
        <button className="btn-primary" disabled={create.isPending}>Create draft</button>
      </form>}
      <div className="grid sm:grid-cols-4 gap-3 mb-3">
      <select aria-label="Filter class" className="input" value={filterClass} onChange={e=>setFilterClass(e.target.value)}><option value="">All classes</option>{Array.from(new Map((list.data||[]).map(a=>[a.class_id,a])).values()).map(a=><option key={a.class_id} value={a.class_id}>{a.class_name}-{a.section} · {a.academic_year}</option>)}</select>
      <select aria-label="Filter year" className="input" value={filterYear} onChange={e=>setFilterYear(e.target.value)}><option value="">All sessions</option>{Array.from(new Set((list.data||[]).map(a=>a.academic_year))).map(y=><option key={y}>{y}</option>)}</select>
      <select aria-label="Filter term" className="input" value={filterTerm} onChange={e=>setFilterTerm(e.target.value)}><option value="">All terms</option>{Object.entries(TERMS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Filter subject" className="input" value={filterSubject} onChange={e=>setFilterSubject(e.target.value)}><option value="">All subjects</option>{subjects.data?.map(s=><option key={s.code} value={s.code}>{s.name}</option>)}</select>
      </div>
      {list.isError?<div role="alert">{apiErrorText(list.error)}</div>:list.isLoading?<p>Loading assessments…</p>:<div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Assessment</th><th>Class</th><th>Term</th><th>Marks recorded</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(a=><tr key={a.id}><td>{a.title}<div className="text-xs">{a.subject_code}</div></td><td>{a.class_name}-{a.section} · {a.academic_year}</td><td>{TERMS[a.term]}</td><td>{a.recorded}/{a.students}</td><td>{a.status}</td><td><button className="btn-outline text-xs" onClick={()=>{if(Object.keys(changes).length&&!window.confirm('Discard unsaved marks?'))return;setSelected(a.id);setChanges({});}}>{a.status==='DRAFT'?'Enter marks':'View marks'}</button></td></tr>)}</tbody></table>{!rows.length&&<p className="text-center py-6">No assessments match the filters.</p>}</div>}</div>
      {selected&&<div className="card">{detail.isError?<p role="alert">{apiErrorText(detail.error)}</p>:detail.isLoading?<p>Loading student roster…</p>:detail.data&&<>
        <h2 className="font-bold text-lg mb-2">{detail.data.assessment.title}</h2><p className="text-sm mb-3">Maximum marks: {detail.data.assessment.max_marks} · {detail.data.assessment.status}</p>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Student</th><th>Marks</th><th>Absent</th><th>Remarks</th></tr></thead><tbody>{detail.data.marks.map(row=>{const m=changes[row.student_id]||row;const locked=busy||detail.data.assessment.status==='PUBLISHED';const update=(v:Partial<Mark>)=>setChanges(prev=>({...prev,[row.student_id]:{...m,...v}}));return <tr key={row.student_id}><td>{row.student_name}<div className="text-xs">{row.roll_number||'—'}</div></td><td><input className="input" aria-label={`Marks for ${row.student_name}`} type="number" min="0" max={detail.data.assessment.max_marks} step=".01" disabled={locked||m.absent} value={m.marks??''} onChange={e=>update({marks:e.target.value})}/></td><td><input type="checkbox" aria-label={`Absent: ${row.student_name}`} checked={m.absent} disabled={locked} onChange={e=>update({absent:e.target.checked,marks:e.target.checked?null:m.marks})}/></td><td><input className="input" aria-label={`Remarks for ${row.student_name}`} maxLength={500} value={m.remarks} disabled={locked} onChange={e=>update({remarks:e.target.value})}/></td></tr>})}</tbody></table></div>
        {detail.data.assessment.status==='DRAFT'&&<div className="flex flex-wrap gap-3 mt-4"><button className="btn-primary" disabled={busy||!Object.keys(changes).length} onClick={()=>marks.mutate()}>Save draft marks</button><button className="btn-outline" disabled={busy||!!Object.keys(changes).length||detail.data.marks.some(m=>m.marks===null&&!m.absent)} onClick={()=>{if(window.confirm('Confirm that marks have been reviewed. Publish and lock these scores for students and parents?'))publish.mutate();}}>Review & publish</button></div>}
      </>}</div>}
    </>}
    {tab==='reports'&&<>
      <form className="card space-y-3" onSubmit={e=>{e.preventDefault();if(window.confirm('Publish an immutable term report based on released classroom assessments?'))reportPublish.mutate();}}>
        <h2 className="font-bold">Publish student term report</h2><p className="text-sm">Uses published manual assessments for the selected term. Online exam results remain available in the separate online-results view.</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <label>Class<select required className="input" value={reportForm.classId} onChange={e=>setReportForm({...reportForm,classId:e.target.value,studentId:''})}><option value="">Choose class</option>{reportClasses.map(c=><option key={c.class_id} value={c.class_id}>{schoolGradeLabel(c.class_name)}-{c.section} · {c.academic_year}</option>)}</select></label>
          <label>Student<select required className="input" value={reportForm.studentId} onChange={e=>setReportForm({...reportForm,studentId:e.target.value})}><option value="">Choose student</option>{students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.student_code}</option>)}</select></label>
          <label>Term<select className="input" value={reportForm.term} onChange={e=>setReportForm({...reportForm,term:e.target.value as Term,studentId:''})}>{Object.entries(TERMS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        </div><label className="block">School remarks<textarea className="input" maxLength={1000} value={reportForm.remarks} onChange={e=>setReportForm({...reportForm,remarks:e.target.value})}/></label>{candidates.isError&&<p role="alert">{apiErrorText(candidates.error)}</p>}{reportForm.classId&&!candidates.isLoading&&!students.length&&!candidates.isError&&<p>No unpublished reports with released marks in this class and term.</p>}<button className="btn-primary" disabled={reportPublish.isPending||candidates.isFetching||!reportForm.studentId}>Review & publish report</button>
      </form>
      <div className="card"><h2 className="font-bold mb-3">Released term reports</h2>{reports.isError?<p role="alert">{apiErrorText(reports.error)}</p>:reports.isLoading?<p>Loading reports…</p>:<div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Student</th><th>Class</th><th>Term</th><th>Session</th><th>Action</th></tr></thead><tbody>{(reports.data||[]).map(r=><tr key={r.id}><td>{r.snapshot.identity.student_name}</td><td>{r.snapshot.identity.class_name}-{r.snapshot.identity.section}</td><td>{TERMS[r.term]}</td><td>{r.academic_year}</td><td><button className="btn-outline" onClick={()=>setPreview(r)}>View report</button></td></tr>)}</tbody></table>{!reports.data?.length&&<p>No published term reports.</p>}</div>}</div>
      {preview&&<PublishedTermReport report={preview}/>}
    </>}
  </div>;
}
