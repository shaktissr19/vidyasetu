const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const express = require('express');
const request = require('supertest');
let db, app, signAccessToken;
const ids = Array.from({length: 13}, (_, i) => '00000000-0000-0000-0000-' + String(i+1).padStart(12,'0'));
const [owner, operator, limited, student, otherStudent, school, otherSchool, board, chapter, subject, privateItem, classItem, schoolAdmin] = ids;
function mockModule(path, exports) {
 const id = require.resolve(path);
 require.cache[id] = { id, filename:id, loaded:true, exports };
}
before(async () => {
 db = new PGlite();
 await db.exec(`
 CREATE TYPE user_role AS ENUM ('SUPER_ADMIN','PLATFORM_ADMIN','SCHOOL_ADMIN','TEACHER','STUDENT','PARENT');
 CREATE TABLE users(id uuid PRIMARY KEY,role user_role,status text,updated_at timestamptz,name text,username text,email text,mobile text,password_changed_at timestamptz,created_at timestamptz DEFAULT now());
 CREATE TABLE schools(id uuid PRIMARY KEY,admin_user_id uuid,status text,updated_at timestamptz);
 CREATE TABLE platform_admin_permissions(user_id uuid,permission text);
 CREATE TABLE audit_log(actor_id uuid,actor_role user_role,school_id uuid,action text,entity_type text,entity_id uuid,old_value jsonb,new_value jsonb);
 CREATE TABLE education_boards(id uuid PRIMARY KEY,code text);
 CREATE TABLE chapters(id uuid PRIMARY KEY,subject_id uuid,class_name text,is_active boolean);
 CREATE TABLE content_items(id uuid PRIMARY KEY,chapter_id uuid,visibility text,board_id uuid,grade_code text,subject_id uuid,school_id uuid,status text);
 `);
 await db.query("INSERT INTO users(id,role,status) VALUES ($1,'SUPER_ADMIN','ACTIVE'),($2,'PLATFORM_ADMIN','ACTIVE'),($3,'PLATFORM_ADMIN','ACTIVE'),($4,'STUDENT','ACTIVE'),($5,'STUDENT','ACTIVE'),($6,'SCHOOL_ADMIN','PENDING')",[owner,operator,limited,student,otherStudent,schoolAdmin]);
 await db.query("INSERT INTO schools(id,status,admin_user_id) VALUES ($1,'PENDING',$3),($2,'ACTIVE',NULL)",[school,otherSchool,schoolAdmin]);
 await db.query("INSERT INTO platform_admin_permissions VALUES ($1,'SCHOOLS')",[operator]);
 await db.query("INSERT INTO education_boards VALUES ($1,'CBSE')",[board]);
 await db.query("INSERT INTO chapters VALUES ($1,$2,'8',true)",[chapter,subject]);
 await db.query("INSERT INTO content_items VALUES ($1,$2,'SCHOOL_PRIVATE',NULL,NULL,NULL,$3,'PUBLISHED'),($4,$2,'CLASS_RESTRICTED',$5,'CLASS_8',$6,NULL,'PUBLISHED')",[privateItem,chapter,school,classItem,board,subject]);
 const query = (sql,params=[]) => db.query(sql,params);
 mockModule('../dist/config/db',{query,transaction:fn=>db.transaction(tx=>fn({query:(sql,params=[])=>tx.query(sql,params)}))});
 mockModule('../dist/config/redis',{isTokenBlacklisted:async()=>false});
 mockModule('../dist/services/studentCanonicalLearning.service',{
   getStudentContext:async id=>({school_id:id===student?school:otherSchool,board_code:'CBSE',grade_code:id===student?'CLASS_8':'CLASS_7'}),
   canonicalGradeCode:ctx=>ctx.grade_code
 });
 signAccessToken = require('../dist/utils/jwt').signAccessToken;
 app=express(); app.use(express.json());
 app.use('/admin',require('../dist/routes/adminRegistration.routes'));
 app.use('/admin',require('../dist/routes/admin.routes'));
 const scope=require('../dist/middleware/contentScope.middleware');
 app.get('/item/:itemId',require('../dist/middleware/auth.middleware').authenticate,scope.enforceStudentContentScope,(_req,res)=>res.json({ok:true}));
 app.get('/chapter/:chapterId',require('../dist/middleware/auth.middleware').authenticate,scope.enforceStudentChapterScope,(_req,res)=>res.json({ok:true}));
});
after(async()=>{if(db) await db.close();});
function auth(id,role){return 'Bearer '+signAccessToken({userId:id,role});}
test('scoped admin routes permit granted operations and reject ungranted access',async()=>{
 const path='/admin/me/permissions';
 await request(app).get(path).set('Authorization',auth(operator,'PLATFORM_ADMIN')).expect(200);
 await request(app).get('/admin/users').set('Authorization',auth(limited,'PLATFORM_ADMIN')).expect(403);
 await request(app).get('/admin/platform-admins').set('Authorization',auth(operator,'PLATFORM_ADMIN')).expect(403);
 await request(app).get('/admin/platform-admins').set('Authorization',auth(owner,'SUPER_ADMIN')).expect(200);
 await request(app).get(path).expect(401);
});
test('school status update is permitted for granted operators and audited atomically',async()=>{
 await request(app).patch('/admin/schools/'+school+'/status').set('Authorization',auth(operator,'PLATFORM_ADMIN')).send({status:'ACTIVE'}).expect(200);
 const row=(await db.query("SELECT * FROM audit_log WHERE entity_id=$1",[school])).rows[0];
 assert.equal(row.action,'SCHOOL_ACTIVE'); assert.equal(row.actor_role,'PLATFORM_ADMIN');
 assert.equal((await db.query('SELECT status FROM users WHERE id=$1',[schoolAdmin])).rows[0].status,'ACTIVE');
 await request(app).patch('/admin/schools/'+school+'/status').set('Authorization',auth(limited,'PLATFORM_ADMIN')).send({status:'SUSPENDED'}).expect(403);
 assert.equal((await db.query('SELECT status FROM schools WHERE id=$1',[school])).rows[0].status,'ACTIVE');
});
test('legacy content rejects cross-school, cross-grade and nonstudent access',async()=>{
 const own=auth(student,'STUDENT'), other=auth(otherStudent,'STUDENT');
 await request(app).get('/item/'+privateItem).set('Authorization',own).expect(200);
 await request(app).get('/item/'+privateItem).set('Authorization',other).expect(404);
 await request(app).get('/item/'+classItem).set('Authorization',own).expect(200);
 await request(app).get('/item/'+classItem).set('Authorization',other).expect(404);
 await request(app).get('/item/'+privateItem).set('Authorization',auth(owner,'SUPER_ADMIN')).expect(403);
 await request(app).get('/chapter/'+chapter).set('Authorization',other).expect(404);
 await request(app).get('/chapter/'+chapter).set('Authorization',own).expect(200);
});


test('password credential changes invalidate previously issued access tokens immediately',async()=>{
 const claims={userId:student,role:'STUDENT',credentialChangedAt:0};
 const old='Bearer '+signAccessToken(claims);
 await request(app).get('/item/'+privateItem).set('Authorization',old).expect(200);
 const changed=new Date();
 await db.query('UPDATE users SET password_changed_at=$2 WHERE id=$1',[student,changed.toISOString()]);
 await request(app).get('/item/'+privateItem).set('Authorization',old).expect(401);
 const fresh='Bearer '+signAccessToken({...claims,credentialChangedAt:changed.getTime()});
 await request(app).get('/item/'+privateItem).set('Authorization',fresh).expect(200);
});
