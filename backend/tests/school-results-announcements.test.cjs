const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const { PGlite } = require('@electric-sql/pglite');
let db, service, teacherService;
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
function mock(path, exports) {
  const key = require.resolve(path);
  require.cache[key] = {id:key,filename:key,loaded:true,exports};
}
before(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
    CREATE TABLE users(id uuid PRIMARY KEY,name text);
    CREATE TABLE schools(id uuid PRIMARY KEY,academic_year text,name text,total_students int,logo_url text,status text,udise_code text);
    CREATE TABLE audit_log(id uuid DEFAULT gen_random_uuid(),actor_id uuid,actor_role text,school_id uuid,action text,entity_type text,entity_id uuid,new_value jsonb,created_at timestamptz DEFAULT now());
    CREATE TABLE education_grade_levels(id uuid,code text);
    CREATE TABLE student_learning_preferences(student_id uuid,grade_id uuid,academic_year text,updated_at timestamptz);
    CREATE TABLE school_classes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),school_id uuid,class_name text,section text,academic_year text,is_active boolean,room_number text,UNIQUE(school_id,class_name,section,academic_year));
    CREATE TABLE students(id uuid PRIMARY KEY,user_id uuid,school_id uuid,class_id uuid,school_link_status text,student_code text,roll_number text,academic_year text,grade_level text,grade_code text,status text);
    CREATE TYPE exam_status AS ENUM ('DRAFT','REGISTRATION_OPEN','REGISTRATION_CLOSED','LIVE','SCORING','COMPLETED','CANCELLED');
    CREATE TABLE exams(id uuid PRIMARY KEY,school_id uuid,title text,total_questions int,marks_per_question numeric,start_time timestamptz,end_time timestamptz,status exam_status,subject_codes text[],class_names text[],updated_at timestamptz DEFAULT now());
    CREATE TABLE exam_questions(id uuid DEFAULT gen_random_uuid(),exam_id uuid,sort_order int);
    CREATE TABLE fee_invoices(id uuid PRIMARY KEY,student_id uuid,school_id uuid,academic_year text,term int,invoice_number text,amount_due numeric,amount_paid numeric,amount_waived numeric,status text,due_date date);
    CREATE TABLE exam_attempts(id uuid PRIMARY KEY,exam_id uuid,student_id uuid,school_id uuid,status text,total_marks numeric,correct_count int,wrong_count int,skipped_count int,rank_school int,submitted_at timestamptz);
    CREATE TABLE teachers(id uuid,user_id uuid,school_id uuid,status text,employee_id text,designation text);
    CREATE TABLE teacher_assignments(id uuid,teacher_id uuid,school_id uuid,class_id uuid,subject_code text,academic_year text,is_class_teacher boolean);
    CREATE TABLE subjects(code text PRIMARY KEY,name text,name_hi text);
    CREATE TABLE attendance_monthly_summary(student_id uuid,year int,month int,working_days int,present_days int,absent_days int,late_days int,half_days int,percentage numeric);
    CREATE TABLE announcements(id uuid,school_id uuid,created_by uuid,target_roles text[],target_classes text[],published_at timestamptz,expires_at timestamptz,is_pinned boolean,title text,body text);
    CREATE TABLE notifications(reference_id uuid,type text);
  `);
  await db.query("INSERT INTO schools VALUES($1,'2026-27','First',3,NULL,'ACTIVE',NULL),($2,'2026-27','Second',1,NULL,'ACTIVE',NULL)",[id(1),id(2)]);
  await db.exec("INSERT INTO subjects VALUES('MATH','Mathematics','Math')");
  await db.exec(fs.readFileSync(path.join(__dirname,'../../database/migrations/066_school_academic_operations.sql'),'utf8'));
  await db.query("INSERT INTO exams(id,school_id,title,total_questions,marks_per_question,start_time,end_time,status,subject_codes,class_names) VALUES($1,$2,'Test',10,10,NOW(),NOW()+interval '1 hour','COMPLETED',ARRAY['MATH'],ARRAY['8'])",[id(100),id(1)]);
  for (const [n,school,grade,section,year] of [[11,1,'8','A','2026-27'],[12,1,'8','B','2026-27'],[13,2,'8','A','2026-27'],[14,1,'8','A','2025-26']]) {
    await db.query('INSERT INTO school_classes VALUES($1,$2,$3,$4,$5,true,NULL)', [id(n),id(school),grade,section,year]);
    await db.query("INSERT INTO users VALUES($1,'Student')",[id(n+10)]);
    await db.query("INSERT INTO students VALUES($1,$2,$3,$4,'APPROVED','VS','1',$5,'8','CLASS_8','ACTIVE')",[id(n+20),id(n+10),id(school),id(n),year]);
    await db.query("INSERT INTO exam_attempts(id,exam_id,student_id,school_id,status,total_marks,correct_count,wrong_count,skipped_count,rank_school,submitted_at) VALUES($1,$2,$3,$4,'SCORED',$5,8,2,0,NULL,NOW())",[id(n+30),id(100),id(n+20),id(school), n===12?30:80]);
  }
  await db.query("INSERT INTO users VALUES($1,'Teacher')",[id(50)]);
  await db.query("INSERT INTO teachers VALUES($1,$2,$3,'ACTIVE','T','Teacher')",[id(51),id(50),id(1)]);
  await db.query("INSERT INTO teacher_assignments VALUES($1,$2,$3,$4,'MATH','2026-27',true)",[id(52),id(51),id(1),id(11)]);
  for(const [n,school,roles,grades,expired] of [[61,1,['TEACHER'],['8'],false],[62,1,['PARENT'],[],false],[63,1,['TEACHER'],['9'],false],[64,2,['TEACHER'],[],false],[65,1,['TEACHER'],[],true],[66,1,['TEACHER','STUDENT'],[],false]]) {
    await db.query("INSERT INTO announcements VALUES($1,$2,$3,$4,$5,NOW(),CASE WHEN $6 THEN NOW()-interval '1 day' ELSE NULL END,false,'Notice','Body')",[id(n),id(school),id(50),roles,grades,expired]);
  }
  mock('../dist/config/db',{query:(sql,params=[])=>db.query(sql,params),transaction:fn=>db.transaction(fn)});
  mock('../dist/services/notification.service',{});
  mock('../dist/services/competition.service',{});
  service = require('../dist/services/school.service');
  teacherService = require('../dist/services/teacherSchool.service');
});
after(async()=>{if(db) await db.close()});
test('school result groups preserve class identity, including same named historical sections, and exclude another school',async()=>{
  const rows = await service.getResults(id(1));
  assert.deepEqual(rows.map(r=>r.class_id).sort(),[id(11),id(12),id(14)]);
  assert.equal(rows.find(r=>r.class_id===id(12)).pass_count,0);
  const detail = await service.getResultDetail(id(1),id(100));
  assert.deepEqual(detail.students.map(r=>r.class_id).sort(),[id(11),id(12),id(14)]);
  assert.deepEqual((await service.getResultDetail(id(1),id(100),undefined,undefined,id(14))).students.map(r=>r.class_id),[id(14)]);
  await assert.rejects(service.getResultDetail(id(2),id(100)), /not found/);
});
test('teacher results and student detail are limited to assigned class and subject',async()=>{
  const rows = await teacherService.getTeacherResults(id(1),id(50));
  assert.deepEqual(rows.map(r=>r.class_id),[id(11)]);
  const detail = await teacherService.getTeacherResultDetail(id(1),id(50),id(100));
  assert.deepEqual(detail.students.map(r=>r.class_id),[id(11)]);
  assert.equal((await teacherService.getTeacherResultDetail(id(1),id(50),id(100),undefined,undefined,undefined,id(12))).students.length,0);
});
test('teacher student details show only assigned subject and school results',async()=>{
 await db.query("INSERT INTO exams(id,school_id,title,total_questions,marks_per_question,start_time,end_time,status,subject_codes,class_names) VALUES($1,$2,'Other subject',10,10,NOW(),NOW()+interval '1 hour','COMPLETED',ARRAY['SCI'],ARRAY['8'])",[id(103),id(1)]);
 await db.query("INSERT INTO exam_attempts(id,exam_id,student_id,school_id,status,total_marks,submitted_at) VALUES($1,$2,$3,$4,'SCORED',50,NOW())",[id(104),id(103),id(31),id(1)]);
 const detail=await teacherService.getAssignedStudentDetail(id(1),id(50),id(31));
 assert.deepEqual(detail.results.map(r=>r.id),[id(100)]);
 await assert.rejects(teacherService.getAssignedStudentDetail(id(1),id(50),id(32)), /scope/);
});
test('teacher assignments exclude old academic years',async()=>{
 await db.query("INSERT INTO teacher_assignments VALUES($1,$2,$3,$4,'MATH','2025-26',true)",[id(53),id(51),id(1),id(14)]);
 const context=await teacherService.getTeacherContext(id(1),id(50));
 assert.deepEqual(context.assignments.map(x=>x.class_id),[id(11)]);
 await assert.rejects(teacherService.assertTeacherClassAccess(id(1),id(50),id(14)),/assigned/);
 assert.deepEqual((await teacherService.getTeacherResults(id(1),id(50))).map(r=>r.class_id),[id(11)]);
 assert.deepEqual((await teacherService.getTeacherResultDetail(id(1),id(50),id(100))).students.map(r=>r.class_id),[id(11)]);
});
test('teacher announcement feed excludes parent-only, other classes, expired and other school notices',async()=>{
  const rows=await service.getAnnouncements(id(1),['8']);
  assert.deepEqual(rows.map(r=>r.id).sort(),[id(61),id(66)]);
  assert.deepEqual((await service.getAnnouncements(id(1),[])).map(r=>r.id),[id(66)]);
  assert.equal((await service.getAnnouncements(id(1))).length,5);
});

test('academic assessment roster, validation, publication and report privacy',async()=>{
 const academic=require('../dist/services/schoolAcademic.service');
 const actor={schoolId:id(1),userId:id(50),role:'SCHOOL_ADMIN'};
 const created=await academic.createAssessment(actor,{classId:id(11),title:'Midterm',subjectCode:'MATH',term:'TERM_1',date:'2026-10-01',maxMarks:100});
 assert.equal((await academic.getAssessment(id(1),created.id)).marks.length,1);
 await assert.rejects(academic.getAssessment(id(2),created.id),/not found/);
 await assert.rejects(academic.publishAssessment(actor,created.id),/every student/);
 await assert.rejects(academic.saveMarks(actor,created.id,[{studentId:id(31),marks:101,absent:false}]),/maximum/);
 await academic.saveMarks(actor,created.id,[{studentId:id(31),marks:70,absent:false}]);
 assert.equal((await academic.getPublishedManualMarks(id(31),'2026-27')).length,0);
 await academic.publishAssessment(actor,created.id);
 await assert.rejects(academic.saveMarks(actor,created.id,[{studentId:id(31),marks:80,absent:false}]),/locked/);
 assert.deepEqual((await academic.listReportCandidates(id(1),id(11),'TERM_1')).map(r=>r.id),[id(31)]);
 assert.equal((await academic.listReportCandidates(id(2),id(11),'TERM_1')).length,0);
 await academic.publishTermReport(actor,id(31),id(11),'TERM_1','Reviewed');
 assert.equal((await academic.listReportCandidates(id(1),id(11),'TERM_1')).length,0);
 assert.equal((await academic.getPublishedTermReports(id(31),'2026-27')).length,1);
 assert.equal((await academic.getPublishedTermReports(id(32),'2026-27')).length,0);
});
test('rollover preserves historical class and rejects incomplete roster',async()=>{
 const academic=require('../dist/services/schoolAcademic.service');
 const actor={schoolId:id(1),userId:id(50),role:'SCHOOL_ADMIN'};
 await db.query("UPDATE students SET status='GRADUATED' WHERE id=$1",[id(34)]);
 await academic.prepareNextYear(actor,'2026-27');
 const setup=await academic.getAcademicSetup(id(1));
 assert.equal(setup.nextYear,'2027-28');
 await assert.rejects(academic.rollover(actor,'2026-27',[]),/exactly one/);
 const moves=setup.students.map(st=>({studentId:st.id,targetClassId:setup.classes.find(c=>c.academic_year==='2027-28'&&c.section===(st.id===id(31)?'A':'B')).id,outcome:'MOVE'}));
 await academic.rollover(actor,'2026-27',moves);
 assert.equal((await academic.getAcademicSetup(id(1))).currentYear,'2027-28');
 assert.equal((await service.getResultDetail(id(1),id(100),undefined,undefined,id(11))).students.length,1);
 assert.equal((await db.query('SELECT * FROM school_enrollment_history WHERE student_id=$1',[id(31)])).rows.length,1);
});

test('fee history stays associated with original session and GET does not mutate invoice status',async()=>{
 await db.query("INSERT INTO fee_invoices VALUES($1,$2,$3,'2026-27',1,'INV-1',1000,100,0,'PARTIAL',CURRENT_DATE-1)",[id(301),id(31),id(1)]);
 const overview=await service.getFeeOverview(id(1),'2026-27');
 assert.equal(overview.invoices[0].class_name,'8');assert.equal(overview.invoices[0].section,'A');
 assert.equal(overview.invoices[0].status,'OVERDUE');assert.equal(overview.summary.outstanding,900);
 assert.equal((await db.query('SELECT status FROM fee_invoices WHERE id=$1',[id(301)])).rows[0].status,'PARTIAL');
});
test('exam state machine requires questions, rejects invalid transitions and locks completed exams',async()=>{
 await db.query("INSERT INTO exams(id,school_id,title,total_questions,marks_per_question,start_time,end_time,status,subject_codes,class_names) VALUES($1,$2,'New exam',1,1,NOW(),NOW()+interval '1 hour','DRAFT',ARRAY['MATH'],ARRAY['8'])",[id(302),id(1)]);
 await assert.rejects(service.updateExamStatus(id(1),id(302),'COMPLETED'),/transition/);
 await assert.rejects(service.updateExamStatus(id(1),id(302),'REGISTRATION_OPEN'),/questions/);
 await db.query('INSERT INTO exam_questions(exam_id,sort_order) VALUES($1,1)',[id(302)]);
 assert.equal((await service.updateExamStatus(id(1),id(302),'REGISTRATION_OPEN')).status,'REGISTRATION_OPEN');
 assert.equal((await service.updateExamStatus(id(1),id(302),'LIVE')).status,'LIVE');
 assert.equal((await service.updateExamStatus(id(1),id(302),'COMPLETED')).status,'COMPLETED');
 await assert.rejects(service.updateExamStatus(id(1),id(302),'DRAFT'),/transition/);
 await assert.rejects(service.updateExamStatus(id(2),id(302),'DRAFT'),/not found/);
});
