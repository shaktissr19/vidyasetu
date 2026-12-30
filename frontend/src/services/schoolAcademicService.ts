import api from './api';
import type { ApiEnvelope } from '@/types/api';
export type Term = 'TERM_1' | 'TERM_2' | 'ANNUAL';
export const TERMS: Record<Term,string> = {TERM_1:'Term 1',TERM_2:'Term 2',ANNUAL:'Annual'};
export type AcademicClass={id:string;class_name:string;section:string;academic_year:string;is_active:boolean};
export type AcademicStudent={id:string;student_code:string;name:string;class_id:string;roll_number:string|null;grade_level:string;academic_year:string};
export type RolloverMove={studentId:string;outcome:'MOVE'|'GRADUATE'|'TRANSFER';targetClassId?:string;rollNumber?:string};
export type AcademicSetup={currentYear:string;nextYear:string;classes:AcademicClass[];students:AcademicStudent[];history:{action:string;new_value:{from:string;to:string;moved:number;graduated:number;transferred:number};created_at:string}[]};
export interface Assessment {id:string;class_id:string;class_name:string;section:string;academic_year:string;title:string;subject_code:string;term:Term;assessment_date:string;max_marks:number|string;status:'DRAFT'|'PUBLISHED';students?:number;recorded?:number}
export interface Mark {student_id:string;student_name:string;roll_number:string|null;marks:number|string|null;absent:boolean;remarks:string}
export interface ManualResult {exam_id:string;exam_name:string;subject_codes:string[];start_time:string;marks_obtained:number|string|null;max_marks:number|string;absent:boolean;remarks:string;term:Term}
export interface TermReport {id:string;academic_year:string;term:Term;remarks:string;published_at:string;snapshot:{identity:{school_name:string;student_name:string;student_code:string;class_name:string;section:string};marks:{id:string;title:string;subject_code:string;assessment_date:string;max_marks:number|string;marks:number|string|null;absent:boolean;remarks:string}[]}}
export type AuditRow={id:string;action:string;entity_type:string;entity_id:string;created_at:string;actor_name:string|null};
const base='/school/academic-operations';
export const getAcademicSetup=()=>api.get<ApiEnvelope<AcademicSetup>>(base+'/year');
export const prepareYear=(expectedYear:string)=>api.post(base+'/year/prepare',{expectedYear});
export const applyRollover=(expectedYear:string,moves:RolloverMove[])=>api.post(base+'/year/rollover',{expectedYear,moves});
export const listAssessments=()=>api.get<ApiEnvelope<Assessment[]>>(base+'/assessments');
export const createAssessment=(payload:{classId:string;title:string;subjectCode:string;term:Term;date:string;maxMarks:number})=>api.post<ApiEnvelope<Assessment>>(base+'/assessments',payload);
export const getAssessment=(id:string)=>api.get<ApiEnvelope<{assessment:Assessment;marks:Mark[]}>>(base+'/assessments/'+id);
export const saveMarks=(id:string,marks:{studentId:string;marks:number|null;absent:boolean;remarks:string}[])=>api.put(base+'/assessments/'+id+'/marks',{marks});
export const publishAssessment=(id:string)=>api.post(base+'/assessments/'+id+'/publish',{reviewConfirmed:true});
export const listReportCandidates=(classId:string,term:Term)=>api.get<ApiEnvelope<{id:string;name:string;student_code:string}[]>>(base+'/term-reports/candidates',{params:{classId,term}});
export const listTermReports=()=>api.get<ApiEnvelope<TermReport[]>>(base+'/term-reports');
export const publishTermReport=(payload:{studentId:string;classId:string;term:Term;remarks:string})=>api.post(base+'/term-reports',{...payload,reviewConfirmed:true});
export const listSchoolAudit=()=>api.get<ApiEnvelope<AuditRow[]>>(base+'/audit');
export const uploadSchoolLogo=(file:File)=>{const body=new FormData();body.append('image',file);return api.post<ApiEnvelope<{logo_url:string}>>(base+'/logo',body,{headers:{'Content-Type':'multipart/form-data'}});};
