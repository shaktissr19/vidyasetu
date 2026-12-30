'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useQuery,useMutation} from '@tanstack/react-query';
import {SectionHeader} from '@/components/ui';
import {getActiveSessions,revokeOtherSessions,setPassword} from '@/services/authService';
import {listSchoolAudit} from '@/services/schoolAcademicService';
import useAuthStore from '@/store/authStore';
import {apiErrorText} from '@/utils/errors';
import toast from 'react-hot-toast';
export default function SecurityPage(){
 const {user,refreshToken,logout}=useAuthStore();const router=useRouter();
 const enabled=user?.role==='SCHOOL_ADMIN';
 const sessions=useQuery({queryKey:['auth-sessions',user?.id],queryFn:()=>getActiveSessions().then(r=>r.data.data),enabled});
 const audit=useQuery({queryKey:['school-audit',user?.id],queryFn:()=>listSchoolAudit().then(r=>r.data.data),enabled});
 const [form,setForm]=useState({current:'',next:'',confirm:''});
 const revoke=useMutation({mutationFn:()=>{if(!refreshToken)throw new Error('Sign in again before managing devices');return revokeOtherSessions(refreshToken);},onSuccess:()=>{toast.success('Other refresh sessions revoked');sessions.refetch();},onError:e=>toast.error(apiErrorText(e))});
 const change=useMutation({mutationFn:()=>setPassword(form.current,form.next),onSuccess:()=>{toast.success('Password changed. Sign in again.');logout();router.replace('/login?role=school');},onError:e=>toast.error(apiErrorText(e))});
 if(!enabled)return <div className="card">School administrator access required.</div>;
 return <div className="space-y-5"><SectionHeader title="Account Security & Audit" sub="Manage school access and review administrative activity."/>
 <div className="card"><div className="flex justify-between flex-wrap gap-3 mb-4"><h2 className="font-bold">Active sign-ins</h2><button className="btn-outline" disabled={revoke.isPending||!refreshToken} onClick={()=>{if(window.confirm('Revoke refresh access for other devices?'))revoke.mutate();}}>Sign out other devices</button></div>{sessions.isError?<p role="alert">{apiErrorText(sessions.error)}</p>:sessions.isLoading?<p>Loading sessions…</p>:sessions.data?.map(s=><div key={s.id} className="py-3 border-b"><div className="font-semibold">{s.deviceInfo||'Unknown device'}</div><p className="text-sm">{s.ipAddress||'—'} · signed in {new Date(s.createdAt).toLocaleString('en-IN')} · refresh expires {new Date(s.expiresAt).toLocaleString('en-IN')}</p></div>)}<p className="text-sm mt-3">Previously issued short-lived access tokens may remain valid until expiry.</p></div>
 <form className="card space-y-3" onSubmit={e=>{e.preventDefault();if(form.next!==form.confirm){toast.error('New passwords do not match');return;}change.mutate();}}><h2 className="font-bold">Change password</h2><label className="block">Current password<input className="input" type="password" autoComplete="current-password" required value={form.current} onChange={e=>setForm({...form,current:e.target.value})}/></label><div className="grid sm:grid-cols-2 gap-3"><label>New password<input className="input" type="password" autoComplete="new-password" required minLength={8} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{8,128}" value={form.next} onChange={e=>setForm({...form,next:e.target.value})}/></label><label>Confirm password<input className="input" type="password" autoComplete="new-password" required value={form.confirm} onChange={e=>setForm({...form,confirm:e.target.value})}/></label></div><button className="btn-primary" disabled={change.isPending}>Change password</button></form>
 <div className="card"><h2 className="font-bold mb-3">Recent school audit events</h2>{audit.isError?<p role="alert">{apiErrorText(audit.error)}</p>:audit.isLoading?<p>Loading audit…</p>:<div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Activity</th><th>Actor</th><th>Time</th></tr></thead><tbody>{audit.data?.map(a=><tr key={a.id}><td>{a.action.replaceAll('_',' ')}</td><td>{a.actor_name||'System'}</td><td>{new Date(a.created_at).toLocaleString('en-IN')}</td></tr>)}</tbody></table>{!audit.data?.length&&<p>No recorded events.</p>}</div>}</div>
 </div>;
}
