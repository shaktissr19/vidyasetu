'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery,useMutation,useQueryClient } from '@tanstack/react-query';
import { SectionHeader } from '@/components/ui';
import useAuthStore from '@/store/authStore';
import { getAcademicSetup,prepareYear,applyRollover,type RolloverMove } from '@/services/schoolAcademicService';
import { schoolGradeLabel,SCHOOL_GRADES } from '@/lib/schoolGrades';
import { apiErrorText } from '@/utils/errors';
import toast from 'react-hot-toast';

export default function AcademicYearPage(){
  const role=useAuthStore(s=>s.user?.role);
  const qc=useQueryClient();
  const q=useQuery({queryKey:['school-academic-setup'],queryFn:()=>getAcademicSetup().then(r=>r.data.data),enabled:role==='SCHOOL_ADMIN'});
  const data=q.data;
  const [moves,setMoves]=useState<Record<string,RolloverMove>>({});
  const [confirmation,setConfirmation]=useState('');
  const prepare=useMutation({mutationFn:()=>prepareYear(data!.currentYear),onSuccess:async()=>{toast.success('Next-year classes prepared');await qc.invalidateQueries({queryKey:['school-academic-setup']});await qc.invalidateQueries({queryKey:['school-classes']});},onError:e=>toast.error(apiErrorText(e))});
  const rollover=useMutation({mutationFn:()=>applyRollover(data!.currentYear,Object.values(moves)),onSuccess:async()=>{toast.success('Academic year advanced. Review teacher assignments, fees and timetables.');setMoves({});setConfirmation('');await qc.invalidateQueries();},onError:e=>toast.error(apiErrorText(e))});
  if(role!=='SCHOOL_ADMIN')return <div className="card">School administrator access required.</div>;
  const destinations=data?.classes.filter(c=>c.academic_year===data.nextYear&&c.is_active)||[];
  const configured=data?.students.filter(s=>{const m=moves[s.id];return m&&(m.outcome!=='MOVE'||m.targetClassId);}).length||0;
  function suggestPlacements(){
    if(!data)return;
    setMoves(previous=>{
      const next={...previous};
      for(const student of data.students){
        if(next[student.id])continue;
        const original=data.classes.find(c=>c.id===student.class_id);
        const gradeIndex=SCHOOL_GRADES.findIndex(g=>g.value===student.grade_level);
        if(gradeIndex<0||gradeIndex===SCHOOL_GRADES.length-1||!original)continue;
        const target=destinations.find(c=>c.class_name===SCHOOL_GRADES[gradeIndex+1].value&&c.section===original.section);
        if(target)next[student.id]={studentId:student.id,outcome:'MOVE',targetClassId:target.id,rollNumber:student.roll_number||undefined};
      }
      return next;
    });
  }
  return <div className="space-y-5">
    <SectionHeader title="Academic Year Management" sub="Prepare classes and explicitly confirm each student's next placement."/>
    {q.isLoading&&<div className="card">Loading academic setup…</div>}{q.isError&&<div className="card" role="alert">{apiErrorText(q.error)} <button className="btn-outline" onClick={()=>q.refetch()}>Retry</button></div>}
    {data&&<>
      <div className="grid sm:grid-cols-3 gap-4"><div className="card"><p>Current session</p><h2 className="text-xl font-bold">{data.currentYear}</h2></div><div className="card"><p>Next session</p><h2 className="text-xl font-bold">{data.nextYear}</h2></div><div className="card"><p>Students prepared</p><h2 className="text-xl font-bold">{configured}/{data.students.length}</h2></div></div>
      <div className="card space-y-3"><h2 className="font-bold text-lg">Prepare next-year classes</h2><p className="text-sm">Copy the current class and section structure without moving students, teachers, invoices or timetables. Create additional sections in Classes & Sections if needed.</p><div className="flex flex-wrap gap-3"><button className="btn-primary" disabled={prepare.isPending||rollover.isPending} onClick={()=>prepare.mutate()}>Prepare {data.nextYear}</button><Link className="btn-outline" href="/school/classes">Manage Classes</Link></div><p className="text-sm">{destinations.length} destination sections configured.</p></div>
      <div className="card"><h2 className="font-bold text-lg mb-2">Student placement</h2><p className="text-sm mb-4">Choose promotion, retention, graduation or transfer for every active student. Permanent IDs and historical records are preserved. Enter new roll numbers if required.</p><div className="flex flex-wrap gap-3 mb-4"><button className="btn-outline" disabled={!destinations.length||rollover.isPending} onClick={suggestPlacements}>Suggest next-grade placements</button><button className="btn-outline" disabled={rollover.isPending||!Object.keys(moves).length} onClick={()=>{if(window.confirm('Clear all proposed placements?'))setMoves({});}}>Clear placements</button></div><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Student</th><th>Current class</th><th>Outcome</th><th>Destination</th><th>New roll</th></tr></thead><tbody>{data.students.map(s=>{const m=moves[s.id];const old=data.classes.find(c=>c.id===s.class_id);return <tr key={s.id}><td className="font-semibold">{s.name}<div className="text-xs">{s.student_code}</div></td><td>{schoolGradeLabel(s.grade_level)}-{old?.section||'—'}</td><td><select aria-label={`Outcome for ${s.name}`} className="input" value={m?.outcome||''} onChange={e=>{const outcome=e.target.value as RolloverMove['outcome'];setMoves(prev=>{const next={...prev};if(!outcome) delete next[s.id];else next[s.id]={studentId:s.id,outcome};return next;});}}><option value="">Select outcome</option><option value="MOVE">Promote / retain</option>{s.grade_level==='12'&&<option value="GRADUATE">Graduate</option>}<option value="TRANSFER">Transfer out</option></select></td><td><select aria-label={`Destination for ${s.name}`} className="input" disabled={m?.outcome!=='MOVE'} value={m?.targetClassId||''} onChange={e=>setMoves(prev=>({...prev,[s.id]:{...prev[s.id],targetClassId:e.target.value}}))}><option value="">Select class</option>{destinations.map(c=><option key={c.id} value={c.id}>{schoolGradeLabel(c.class_name)}-{c.section}</option>)}</select></td><td><input aria-label={`New roll for ${s.name}`} className="input" disabled={m?.outcome!=='MOVE'} value={m?.rollNumber||''} maxLength={20} onChange={e=>setMoves(prev=>({...prev,[s.id]:{...prev[s.id],rollNumber:e.target.value}}))}/></td></tr>})}</tbody></table></div>
      <div className="mt-5 p-4 rounded-xl bg-orange-50"><p className="font-semibold">This changes the active school academic session and archives old classes. Teachers, timetables and fee structures must be configured for the next session.</p><label className="block text-sm mt-2">Type {data.nextYear} to confirm</label><input className="input mt-1 max-w-xs" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><button className="btn-primary mt-3" disabled={rollover.isPending||prepare.isPending||!destinations.length||configured!==data.students.length||confirmation!==data.nextYear} onClick={()=>{if(window.confirm('Advance the school session and apply these student placements?'))rollover.mutate();}}>Advance academic year</button></div></div>
      <div className="card"><h2 className="font-bold mb-3">Previous session changes</h2>{data.history.length?data.history.map((h,i)=><p key={i} className="py-2 border-b">{h.new_value.from} → {h.new_value.to}: {h.new_value.moved} moved, {h.new_value.graduated} graduated, {h.new_value.transferred} transferred · {new Date(h.created_at).toLocaleDateString('en-IN')}</p>):<p>No recorded session changes.</p>}</div>
    </>}
  </div>;
}
