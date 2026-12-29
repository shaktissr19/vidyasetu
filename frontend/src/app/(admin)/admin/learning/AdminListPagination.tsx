'use client';
import type { AdminPageMeta } from '@/services/adminListPaging';
export default function AdminListPagination({meta,onPage}:{meta?:AdminPageMeta;onPage:(page:number)=>void}){
  if(!meta) return null;
  return <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',padding:'10px 0'}}>
    <span className="admin-muted" role="status">{meta.total} matching · Page {meta.page} of {Math.max(1,meta.totalPages)}</span>
    <div style={{display:'flex',gap:8}}>
      <button type="button" className="btn-secondary" disabled={!meta.hasPrev} onClick={()=>onPage(meta.page-1)}>Previous</button>
      <button type="button" className="btn-secondary" disabled={!meta.hasNext} onClick={()=>onPage(meta.page+1)}>Next</button>
    </div>
  </div>;
}
