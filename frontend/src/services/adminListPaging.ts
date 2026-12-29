import type { ApiEnvelope } from '@/types/api';
export type AdminListParams = Record<string, string | number | undefined>;
export type AdminPageMeta = { page:number; limit:number; total:number; totalPages:number; hasNext:boolean; hasPrev:boolean };
export type AdminListEnvelope<T> = Omit<ApiEnvelope<T>, 'meta'> & { meta?: AdminPageMeta };
// Scoped selectors need every matching row; fail rather than silently truncate.
export async function collectAdminPages<T>(fetchPage:(params:AdminListParams)=>Promise<{data:AdminListEnvelope<T[]>}>, filters:AdminListParams = {}):Promise<T[]> {
  const rows:T[]=[];
  for(let page=1;;page++){
    const {data}=await fetchPage({...filters,page,limit:100});
    if(!data.meta) throw new Error('Missing Admin list pagination metadata');
    rows.push(...data.data);
    if(!data.meta.hasNext) return rows;
  }
}
