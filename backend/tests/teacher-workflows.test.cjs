const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const express=require('express');
let db,server,base;
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
function mock(p,exports){const k=require.resolve(p);require.cache[k]={id:k,filename:k,loaded:true,exports};}
before(async()=>{
 db=new PGlite();
 await db.exec(`
 CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
 CREATE TABLE users(id uuid PRIMARY KEY,name text,role text,status text);
 CREATE TABLE subjects(id uuid PRIMARY KEY,name text,code text,is_active boolean);
 CREATE TABLE education_boards(id uuid PRIMARY KEY,code varchar(30) UNIQUE,name text,is_active boolean);
 CREATE TABLE education_grade_levels(id uuid PRIMARY KEY,code text);
 CREATE TABLE schools(id uuid PRIMARY KEY,academic_year text,status text,admin_user_id uuid);
 CREATE TABLE school_classes(id uuid PRIMARY KEY);
 CREATE TABLE teachers(id uuid PRIMARY KEY,user_id uuid,school_id uuid,status text);
 CREATE TABLE teacher_assignments(teacher_id uuid,school_id uuid,class_id uuid,subject_code text,academic_year text);
 CREATE TABLE students(id uuid PRIMARY KEY,user_id uuid,school_id uuid,class_id uuid,academic_year text,status text,date_of_birth date,school_link_status text);
 CREATE TABLE parent_student_links(parent_user_id uuid,student_id uuid);
 CREATE TABLE notifications(user_id uuid,type text,channel text,title text,body text,reference_id uuid,reference_type text,dedupe_key text,action_path text);
 CREATE TABLE platform_admin_permissions(user_id uuid,permission text CHECK(permission IN ('SCHOOLS','USERS','CONTENT_ANALYTICS','COMPETITIONS','SUPPORT')));
 CREATE TABLE learning_content_sources(id uuid PRIMARY KEY,code text,is_active boolean);
 CREATE TYPE learning_resource_type AS ENUM ('ARTICLE','PDF','AUDIO','VIDEO');
 CREATE TABLE learning_resources(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),public_slug text,title text,body_markdown text,resource_type learning_resource_type,category text,visibility text,review_status text,language text,class_min int,class_max int,subject_id uuid,source_id uuid,licence text,attribution_text text,file_key text,access_requirement text,created_by uuid,reviewed_by uuid,reviewed_at timestamptz,published_at timestamptz,delivery_mode text,rights_status text,rights_verified_by uuid,rights_verified_at timestamptz,topic_label text);
 CREATE TABLE learning_content_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),resource_id uuid,asset_kind text,delivery_mode text,provider_code text,storage_key text,mime_type text,processing_status text,rights_status text,licence text,attribution_text text,verified_by uuid,verified_at timestamptz,created_by uuid,metadata jsonb);
 ALTER TABLE learning_resources ADD COLUMN asset_id uuid;
 CREATE TABLE learning_resource_boards(resource_id uuid,board_id uuid);
 CREATE TABLE learning_resource_grades(resource_id uuid,grade_id uuid);
 CREATE TABLE learning_resource_reviews(resource_id uuid,reviewer_id uuid,to_status text,review_note text);
 `);
 await db.exec(fs.readFileSync(path.join(__dirname,'../../database/migrations/067_teacher_portal_workflows.sql'),'utf8'));
 await db.query("INSERT INTO users VALUES ($1,'Teacher','TEACHER','ACTIVE'),($2,'Student','STUDENT','ACTIVE'),($3,'Admin','SUPER_ADMIN','ACTIVE'),($4,'Parent','PARENT','ACTIVE'),($5,'School','SCHOOL_ADMIN','ACTIVE'),($6,'Other','STUDENT','ACTIVE')",[1,2,3,4,5,6].map(id));
 await db.query("INSERT INTO subjects VALUES($1,'Mathematics','MATH',true)",[id(10)]);
 await db.query("INSERT INTO education_boards VALUES($1,'CBSE','CBSE',true)",[id(11)]);
 await db.query("INSERT INTO education_grade_levels VALUES($1,'CLASS_8')",[id(12)]);
 await db.query("INSERT INTO learning_content_sources VALUES($1,'VIDYASETU_ORIGINAL',true)",[id(13)]);
 await db.query("INSERT INTO schools(id,academic_year,status) VALUES($1,'2026-27','ACTIVE')",[id(14)]);
 await db.query("INSERT INTO teachers VALUES($1,$2,$3,'ACTIVE')",[id(15),id(1),id(14)]);
 await db.query("INSERT INTO students(id,user_id,status,school_link_status) VALUES($1,$2,'ACTIVE','NOT_REQUESTED')",[id(17),id(2)]);
 await db.query("INSERT INTO teacher_assignments VALUES($1,$2,$3,'MATH','2026-27')",[id(15),id(14),id(16)]);
 mock('../dist/config/db',{query:(s,p=[])=>db.query(s,p),transaction:fn=>db.transaction(fn)});
 const actors={teacher:{userId:id(1),role:'TEACHER',schoolId:id(14)},student:{userId:id(2),role:'STUDENT'},admin:{userId:id(3),role:'SUPER_ADMIN'},parent:{userId:id(4),role:'PARENT'},school:{userId:id(5),role:'SCHOOL_ADMIN',schoolId:id(14)},other:{userId:id(6),role:'STUDENT'}};
 mock('../dist/middleware/auth.middleware',{
  authenticate:(req,res,next)=>{req.user=actors[req.headers['x-test-user']];if(!req.user)return res.sendStatus(401);next();},
  authorize:(...roles)=>(req,res,next)=>roles.includes(req.user.role)?next():res.sendStatus(403)
 });
 mock('../dist/services/notification.service',{saveNotification:async()=>{}});
 mock('../dist/services/learningSourceAcquisition.service',{scanImportedAsset:async()=>{}});
 mock('../dist/config/s3',{s3:{putObject:()=>({promise:async()=>{}})},BUCKET:'test',getDownloadUrl:async()=>'',deleteObject:async()=>{}});
 const app=express(); app.use(express.json()); app.use('/tw',require('../dist/routes/teacherWorkflows.routes'));
 app.use((e,req,res,next)=>res.status(e.statusCode||400).json({error:e.message}));
 server=app.listen(0);await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/tw';
});
after(async()=>{if(server)server.close();if(db)await db.close()});
async function call(who,url,method='GET',body){const r=await fetch(base+url,{method,headers:{'x-test-user':who,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json().catch(()=>null)}}
test('draft, reject, correct and publish only after admin approval',async()=>{
 const p={title:'Fractions lesson',subjectId:id(10),gradeNumber:8,topic:'Fractions',boardCode:'CBSE',mediaType:'ARTICLE',body:'A fraction represents part of a whole.',submit:'true',rightsConfirmed:'true'};
 assert.equal((await call('student','/content','POST',p)).status,403);
 const created=await call('teacher','/content','POST',p);assert.equal(created.status,201);
 const sub=created.body.data.id;
 assert.equal((await call('other','/content/'+sub+'/preview')).status,403);
 assert.equal((await call('teacher','/content/'+sub+'/review','POST',{approve:true,rightsConfirmed:true})).status,403);
 assert.equal((await call('admin','/content/'+sub+'/review','POST',{approve:false,note:'Clarify example'})).status,200);
 assert.equal((await call('teacher','/content/'+sub,'PATCH',p)).status,200);
 assert.equal((await call('admin','/content/'+sub+'/review','POST',{approve:true,rightsConfirmed:true})).status,200);
 assert.equal((await db.query("SELECT count(*)::int n FROM learning_resources WHERE review_status='PUBLISHED'")).rows[0].n,1);
 assert.equal((await call('admin','/content/'+sub+'/review','POST',{approve:true,rightsConfirmed:true})).status,409);
});
test('independent connection requires student, teacher, guardian and platform consent',async()=>{
 const created=await call('student','/connections','POST',{teacherUserId:id(1),subjectCode:'MATH'});
 assert.equal(created.status,201,JSON.stringify(created.body));const cid=created.body.data.id;
 const act=(who,action)=>call(who,'/connections/'+cid+'/action','POST',{action});
 assert.equal((await act('other','CONSENT')).status,403);
 assert.equal((await act('admin','APPROVE')).body.data.status,'PENDING');
 assert.equal((await act('teacher','CONSENT')).body.data.status,'PENDING');
 await db.query('INSERT INTO verified_independent_guardians VALUES($1,$2,$3)',[id(2),id(4),id(3)]);
 assert.equal((await act('parent','CONSENT')).body.data.status,'ACTIVE');
 assert.equal((await act('student','REVOKE')).body.data.status,'REVOKED');
});
