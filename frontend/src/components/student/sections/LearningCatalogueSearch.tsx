'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { getCanonicalLearningCatalogue, type CanonicalLearningResourceSummary } from '@/services/canonicalLearningService';
import { bookmarkLearningResource, removeLearningResourceBookmark } from '@/services/studentService';
import type { ApiEnvelope } from '@/types/api';
import styles from '../StudentPortal.module.css';

type SearchItem = Pick<CanonicalLearningResourceSummary, 'id'|'title'|'title_hi'|'summary'|'resource_type'|'category'|'access_requirement'|'progress_pct'|'is_completed'|'bookmarked'|'is_accessible'|'lock_reason'> & {subject_name?:string|null};
type SearchResult = {items:SearchItem[]; total:number; offset:number; limit:number};

export default function LearningCatalogueSearch({notify}:{notify:(message:string)=>void}) {
  const client = useQueryClient();
  const [draft,setDraft] = useState('');
  const [query,setQuery] = useState('');
  const [subjects,setSubjects] = useState<string[]>([]);
  const [type,setType] = useState('');
  const [saved,setSaved] = useState(false);
  const [offset,setOffset] = useState(0);
  const [busy,setBusy] = useState('');
  const catalogue = useQuery({queryKey:['student-canonical-catalogue'],queryFn:()=>getCanonicalLearningCatalogue().then(r=>r.data.data)});
  const results = useQuery({
    queryKey:['student-learning-search',query,subjects,type,saved,offset],
    queryFn:()=>api.get<ApiEnvelope<SearchResult>>('/student/learning/search',{params:{
      q:query,subjects:subjects.length?subjects.join(','):undefined,type:type||undefined,saved:String(saved),offset,
    }}).then(r=>r.data.data),
  });
  async function toggle(item:SearchItem) {
    setBusy(item.id);
    try {
      if(item.bookmarked) await removeLearningResourceBookmark(item.id);
      else await bookmarkLearningResource(item.id);
      await Promise.all([client.invalidateQueries({queryKey:['student-learning-search']}), client.invalidateQueries({queryKey:['student-learning-home']})]);
      notify(item.bookmarked?'Removed from My Learning':'Added to My Learning');
    } catch { notify('Could not update My Learning. Check your access and try again.'); }
    finally { setBusy(''); }
  }
  return <section className={styles.card} style={{marginBottom:18}}>
    <h2 className={styles.cardTitle}>Find content · My Learning</h2>
    <div className={styles.contentActions}>
      <button className={saved?styles.secondary:styles.primary} aria-pressed={!saved} onClick={()=>{setSaved(false);setOffset(0);}}>Browse catalogue</button>
      <button className={saved?styles.primary:styles.secondary} aria-pressed={saved} onClick={()=>{setSaved(true);setOffset(0);}}>My Learning</button>
    </div>
    <form onSubmit={e=>{e.preventDefault();setQuery(draft.trim());setOffset(0);}} style={{marginTop:12}}>
      <label>Search title, chapter or topic <input className={styles.input} value={draft} maxLength={160} onChange={e=>setDraft(e.target.value)} /></label>
      <button className={styles.primary} type="submit">Search</button>
    </form>
    <details style={{marginTop:12}}><summary>Filter subjects and formats</summary>
      <fieldset><legend>Subjects (select any)</legend>
        {(catalogue.data?.subjects||[]).map(subject=><label key={subject.id} style={{display:'inline-flex',gap:5,margin:6}}>
          <input type="checkbox" checked={subjects.includes(subject.id)} onChange={e=>{setSubjects(old=>e.target.checked?[...old,subject.id]:old.filter(id=>id!==subject.id));setOffset(0);}}/>{subject.name}
        </label>)}
      </fieldset>
      <label>Format <select className={styles.select} value={type} onChange={e=>{setType(e.target.value);setOffset(0);}}>
        <option value="">All formats</option>{['ARTICLE','VIDEO','AUDIO','PDF','WORKSHEET','QUESTION_PAPER','QUIZ','IMAGE'].map(t=><option key={t} value={t}>{t.replaceAll('_',' ')}</option>)}
      </select></label>
    </details>
    {results.isLoading?<p role="status">Loading learning content…</p>:results.isError?<p role="alert">Could not load learning content. <button onClick={()=>results.refetch()}>Retry</button></p>:
      !results.data?.items.length?<p>{saved?'No saved content matches your search.':'No matching content for your class and board.'}</p>:
      <div className={styles.contentGrid} style={{marginTop:14}}>{results.data.items.map(item=><article key={item.id} className={styles.contentItem}>
        <div className={styles.contentType}>{item.resource_type} · {item.subject_name||item.category}</div>
        <h3 className={styles.contentTitle}>{item.title}</h3><p>{item.summary}</p>
        <p className={styles.contentMeta}>Progress: {Math.round(item.progress_pct)}%</p>
        {item.is_accessible||item.bookmarked?<div className={styles.contentActions}>
          {item.is_accessible&&<Link className={styles.miniBtn} href={'/subjects/resource/'+item.id}>Open in VidyaSetu</Link>}
          <button className={styles.miniBtn} disabled={busy===item.id} onClick={()=>toggle(item)}>{item.bookmarked?'Remove from My Learning':'Add to My Learning'}</button>
        </div>:<p role="status">{item.lock_reason||'Access required'}</p>}
      </article>)}</div>}
    {results.data && results.data.total>results.data.limit && <div className={styles.contentActions}>
      <button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-30))}>Previous</button>
      <span>{offset+1}–{Math.min(offset+30,results.data.total)} of {results.data.total}</span>
      <button disabled={offset+30>=results.data.total} onClick={()=>setOffset(offset+30)}>Next</button>
    </div>}
  </section>;
}
