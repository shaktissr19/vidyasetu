import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { randomUUID, createHash } from 'crypto';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { query, transaction } from '../config/db';
import { s3, BUCKET, getDownloadUrl, deleteObject } from '../config/s3';
import { scanImportedAsset } from '../services/learningSourceAcquisition.service';
import { requirePlatformCapability } from '../services/platformAdminAccess.service';
import type { PoolClient } from 'pg';
import * as R from '../utils/response';

const router = Router();
router.use(authenticate);
const wrap = (fn: (req: Request,res: Response) => Promise<unknown>) => (req: Request,res: Response,next: NextFunction) => { fn(req,res).catch(error=>next(error instanceof z.ZodError ? fail(error.issues.map(i=>i.message).join('; ')) : error)); };
const fail = (message: string,statusCode=400) => Object.assign(new Error(message),{statusCode});
const uuid = (v: unknown) => z.string().uuid().parse(v);
const user = (req: Request) => req.user!.userId;
async function notify(c:PoolClient, userId:string, title:string, body:string, refId:string, key:string) {
 await c.query(`INSERT INTO notifications(user_id,type,channel,title,body,reference_id,reference_type,dedupe_key,action_path)
 VALUES($1,'SYSTEM','IN_APP',$2,$3,$4,'TEACHER_WORKFLOW',$5,'/teacher-workflows') ON CONFLICT DO NOTHING`,
 [userId,title,body,refId,key]);
}
async function notifyReviewers(c:PoolClient, refId:string, title:string) {
 const {rows}=await c.query(`SELECT id FROM users WHERE status='ACTIVE' AND role='SUPER_ADMIN'
 UNION SELECT u.id FROM users u JOIN platform_admin_permissions p ON p.user_id=u.id
 WHERE u.status='ACTIVE' AND u.role='PLATFORM_ADMIN' AND p.permission='TEACHER_REVIEW'`);
 for(const r of rows) await notify(c,r.id,title,'Open Teacher reviews to review this request.',refId,'review-request-'+refId+'-'+Date.now());
}
const isAdmin = (req: Request) => ['SUPER_ADMIN','PLATFORM_ADMIN'].includes(req.user!.role);
const admin = [authorize('SUPER_ADMIN','PLATFORM_ADMIN'),requirePlatformCapability('TEACHER_REVIEW')];
const contentSchema = z.object({
 title:z.string().trim().min(3).max(300), subjectId:z.string().uuid(), gradeNumber:z.coerce.number().int().min(1).max(12),
 topic:z.string().trim().min(2).max(220), boardCode:z.string().trim().min(2).max(30),
 mediaType:z.enum(['ARTICLE','PDF','AUDIO','VIDEO']), body:z.string().max(100000).optional(),
 submit:z.enum(['true','false']).optional(), rightsConfirmed:z.enum(['true','false']).optional()
});
const types: Record<string,string> = {'application/pdf':'PDF','audio/mpeg':'AUDIO','audio/mp4':'AUDIO','audio/wav':'AUDIO','audio/ogg':'AUDIO','video/mp4':'VIDEO','video/webm':'VIDEO'};
const upload = multer({storage:multer.memoryStorage(), limits:{fileSize:50*1024*1024,files:1,fields:12}}).single('file');
function checkBytes(bytes:Buffer,mime:string) {
 if (!bytes.length) throw fail('Empty file');
 const hex=bytes.subarray(0,12).toString('hex');
 const valid = mime==='application/pdf' ? hex.startsWith('255044462d')
 : mime==='video/mp4'||mime==='audio/mp4' ? bytes.subarray(4,8).toString()==='ftyp'
 : mime==='video/webm' ? hex.startsWith('1a45dfa3')
 : mime==='audio/wav' ? bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WAVE'
 : mime==='audio/ogg' ? bytes.subarray(0,4).toString()==='OggS'
 : mime==='audio/mpeg' ? bytes.subarray(0,3).toString()==='ID3' || (bytes[0]===255 && (bytes[1]&224)===224) : false;
 if (!valid) throw fail('File contents do not match the selected media type');
}
router.get('/options',wrap(async (_req,res) => {
 const [subjects,boards]=await Promise.all([query('SELECT id,name,code FROM subjects WHERE is_active ORDER BY name'),query('SELECT code,name FROM education_boards WHERE is_active ORDER BY name')]);
 return R.ok(res,{subjects:subjects.rows,boards:boards.rows});
}));
router.get('/content',authorize('TEACHER','SUPER_ADMIN','PLATFORM_ADMIN'), (req,res,next) => isAdmin(req) ? requirePlatformCapability('TEACHER_REVIEW')(req,res,next) : next(),wrap(async (req,res) => {
 const admin=isAdmin(req);
 const {rows}=await query(`SELECT c.id,c.title,c.topic,c.grade_number,c.board_code,c.media_type,c.body,c.status,c.review_note,c.resource_id,c.subject_id,s.name subject_name,c.teacher_user_id,u.name teacher_name,c.updated_at,c.storage_key IS NOT NULL AS has_file
 FROM teacher_content_submissions c JOIN subjects s ON s.id=c.subject_id JOIN users u ON u.id=c.teacher_user_id
 WHERE ($1::boolean AND c.status IN ('SUBMITTED','REJECTED','PUBLISHED')) OR c.teacher_user_id=$2::uuid ORDER BY c.updated_at DESC`,[admin,user(req)]);
 return R.ok(res,rows);
}));
router.post('/content',authorize('TEACHER'),upload,wrap(async (req,res) => {
 const p=contentSchema.parse(req.body);
 const submit=p.submit==='true';
 if (submit && p.rightsConfirmed!=='true') throw fail('Confirm you have permission to distribute this content');
 if (submit && p.mediaType==='ARTICLE' && !p.body?.trim()) throw fail('Lesson text is required');
 if (p.mediaType==='ARTICLE' && req.file) throw fail('Text lessons cannot contain an uploaded file');
 if (req.file && types[req.file.mimetype]!==p.mediaType) throw fail('File type does not match selected media');
 if (submit && p.mediaType!=='ARTICLE' && !req.file) throw fail('Upload a file before submitting');
 const {rows:[valid]}=await query('SELECT EXISTS(SELECT 1 FROM subjects WHERE id=$1 AND is_active) AND EXISTS(SELECT 1 FROM education_boards WHERE code=$2 AND is_active) AS valid',[p.subjectId,p.boardCode]);
 if (!valid.valid) throw fail('Invalid subject or board');
 let key:string|null=null;
 if (req.file) {
  checkBytes(req.file.buffer,req.file.mimetype);
  await scanImportedAsset(req.file.buffer);
  key='learning/teacher/'+randomUUID();
  await s3.putObject({Bucket:BUCKET,Key:key,Body:req.file.buffer,ContentType:req.file.mimetype,Metadata:{sha256:createHash('sha256').update(req.file.buffer).digest('hex')}}).promise();
 }
 try {
  const row=await transaction(async c=>{
   const {rows:[r]}=await c.query(`INSERT INTO teacher_content_submissions(teacher_user_id,title,subject_id,grade_number,topic,board_code,media_type,body,storage_key,mime_type,status)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id,status`,[user(req),p.title,p.subjectId,p.gradeNumber,p.topic,p.boardCode,p.mediaType,p.body||null,key,req.file?.mimetype||null,submit?'SUBMITTED':'DRAFT']);
   if(submit) await notifyReviewers(c,r.id,'Teacher content submitted');
   return r;
  });
  return R.created(res,row);
 } catch(e) { if(key) await deleteObject(key).catch(()=>undefined); throw e; }
}));
router.get('/content/:id/preview',authorize('TEACHER','SUPER_ADMIN','PLATFORM_ADMIN'), (req,res,next) => isAdmin(req) ? requirePlatformCapability('TEACHER_REVIEW')(req,res,next) : next(),wrap(async (req,res) => {
 const {rows:[row]}=await query('SELECT body,storage_key FROM teacher_content_submissions WHERE id=$1 AND ($2::boolean OR teacher_user_id=$3)',[uuid(req.params.id),isAdmin(req),user(req)]);
 if (!row) throw fail('Submission not found',404);
 return R.ok(res,{body:row.body,url:row.storage_key?await getDownloadUrl(row.storage_key,300):null});
}));
router.patch('/content/:id',authorize('TEACHER'),upload,wrap(async (req,res) => {
 const p=contentSchema.parse(req.body); const id=uuid(req.params.id); const submit=p.submit==='true';
 if(submit && p.rightsConfirmed!=='true') throw fail('Confirm distribution permission');
 if(req.file && types[req.file.mimetype]!==p.mediaType) throw fail('File type does not match selected media');
 if(req.file) { checkBytes(req.file.buffer,req.file.mimetype); await scanImportedAsset(req.file.buffer); }
 let key:string|null=null;
 if(req.file) { key='learning/teacher/'+randomUUID(); await s3.putObject({Bucket:BUCKET,Key:key,Body:req.file.buffer,ContentType:req.file.mimetype}).promise(); }
 try {
  const result=await transaction(async c => {
   const {rows:[old]}=await c.query('SELECT * FROM teacher_content_submissions WHERE id=$1 AND teacher_user_id=$2 FOR UPDATE',[id,user(req)]);
   if(!old || !['DRAFT','REJECTED'].includes(old.status)) throw fail('Only your drafts or rejected submissions can be edited',409);
   if(p.mediaType==='ARTICLE' && key) throw fail('Text lessons cannot contain files');
   const finalKey=p.mediaType==='ARTICLE'?null:key||(old.media_type===p.mediaType?old.storage_key:null);
   if(submit && (p.mediaType==='ARTICLE'?!p.body?.trim():!finalKey)) throw fail('Add lesson text or a media file before submitting');
   const {rows:[valid]}=await c.query('SELECT EXISTS(SELECT 1 FROM subjects WHERE id=$1 AND is_active) AND EXISTS(SELECT 1 FROM education_boards WHERE code=$2 AND is_active) AS valid',[p.subjectId,p.boardCode]);
   if(!valid.valid) throw fail('Invalid subject or board');
   await c.query(`UPDATE teacher_content_submissions SET title=$2,subject_id=$3,grade_number=$4,topic=$5,board_code=$6,media_type=$7,body=$8,storage_key=$9,mime_type=$10,status=$11,review_note=NULL,updated_at=now() WHERE id=$1`,[id,p.title,p.subjectId,p.gradeNumber,p.topic,p.boardCode,p.mediaType,p.body||null,finalKey,key?req.file!.mimetype:finalKey?old.mime_type:null,submit?'SUBMITTED':'DRAFT']);
   if(submit) await notifyReviewers(c,id,'Teacher content resubmitted');
   return {oldKey:old.storage_key,finalKey};
  });
  if(result.oldKey && result.oldKey!==result.finalKey) await deleteObject(result.oldKey).catch(()=>undefined);
  return R.ok(res,{id});
 } catch(e) { if(key) await deleteObject(key).catch(()=>undefined); throw e; }
}));
router.post('/content/:id/review',...admin,wrap(async (req,res) => {
 const p=z.object({approve:z.boolean(),note:z.string().trim().max(3000).optional(),rightsConfirmed:z.boolean().optional()}).parse(req.body);
 if(!p.approve && !p.note) throw fail('A rejection reason is required');
 if(p.approve && !p.rightsConfirmed) throw fail('Confirm content rights and safety before publication');
 const id=uuid(req.params.id);
 await transaction(async c => {
  const {rows:[s]}=await c.query('SELECT * FROM teacher_content_submissions WHERE id=$1 FOR UPDATE',[id]);
  if(!s || s.status!=='SUBMITTED') throw fail('Submission is not awaiting review',409);
  let resourceId:string|null=null;
  if(p.approve) {
   if(s.media_type==='ARTICLE'?!s.body?.trim():!s.storage_key) throw fail('Content is incomplete');
   const {rows:[src]}=await c.query("SELECT id FROM learning_content_sources WHERE code='VIDYASETU_ORIGINAL' AND is_active");
   if(!src) throw fail('Original content source is unavailable',503);
   const {rows:[r]}=await c.query(`INSERT INTO learning_resources(public_slug,title,body_markdown,resource_type,category,visibility,review_status,language,class_min,class_max,subject_id,source_id,licence,attribution_text,file_key,access_requirement,created_by,reviewed_by,reviewed_at,published_at,delivery_mode,rights_status,rights_verified_by,rights_verified_at,topic_label)
   VALUES($1,$2,$3,$4::learning_resource_type,'ACADEMIC','PUBLIC','PUBLISHED','en',$5,$5,$6,$7,'VIDYASETU_ORIGINAL',$8,$9,'PUBLIC',$10,$11,now(),now(),'VIDYASETU_ORIGINAL','VERIFIED',$11,now(),$12) RETURNING id`,
   ['teacher-'+id,s.title,s.body,s.media_type,s.grade_number,s.subject_id,src.id,'Teacher contribution',s.storage_key,s.teacher_user_id,user(req),s.topic]);
   resourceId=r.id;
   const {rows:[asset]}=await c.query(`INSERT INTO learning_content_assets
    (resource_id,asset_kind,delivery_mode,provider_code,storage_key,mime_type,processing_status,rights_status,licence,attribution_text,verified_by,verified_at,created_by,metadata)
    VALUES($1,$2,'VIDYASETU_ORIGINAL','TEACHER_CREATED',$3,$4,$5,'VERIFIED','VIDYASETU_ORIGINAL','Teacher contribution',$6,now(),$7,$8::jsonb) RETURNING id`,
    [r.id,s.media_type,s.storage_key,s.mime_type,s.storage_key?'READY':'METADATA_ONLY',user(req),s.teacher_user_id,JSON.stringify({submissionId:id,topic:s.topic})]);
   await c.query('UPDATE learning_resources SET asset_id=$2 WHERE id=$1',[r.id,asset.id]);
   await c.query('INSERT INTO learning_resource_boards(resource_id,board_id) SELECT $1,id FROM education_boards WHERE code=$2',[r.id,s.board_code]);
   await c.query('INSERT INTO learning_resource_grades(resource_id,grade_id) SELECT $1,id FROM education_grade_levels WHERE code=$2',[r.id,'CLASS_'+s.grade_number]);
   await c.query("INSERT INTO learning_resource_reviews(resource_id,reviewer_id,to_status,review_note) VALUES($1,$2,'PUBLISHED',$3)",[r.id,user(req),p.note||'Teacher content reviewed and approved']);
  }
  await c.query('UPDATE teacher_content_submissions SET status=$2,review_note=$3,reviewed_by=$4,resource_id=$5,updated_at=now() WHERE id=$1',[id,p.approve?'PUBLISHED':'REJECTED',p.note||null,user(req),resourceId]);
  await notify(c,s.teacher_user_id,p.approve?'Content published':'Content needs changes',p.note||'Your content was approved and published.',id,'teacher-review-'+id+'-'+Date.now());
  return s;
 });
 return R.ok(res,{status:p.approve?'PUBLISHED':'REJECTED'});
}));

router.get('/teachers',authorize('STUDENT','SCHOOL_ADMIN'),wrap(async (req,res) => {
 const {rows}=await query(`SELECT u.id,u.name,ARRAY(SELECT DISTINCT ta.subject_code FROM teacher_assignments ta JOIN schools sc ON sc.id=ta.school_id AND sc.academic_year=ta.academic_year WHERE ta.teacher_id=t.id) subjects
 FROM teachers t JOIN users u ON u.id=t.user_id JOIN schools s ON s.id=t.school_id WHERE t.status='ACTIVE' AND u.status='ACTIVE' AND s.status='ACTIVE' AND ($1::uuid IS NULL OR t.school_id=$1) ORDER BY u.name`,[req.user!.schoolId||null]);
 return R.ok(res,rows);
}));
router.get('/connections',wrap(async (req,res) => {
 const role=req.user!.role;
 if(!['TEACHER','STUDENT','PARENT','SCHOOL_ADMIN','SUPER_ADMIN','PLATFORM_ADMIN'].includes(role)) throw fail('Forbidden',403);
 if(role==='PLATFORM_ADMIN') {
  const {rows:[p]}=await query("SELECT 1 FROM platform_admin_permissions WHERE user_id=$1 AND permission='TEACHER_REVIEW'",[user(req)]);
  if(!p) throw fail('Review permission required',403);
 }
 const {rows}=await query(`SELECT c.*,t.name teacher_name,s.name student_name FROM teacher_student_connections c
 JOIN users t ON t.id=c.teacher_user_id JOIN users s ON s.id=c.student_user_id
 WHERE ($1 IN ('SUPER_ADMIN','PLATFORM_ADMIN')) OR c.teacher_user_id=$2 OR c.student_user_id=$2
 OR ($1='SCHOOL_ADMIN' AND c.school_id=$3)
 OR ($1='PARENT' AND (EXISTS(SELECT 1 FROM verified_independent_guardians g WHERE g.student_user_id=c.student_user_id AND g.guardian_user_id=$2)
 OR EXISTS(SELECT 1 FROM parent_student_links l JOIN students st ON st.id=l.student_id WHERE st.user_id=c.student_user_id AND l.parent_user_id=$2)))
 ORDER BY c.updated_at DESC`,[role,user(req),req.user!.schoolId||null]);
 return R.ok(res,rows);
}));
router.post('/connections',authorize('STUDENT','SCHOOL_ADMIN'),wrap(async (req,res) => {
 const p=z.object({teacherUserId:z.string().uuid(),studentUserId:z.string().uuid().optional(),subjectCode:z.string().trim().min(2).max(20)}).parse(req.body);
 const student=req.user!.role==='STUDENT'?user(req):uuid(p.studentUserId);
 const result=await transaction(async c=>{
  const {rows:[t]}=await c.query(`SELECT t.id,t.school_id FROM teachers t JOIN users u ON u.id=t.user_id JOIN schools s ON s.id=t.school_id WHERE t.user_id=$1 AND t.status='ACTIVE' AND u.status='ACTIVE' AND s.status='ACTIVE'`,[p.teacherUserId]);
  const {rows:[st]}=await c.query("SELECT id,role,status FROM users WHERE id=$1",[student]);
  if(!t || !st || st.role!=='STUDENT' || st.status!=='ACTIVE') throw fail('Active teacher and student required');
  const {rows:[enrol]}=await c.query(`SELECT st.id,st.school_id,st.class_id,st.date_of_birth,st.school_link_status FROM students st LEFT JOIN schools sc ON sc.id=st.school_id AND sc.academic_year=st.academic_year WHERE st.user_id=$1 AND st.status='ACTIVE' AND (st.school_id IS NULL OR (sc.id IS NOT NULL AND st.school_link_status='APPROVED'))`,[student]);
  if(!enrol) throw fail('Complete student profile and school verification before requesting a connection',409);
  if(req.user!.role==='SCHOOL_ADMIN' && (!enrol || enrol.school_id!==req.user!.schoolId)) throw fail('Student is outside your school',403);
  if(enrol.school_id && enrol.school_id!==t.school_id) throw fail('School students must use their school teacher');
  const {rows:[subject]}=await c.query(`SELECT 1 FROM teacher_assignments a JOIN schools sc ON sc.id=a.school_id AND sc.academic_year=a.academic_year
    WHERE a.teacher_id=$1 AND a.subject_code=$2 AND ($3::uuid IS NULL OR a.class_id=$3) LIMIT 1`,[t.id,p.subjectCode,enrol?.class_id||null]);
  if(!subject) throw fail('Teacher is not assigned this subject or class');
  const {rows:[existing]}=await c.query(`SELECT id,status FROM teacher_student_connections WHERE teacher_user_id=$1 AND student_user_id=$2 AND subject_code=$3 AND status IN ('PENDING','ACTIVE') FOR UPDATE`,[p.teacherUserId,student,p.subjectCode]);
  if(existing) throw fail('A connection already exists for this subject. Review its status in the list.',409);
  const {rows:[r]}=await c.query(`INSERT INTO teacher_student_connections(teacher_user_id,student_user_id,school_id,class_id,subject_code,student_consented,school_consented,guardian_required)
   VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $8::date IS NULL THEN TRUE ELSE $8::date > CURRENT_DATE - INTERVAL '18 years' END) RETURNING *`,
   [p.teacherUserId,student,enrol?.school_id||null,enrol?.class_id||null,p.subjectCode,req.user!.role==='STUDENT',req.user!.role==='SCHOOL_ADMIN',enrol?.date_of_birth||null]);
  await notifyReviewers(c,r.id,'Teacher connection requested');
  await notify(c,p.teacherUserId,'Teacher connection requested','A student connection is awaiting your review.',r.id,'connection-request-'+r.id);
  const {rows:guardians}=await c.query(`SELECT guardian_user_id id FROM verified_independent_guardians WHERE student_user_id=$1
   UNION SELECT l.parent_user_id FROM parent_student_links l JOIN students st ON st.id=l.student_id WHERE st.user_id=$1
   UNION SELECT admin_user_id FROM schools WHERE id=$2 AND admin_user_id IS NOT NULL`,[student,enrol?.school_id||null]);
  for(const g of guardians) if(g.id!==user(req)) await notify(c,g.id,'Teacher connection requested','Review the pending teacher connection.',r.id,'connection-request-'+r.id+'-'+g.id);
  if(student!==user(req)) await notify(c,student,'Teacher connection requested','Review your requested teacher connection.',r.id,'connection-request-student-'+r.id);
  return r;
 });
 return R.created(res,result);
}));
router.post('/connections/:id/action',wrap(async (req,res) => {
 const id=uuid(req.params.id);
 const p=z.object({action:z.enum(['CONSENT','APPROVE','REJECT','REVOKE']),note:z.string().trim().max(3000).optional()}).parse(req.body);
 const role=req.user!.role;
 if(role==='PLATFORM_ADMIN') {
  const {rows:[permission]}=await query("SELECT 1 FROM platform_admin_permissions WHERE user_id=$1 AND permission='TEACHER_REVIEW'",[user(req)]);
  if(!permission) throw fail('Review permission required',403);
 }
 const result=await transaction(async c=>{
  const {rows:[r]}=await c.query('SELECT * FROM teacher_student_connections WHERE id=$1 FOR UPDATE',[id]);
  if(!r) throw fail('Connection not found',404);
  const platform=isAdmin(req);
  const school=role==='SCHOOL_ADMIN' && r.school_id && r.school_id===req.user!.schoolId;
  const student=role==='STUDENT' && r.student_user_id===user(req);
  const teacher=role==='TEACHER' && r.teacher_user_id===user(req);
  const {rows:[guardian]}=role==='PARENT'?await c.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM verified_independent_guardians WHERE student_user_id=$1 AND guardian_user_id=$2)
    OR EXISTS(SELECT 1 FROM parent_student_links l JOIN students s ON s.id=l.student_id WHERE s.user_id=$1 AND l.parent_user_id=$2)`,[r.student_user_id,user(req)]):{rows:[]};
  if(!platform && !school && !student && !teacher && !guardian) throw fail('Forbidden',403);
  if(p.action==='REVOKE') {
   await c.query("UPDATE teacher_student_connections SET status='REVOKED',review_note=$2,updated_at=now() WHERE id=$1",[id,p.note||null]);
  } else {
   if(r.status!=='PENDING') throw fail('Connection is no longer pending',409);
   if(p.action==='REJECT') {
    if(!platform && !school) throw fail('Administrator required',403);
    if(!p.note) throw fail('Rejection reason required');
    await c.query("UPDATE teacher_student_connections SET status='REJECTED',review_note=$2,updated_at=now() WHERE id=$1",[id,p.note]);
   } else {
    if(p.action==='APPROVE' && !platform) throw fail('Platform approval required',403);
    if(p.action==='CONSENT' && !student && !school && !guardian && !teacher) throw fail('Consent is not yours to give',403);
    await c.query(`UPDATE teacher_student_connections SET student_consented=student_consented OR $2,
     school_consented=school_consented OR $3,guardian_consented=guardian_consented OR $4,
     platform_approved=platform_approved OR $5,teacher_consented=teacher_consented OR $6,updated_at=now() WHERE id=$1`,
    [id,Boolean(student&&p.action==='CONSENT'),Boolean(school&&p.action==='CONSENT'),Boolean(guardian&&p.action==='CONSENT'),Boolean(platform&&p.action==='APPROVE'),Boolean(teacher&&p.action==='CONSENT')]);
    await c.query(`UPDATE teacher_student_connections SET status='ACTIVE' WHERE id=$1 AND student_consented AND platform_approved
     AND (school_id IS NULL OR school_consented) AND (NOT guardian_required OR guardian_consented) AND teacher_consented`,[id]);
   }
  }
  const {rows:[updated]}=await c.query('SELECT * FROM teacher_student_connections WHERE id=$1',[id]);
  for(const recipient of new Set([updated.teacher_user_id,updated.student_user_id]))
   await notify(c,recipient,'Teacher connection updated','Connection status: '+updated.status,id,'connection-'+id+'-'+Date.now()+'-'+recipient);
  return updated;
 });
 return R.ok(res,result);
}));
router.post('/guardians/verify',...admin,wrap(async (req,res)=>{
 const p=z.object({studentUserId:z.string().uuid(),guardianUserId:z.string().uuid(),verificationConfirmed:z.literal(true)}).parse(req.body);
 const {rows:[v]}=await query("SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND role='STUDENT' AND status='ACTIVE') AND EXISTS(SELECT 1 FROM users WHERE id=$2 AND role='PARENT' AND status='ACTIVE') AS valid",[p.studentUserId,p.guardianUserId]);
 if(!v.valid) throw fail('Active student and parent required');
 await query('INSERT INTO verified_independent_guardians(student_user_id,guardian_user_id,verified_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[p.studentUserId,p.guardianUserId,user(req)]);
 return R.ok(res);
}));

router.get('/school-students',authorize('SCHOOL_ADMIN'),wrap(async (req,res)=>{
 const {rows}=await query(`SELECT u.id,u.name FROM students st JOIN users u ON u.id=st.user_id
 JOIN schools s ON s.id=st.school_id AND s.academic_year=st.academic_year
 WHERE st.school_id=$1 AND st.status='ACTIVE' ORDER BY u.name`,[req.user!.schoolId]);
 return R.ok(res,rows);
}));
router.get('/connections/:id/resources',authorize('TEACHER','STUDENT','PARENT'),wrap(async (req,res)=>{
 const id=uuid(req.params.id);
 const {rows}=await query(`SELECT lr.id,lr.title,lr.public_slug FROM teacher_connection_resources cr
 JOIN teacher_student_connections c ON c.id=cr.connection_id JOIN learning_resources lr ON lr.id=cr.resource_id
 WHERE c.id=$1 AND c.status='ACTIVE' AND lr.review_status='PUBLISHED' AND lr.visibility='PUBLIC'
 AND (c.teacher_user_id=$2 OR c.student_user_id=$2 OR ($3='PARENT' AND
 (EXISTS(SELECT 1 FROM verified_independent_guardians g WHERE g.student_user_id=c.student_user_id AND g.guardian_user_id=$2)
 OR EXISTS(SELECT 1 FROM parent_student_links l JOIN students s ON s.id=l.student_id WHERE s.user_id=c.student_user_id AND l.parent_user_id=$2))))`,[id,user(req),req.user!.role]);
 return R.ok(res,rows);
}));
router.post('/connections/:id/resources',authorize('TEACHER'),wrap(async (req,res)=>{
 const id=uuid(req.params.id), resource=uuid(req.body.resourceId);
 const {rowCount}=await query(`INSERT INTO teacher_connection_resources(connection_id,resource_id)
 SELECT c.id,lr.id FROM teacher_student_connections c JOIN learning_resources lr ON lr.id=$3
 WHERE c.id=$1 AND c.teacher_user_id=$2 AND c.status='ACTIVE' AND lr.created_by=$2
 AND lr.review_status='PUBLISHED' AND lr.visibility='PUBLIC' ON CONFLICT DO NOTHING`,[id,user(req),resource]);
 if(!rowCount) throw fail('Connection or published teacher resource unavailable, or already shared',409);
 return R.created(res);
}));
export = router;
