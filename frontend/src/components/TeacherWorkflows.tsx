'use client';
import { useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/services/api';
import useAuthStore from '@/store/authStore';
import { apiErrorText } from '@/utils/errors';

type Subject={id:string;name:string;code:string};
type Content={id:string;title:string;topic:string;grade_number:number;board_code:string;media_type:string;body:string|null;subject_id:string;status:string;review_note:string|null;teacher_name:string;has_file:boolean;resource_id:string|null};
type Connection={id:string;teacher_user_id:string;student_user_id:string;teacher_name:string;student_name:string;subject_code:string;status:string;student_consented:boolean;school_consented:boolean;guardian_required:boolean;guardian_consented:boolean;teacher_consented:boolean;platform_approved:boolean;school_id:string|null;review_note:string|null};
type Person={id:string;name:string;subjects?:string[]};
const empty={title:'',subjectId:'',gradeNumber:'',topic:'',boardCode:'',mediaType:'ARTICLE',body:''};
const get=async <T,>(path:string):Promise<T> => (await api.get('/teacher-workflows'+path)).data.data;
const post=async (path:string,data:unknown)=>(await api.post('/teacher-workflows'+path,data)).data;

export default function TeacherWorkflows({ view = 'all' }: { view?: 'all' | 'content' | 'create' }) {
 const router=useRouter();
 const {user,isLoggedIn}=useAuthStore();
 const role=user?.role;
 const teacher=role==='TEACHER', admin=role==='SUPER_ADMIN'||role==='PLATFORM_ADMIN';
 const client=useQueryClient();
 const [message,setMessage]=useState('');
 const [form,setForm]=useState(empty);
 const [file,setFile]=useState<File|null>(null);
 const [rights,setRights]=useState(false);
 const [editing,setEditing]=useState('');
 const [selectedTeacher,setSelectedTeacher]=useState('');
 const [student,setStudent]=useState('');
 const [subject,setSubject]=useState('');
 const [notes,setNotes]=useState<Record<string,string>>({});
 const [confirm,setConfirm]=useState<Record<string,boolean>>({});
 const [guardianStudent,setGuardianStudent]=useState('');
 const [guardianUser,setGuardianUser]=useState('');
 const [verified,setVerified]=useState(false);
 const [expanded,setExpanded]=useState('');
 const [resource,setResource]=useState('');
 const options=useQuery({queryKey:['tw-options'],queryFn:()=>get<{subjects:Subject[];boards:{code:string;name:string}[]}>('/options'),enabled:!!teacher&&!!isLoggedIn});
 const content=useQuery({queryKey:['tw-content'],queryFn:()=>get<Content[]>('/content'),enabled:!!(teacher||admin)&&!!isLoggedIn});
 const connections=useQuery({queryKey:['tw-connections'],queryFn:()=>get<Connection[]>('/connections'),enabled:!!role&&!!isLoggedIn});
 const directory=useQuery({queryKey:['tw-teachers'],queryFn:()=>get<Person[]>('/teachers'),enabled:role==='STUDENT'||role==='SCHOOL_ADMIN'});
 const pupils=useQuery({queryKey:['tw-school-students'],queryFn:()=>get<Person[]>('/school-students'),enabled:role==='SCHOOL_ADMIN'});
 const shared=useQuery({queryKey:['tw-shared',expanded],queryFn:()=>get<{id:string;title:string;public_slug:string}[]>('/connections/'+expanded+'/resources'),enabled:!!expanded});
 const refresh=async()=>{await client.invalidateQueries({queryKey:['tw-content']});await client.invalidateQueries({queryKey:['tw-connections']});await client.invalidateQueries({queryKey:['tw-shared']});};
 const action=useMutation({mutationFn:async(fn:()=>Promise<unknown>)=>fn(),onSuccess:async()=>{setMessage('Saved successfully.');await refresh();},onError:e=>setMessage(apiErrorText(e))});
 const run=(fn:()=>Promise<unknown>)=>{setMessage('');action.mutate(fn);};
 const save=(submit:boolean)=>run(async()=>{
  const data=new FormData();
  Object.entries(form).forEach(([k,v])=>data.append(k,v));
  data.append('submit',String(submit));data.append('rightsConfirmed',String(rights));
  if(file) data.append('file',file);
  const config={headers:{'Content-Type':undefined}};
  if(editing) await api.patch('/teacher-workflows/content/'+editing,data,config);
  else await api.post('/teacher-workflows/content',data,config);
  setForm(empty);setFile(null);setEditing('');setRights(false);
  if(view==='create') router.push('/school/my-content');
 });
 const edit=(c:Content)=>{setEditing(c.id);setForm({title:c.title,topic:c.topic,gradeNumber:String(c.grade_number),boardCode:c.board_code,subjectId:c.subject_id,mediaType:c.media_type,body:c.body||''});setFile(null);setRights(false);document.querySelector('.dash-main')?.scrollTo(0,0);window.scrollTo(0,0);};
 const preview=(id:string)=>run(async()=>{
  const r=await get<{url:string|null;body:string|null}>('/content/'+id+'/preview');
  if(r.url) window.open(r.url,'_blank','noopener,noreferrer');
  else setNotes(n=>({...n,['preview-'+id]:r.body||'No text'}));
 });
 const busy=action.isPending;
 const field='input';
 if(!isLoggedIn) return <main className="p-6"><Link href="/login">Sign in to continue</Link></main>;
 if(view!=='all'&&!teacher) return <p role="alert">This page is available to teachers.</p>;
 const err=(q:{isError:boolean;error:unknown;refetch:()=>unknown})=>q.isError?<p role="alert">{apiErrorText(q.error)} <button className="btn-secondary" onClick={()=>q.refetch()}>Retry</button></p>:null;
 return <main className={view === 'all' ? "mx-auto max-w-5xl p-4 md:p-8 space-y-6 text-slate-900" : "space-y-6 text-slate-900"}>
  <div className="rounded-2xl bg-[#243b63] p-6 text-white"><h1 className="text-2xl md:text-3xl font-bold">{view==='content'?'My Content':view==='create'?'Create content':admin?'Teacher reviews':'Content & teacher connections'}</h1><p className="mt-2 text-slate-100">Manage lessons, approvals and student connections in one place.</p></div>
  {view==='all'&&<p><Link className="btn-secondary" href={teacher||role==='SCHOOL_ADMIN'?'/school/overview':admin?'/admin/analytics':role==='PARENT'?'/parent/dashboard':'/student'}>Back to dashboard</Link></p>}
  {view==='create'&&<p><Link className="btn-secondary" href="/school/my-content">Back to My Content</Link></p>}
  {view==='content'&&<div className="card flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Your drafts and published lessons</h2><p className="text-sm font-semibold" style={{color:'var(--slate)'}}>Manage submissions and track review status.</p></div><Link className="btn-primary" href="/school/my-content/create">Create content</Link></div>}
  {message&&<p role="status" className="rounded-xl border border-blue-300 bg-blue-50 p-3">{message}</p>}
  {teacher&&(view!=='content'||!!editing)&&<section className="rounded-2xl border border-slate-300 vs-card p-5 space-y-4">
   <h2 className="text-xl font-bold">{editing?'Edit submission':'Create or upload content'}</h2>
   {err(options)}
   <form className="grid gap-3 md:grid-cols-2" onSubmit={(e:FormEvent)=>{e.preventDefault();save(true);}}>
    <label>Title<input className={field} required minLength={3} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <label>Topic or keyword<input className={field} required value={form.topic} onChange={e=>setForm({...form,topic:e.target.value})}/></label>
    <label>Subject<select className={field} required value={form.subjectId} onChange={e=>setForm({...form,subjectId:e.target.value})}><option value="">Select subject</option>{options.data?.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Class<select className={field} required value={form.gradeNumber} onChange={e=>setForm({...form,gradeNumber:e.target.value})}><option value="">Select class</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>Class {i+1}</option>)}</select></label>
    <label>Board<select className={field} required value={form.boardCode} onChange={e=>setForm({...form,boardCode:e.target.value})}><option value="">Select board</option>{options.data?.boards.map(b=><option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
    <label>Format<select className={field} value={form.mediaType} onChange={e=>{setForm({...form,mediaType:e.target.value});setFile(null);}}>{['ARTICLE','PDF','AUDIO','VIDEO'].map(t=><option key={t} value={t}>{t==='ARTICLE'?'Text lesson':t}</option>)}</select></label>
    {form.mediaType==='ARTICLE'?<label className="md:col-span-2">Lesson text<textarea className={field} rows={6} value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/></label>:<label className="md:col-span-2">Upload file (up to 50 MB){editing?' · Leave empty to keep existing file':''}<input key={form.mediaType+editing} className={field} type="file" accept={form.mediaType==='PDF'?'application/pdf':form.mediaType==='AUDIO'?'audio/mpeg,audio/mp4,audio/wav,audio/ogg':'video/mp4,video/webm'} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
    <label className="md:col-span-2 flex gap-2 items-start"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/> I have permission to distribute this content on VidyaSetu.</label>
    <div className="md:col-span-2 flex flex-wrap gap-2"><button className="btn-primary" disabled={busy||!rights}>Submit for review</button><button type="button" className="btn-secondary" disabled={busy} onClick={()=>{const f=document.querySelector('form');if(f?.reportValidity()) save(false);}}>Save draft</button>{editing&&<button type="button" className="btn-secondary" onClick={()=>{setEditing('');setForm(empty);setFile(null);}}>Cancel edit</button>}</div>
   </form>
  </section>}
  {view!=='create'&&(teacher||admin)&&<section className="rounded-2xl border border-slate-300 vs-card p-5 space-y-4"><h2 className="text-xl font-bold">{admin?'Content review queue':'My content'}</h2>{err(content)}
   {content.isLoading?<p>Loading…</p>:!content.data?.length?<p>No submissions yet.</p>:content.data.map(c=><article key={c.id} className="rounded-xl border border-slate-300 vs-card p-4 space-y-2">
    <h3 className="font-bold text-lg">{c.title}</h3><p>{c.topic} · Class {c.grade_number} · {c.media_type} · <strong>{c.status}</strong>{admin?' · '+c.teacher_name:''}</p>
    {c.review_note&&<p>Review: {c.review_note}</p>}
    <button className="btn-secondary" disabled={busy} onClick={()=>preview(c.id)}>Preview</button>{notes['preview-'+c.id]&&<pre className="whitespace-pre-wrap">{notes['preview-'+c.id]}</pre>}
    {teacher&&['DRAFT','REJECTED'].includes(c.status)&&<button className="btn-secondary ml-2" onClick={()=>edit(c)}>Edit</button>}
    {admin&&c.status==='SUBMITTED'&&<div className="space-y-2"><textarea className={field} placeholder="Review note / rejection reason" value={notes[c.id]||''} onChange={e=>setNotes({...notes,[c.id]:e.target.value})}/>
     <label className="flex gap-2"><input type="checkbox" checked={!!confirm[c.id]} onChange={e=>setConfirm({...confirm,[c.id]:e.target.checked})}/> Rights and safety checked</label>
     <button className="btn-primary" disabled={busy||!confirm[c.id]} onClick={()=>run(()=>post('/content/'+c.id+'/review',{approve:true,rightsConfirmed:true,note:notes[c.id]}))}>Approve & publish</button>{' '}
     <button className="btn-secondary" disabled={busy||!notes[c.id]?.trim()} onClick={()=>run(()=>post('/content/'+c.id+'/review',{approve:false,note:notes[c.id]}))}>Reject</button>
    </div>}
   </article>)}
  </section>}
  {(role==='STUDENT'||role==='SCHOOL_ADMIN')&&<section className="rounded-2xl border border-slate-300 vs-card p-5 space-y-3">
   <h2 className="text-xl font-bold">Request teacher connection</h2>{err(directory)}{role==='SCHOOL_ADMIN'&&err(pupils)}
   {role==='SCHOOL_ADMIN'&&<label>Student<select className={field} value={student} onChange={e=>setStudent(e.target.value)}><option value="">Select student</option>{pupils.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
   <label>Teacher<select className={field} value={selectedTeacher} onChange={e=>{setSelectedTeacher(e.target.value);setSubject('');}}><option value="">Select teacher</option>{directory.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label>Subject<select className={field} value={subject} onChange={e=>setSubject(e.target.value)}><option value="">Select subject</option>{directory.data?.find(p=>p.id===selectedTeacher)?.subjects?.map(s=><option key={s}>{s}</option>)}</select></label>
   <button className="btn-primary" disabled={busy||!selectedTeacher||!subject||(role==='SCHOOL_ADMIN'&&!student)} onClick={()=>run(()=>post('/connections',{teacherUserId:selectedTeacher,studentUserId:student||undefined,subjectCode:subject}))}>Request connection</button>
  </section>}
  {view!=='create'&&<section className="rounded-2xl border border-slate-300 vs-card p-5 space-y-4"><h2 className="text-xl font-bold">Student connections</h2>
   {view==='content'&&<div className="grid sm:grid-cols-3 gap-3">{[['Total',connections.data?.length||0],['Active',connections.data?.filter(c=>c.status==='ACTIVE').length||0],['Pending',connections.data?.filter(c=>c.status==='PENDING').length||0]].map(([label,count])=><div key={label} className="card"><strong className="text-2xl">{count}</strong><p className="font-semibold" style={{color:'var(--slate)'}}>{label}</p></div>)}</div>}{err(connections)}
   {connections.isLoading?<p>Loading…</p>:!connections.data?.length?<p>No connections yet.</p>:connections.data.map(c=><article key={c.id} className="rounded-xl vs-card border border-slate-300 p-4 space-y-2">
    <h3 className="font-bold">{c.student_name} · {c.teacher_name}</h3><p>{c.subject_code} · {c.status}</p>
    <p className="text-sm">Student {c.student_consented?'✓':'pending'} · Teacher {c.teacher_consented?'✓':'pending'} · School {c.school_id?(c.school_consented?'✓':'pending'):'not required'} · Guardian {c.guardian_required?(c.guardian_consented?'✓':'pending'):'not required'} · Platform {c.platform_approved?'✓':'pending'}</p>
    {c.review_note&&<p>{c.review_note}</p>}
    {c.status==='PENDING'&&!admin&&<button className="btn-primary" disabled={busy} onClick={()=>run(()=>post('/connections/'+c.id+'/action',{action:'CONSENT'}))}>Give consent</button>}
    {c.status==='PENDING'&&admin&&<button className="btn-primary" disabled={busy} onClick={()=>run(()=>post('/connections/'+c.id+'/action',{action:'APPROVE'}))}>Approve</button>}
    {c.status==='PENDING'&&(admin||role==='SCHOOL_ADMIN')&&<><input className={field} placeholder="Rejection reason" value={notes[c.id]||''} onChange={e=>setNotes({...notes,[c.id]:e.target.value})}/><button className="btn-secondary" disabled={busy||!notes[c.id]?.trim()} onClick={()=>run(()=>post('/connections/'+c.id+'/action',{action:'REJECT',note:notes[c.id]}))}>Reject</button></>}
    {['PENDING','ACTIVE'].includes(c.status)&&<button className="btn-secondary" disabled={busy} onClick={()=>run(()=>post('/connections/'+c.id+'/action',{action:'REVOKE'}))}>Revoke</button>}
    {c.status==='ACTIVE'&&!admin&&role!=='SCHOOL_ADMIN'&&<button className="btn-secondary" onClick={()=>setExpanded(expanded===c.id?'':c.id)}>Shared lessons</button>}
    {expanded===c.id&&<div>{err(shared)}{shared.data?.map(r=><p key={r.id}><Link href={'/learn/resource/'+r.public_slug}>{r.title}</Link></p>)}
     {teacher&&<><select className={field} value={resource} onChange={e=>setResource(e.target.value)}><option value="">Select published lesson</option>{content.data?.filter(x=>x.status==='PUBLISHED'&&!!x.resource_id).map(x=><option key={x.id} value={x.resource_id||''}>{x.title}</option>)}</select><button className="btn-primary" disabled={!resource||busy} onClick={()=>run(()=>post('/connections/'+c.id+'/resources',{resourceId:resource}))}>Share lesson</button></>}
    </div>}
   </article>)}
  </section>}
  {admin&&<section className="rounded-2xl border border-slate-300 vs-card p-5 space-y-3"><h2 className="text-xl font-bold">Verify independent guardian</h2><p>Verify the relationship through your established identity process before linking accounts.</p>
   <input className={field} placeholder="Student user ID" value={guardianStudent} onChange={e=>setGuardianStudent(e.target.value)}/><input className={field} placeholder="Guardian user ID" value={guardianUser} onChange={e=>setGuardianUser(e.target.value)}/>
   <label className="flex gap-2"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> Relationship verified</label>
   <button className="btn-primary" disabled={busy||!verified||!guardianStudent||!guardianUser} onClick={()=>run(async()=>{await post('/guardians/verify',{studentUserId:guardianStudent,guardianUserId:guardianUser,verificationConfirmed:true});setVerified(false);})}>Link guardian</button>
  </section>}
 </main>;
}
