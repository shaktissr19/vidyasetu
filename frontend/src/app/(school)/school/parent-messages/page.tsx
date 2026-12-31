'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { apiErrorText } from '@/utils/errors';
import useAuthStore from '@/store/authStore';

type Conversation = {student_id:string; parent_id:string; parent_name:string; student_name:string; latest_message:string};
type Message = {id:string; sender_id:string; sender_name:string; body:string; created_at:string};

export default function ParentMessagesPage() {
  const user=useAuthStore(s=>s.user);
  const queryClient=useQueryClient();
  const [selected,setSelected]=useState<Conversation | null>(null);
  const [body,setBody]=useState('');
  const [error,setError]=useState('');
  const list=useQuery({queryKey:['teacher-parent-messages'],queryFn:()=>api.get('/school/teacher-parent-messages').then(r=>r.data.data as Conversation[])});
  const path=selected ? `/school/teacher-parent-messages/${selected.student_id}/${selected.parent_id}` : '';
  const messages=useQuery({queryKey:['teacher-parent-conversation',path],queryFn:()=>api.get(path).then(r=>r.data.data as Message[]),enabled:!!path,refetchInterval:15000});
  const send=useMutation({mutationFn:({url,text}:{url:string;text:string})=>api.post(url,{body:text}),onSuccess:async(_response,variables)=>{setBody('');setError('');await queryClient.invalidateQueries({queryKey:['teacher-parent-conversation',variables.url]});await queryClient.invalidateQueries({queryKey:['teacher-parent-messages']});},onError:e=>setError(apiErrorText(e,'Could not send reply'))});
  if(user?.role!=='TEACHER') return <p>Teacher access is required.</p>;
  return <div className="space-y-5"><h1 className="font-display font-extrabold">💬 Parent Messages</h1><p>Reply to parents of students in your assigned class.</p>
    <div className="grid gap-5 lg:grid-cols-[minmax(220px,1fr)_2fr]">
      <section className="card"><h2 className="font-bold mb-3">Conversations</h2>
        {list.isLoading ? <p>Loading…</p> : list.isError ? <div role="alert">{apiErrorText(list.error)} <button className="btn-outline" onClick={()=>list.refetch()}>Retry</button></div> : !list.data?.length ? <p>No parent messages yet.</p> : <div className="space-y-2">{list.data.map(item=><button key={`${item.student_id}-${item.parent_id}`} className="block w-full text-left p-3 rounded-lg" style={{background:selected?.student_id===item.student_id&&selected.parent_id===item.parent_id?'#D4E4F3':'#F1F6FB'}} onClick={()=>{setSelected(item);setBody('');setError('');}}><b>{item.parent_name}</b><p className="text-sm">{item.student_name}</p><p className="text-sm">{item.latest_message}</p></button>)}</div>}
      </section>
      <section className="card"><h2 className="font-bold mb-3">{selected ? `${selected.parent_name} · ${selected.student_name}` : 'Choose a conversation'}</h2>
        {selected && <>{messages.isLoading?<p>Loading…</p>:messages.isError?<div role="alert">{apiErrorText(messages.error)} <button className="btn-outline" onClick={()=>messages.refetch()}>Retry</button></div>:<div className="space-y-2 max-h-96 overflow-y-auto">{messages.data?.map(m=><div key={m.id} className="p-3 rounded-lg" style={{background:m.sender_id===user.id?'#D9EBDD':'#F1F6FB'}}><b>{m.sender_id===user.id?'You':m.sender_name}</b><p className="whitespace-pre-wrap">{m.body}</p><small>{new Date(m.created_at).toLocaleString('en-IN')}</small></div>)}</div>}
          {error && <p role="alert" className="mt-3">{error}</p>}
          <form className="mt-4 flex gap-2" onSubmit={e=>{e.preventDefault();if(body.trim().length>=2)send.mutate({url:path,text:body.trim()});}}><label className="sr-only" htmlFor="parent-reply">Reply</label><input id="parent-reply" className="input" maxLength={1000} value={body} onChange={e=>setBody(e.target.value)} placeholder="Write a reply"/><button className="btn-primary" disabled={send.isPending||body.trim().length<2}>Send</button></form>
        </>}
      </section>
    </div>
  </div>;
}
