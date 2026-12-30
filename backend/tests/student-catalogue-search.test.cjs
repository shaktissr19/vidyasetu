const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
let db, service;
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
function mockModule(path, exports) {
  const key = require.resolve(path);
  require.cache[key] = {id:key,filename:key,loaded:true,exports};
}
before(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE TABLE students(id uuid,user_id uuid,grade_level text,grade_code text,school_id uuid,class_id uuid,status text);
    CREATE TABLE users(id uuid,language text);
    CREATE TABLE school_classes(id uuid,class_name text);
    CREATE TABLE schools(id uuid,name text,board_id uuid,board text);
    CREATE TABLE education_boards(id uuid,code text,name text,short_name text);
    CREATE TABLE education_grade_levels(id uuid,code text);
    CREATE TABLE subjects(id uuid,name text,code text,name_hi text,color_hex text);
    CREATE TABLE learning_resources(id uuid,asset_id uuid,title text,title_hi text,summary text,resource_type text,category text,access_requirement text,subject_id uuid,duration_secs int,review_status text,visibility text,file_key text,body_markdown text,body_markdown_hi text,external_url text,delivery_mode text,class_min int,class_max int,subject_label text,chapter_label text,topic_label text,published_at timestamptz);
    CREATE TABLE learning_resource_boards(resource_id uuid,board_id uuid);
    CREATE TABLE learning_resource_grades(resource_id uuid,grade_id uuid);
    CREATE TABLE learning_content_assets(id uuid,resource_id uuid);
    CREATE TABLE learning_asset_nodes(asset_id uuid,visibility text,board_id uuid,grade_code text,medium text,school_id uuid);
    CREATE TABLE learning_asset_moderation(asset_id uuid,state text);
    CREATE TABLE student_learning_resource_progress(student_id uuid,resource_id uuid,progress_pct float,is_completed boolean);
    CREATE TABLE student_learning_bookmarks(student_id uuid,resource_id uuid,PRIMARY KEY(student_id,resource_id));
  `);
  await db.query("INSERT INTO education_boards VALUES ($1,'CBSE','CBSE','CBSE'),($2,'ICSE','ICSE','ICSE')",[id(1),id(2)]);
  await db.query("INSERT INTO schools VALUES ($1,'School',$2,'CBSE')",[id(3),id(1)]);
  await db.query("INSERT INTO users VALUES ($1,'en')",[id(4)]);
  await db.query("INSERT INTO students VALUES ($1,$2,'8','CLASS_8',$3,NULL,'ACTIVE')",[id(5),id(4),id(3)]);
  await db.query("INSERT INTO subjects(id,name,code) VALUES ($1,'Science','SCI'),($2,'Math','MATH')",[id(6),id(7)]);
  await db.query("INSERT INTO education_grade_levels VALUES ($1,'CLASS_8'),($2,'CLASS_9')",[id(8),id(9)]);
  for (const [n,board,grade,subject,access,status,file] of [
    [10,1,8,6,'REGISTERED','PUBLISHED','video.mp4'],
    [11,1,8,7,'SUBSCRIBER','PUBLISHED','video.mp4'],
    [12,2,8,6,'REGISTERED','PUBLISHED','video.mp4'],
    [13,1,9,6,'REGISTERED','PUBLISHED','video.mp4'],
    [14,1,8,6,'REGISTERED','DRAFT','video.mp4'],
    [15,1,8,6,'REGISTERED','PUBLISHED',null],
    [16,1,8,6,'REGISTERED','PUBLISHED','video.mp4'],
    [17,1,8,6,'REGISTERED','PUBLISHED','video.mp4'],
  ]) {
    await db.query("INSERT INTO learning_resources(id,asset_id,title,resource_type,category,access_requirement,subject_id,review_status,visibility,file_key,topic_label) VALUES ($1,$1,'Lesson '||$2::text,'VIDEO','ACADEMIC',$3,$4,$5,'REGISTERED',$6,'Fractions')",[id(n),String(n),access,id(subject),status,file]);
    await db.query("INSERT INTO learning_resource_boards VALUES ($1,$2)",[id(n),id(board)]);
    await db.query("INSERT INTO learning_resource_grades VALUES ($1,$2)",[id(n),id(grade)]);
  }
  await db.query("INSERT INTO learning_content_assets VALUES ($1,$1)",[id(16)]);
  await db.query("INSERT INTO learning_asset_nodes VALUES ($1,'SCHOOL_PRIVATE',$2,'CLASS_8','en',$3)",[id(16),id(1),id(99)]);
  await db.query("INSERT INTO learning_asset_moderation VALUES ($1,'TAKEN_DOWN')",[id(17)]);
  await db.query("INSERT INTO student_learning_resource_progress VALUES ($1,$2,100,true),($1,$3,100,true)",[id(5),id(10),id(11)]);
  await db.query("INSERT INTO student_learning_bookmarks VALUES ($1,$2)",[id(5),id(10)]);
  mockModule('../dist/config/db',{query:(sql,params=[])=>db.query(sql,params)});
  service = require('../dist/services/studentCanonicalLearning.service');
});
after(async()=>{if(db) await db.close()});
test('catalogue filters publication, board, grade, school, moderation and playable media',async()=>{
  const result=await service.searchStudentLearning(id(4),{});
  assert.deepEqual(result.items.map(x=>x.id).sort(),[id(10),id(11)]);
  assert.equal(result.items.find(x=>x.id===id(11)).is_accessible,false);
  assert.equal(result.items.find(x=>x.id===id(10)).is_accessible,true);
  assert.ok(result.items.every(x=>!('file_key' in x)));
});
test('subject, text, format and saved filters compose',async()=>{
  const result=await service.searchStudentLearning(id(4),{subjects:[id(6),id(7)],q:'fractions',type:'VIDEO',saved:true});
  assert.deepEqual(result.items.map(x=>x.id),[id(10)]);
  assert.equal((await service.searchStudentLearning(id(4),{subjects:[id(7)],saved:true})).items.length,0);
});

test('completion summary excludes locked, draft, wrong-board, wrong-grade, private and removed resources',async()=>{
  const result=await service.getAcademicLearningProgress(id(4));
  assert.equal(result.total,1);
  assert.equal(result.completed,1);
  assert.equal(result.started,1);
  assert.equal(result.average_progress,100);
  assert.deepEqual(result.subjects.map(x=>x.name),['Science']);
  const allowed=await service.getScopedResourceIds(id(4),[id(10),id(11),id(12),id(16),id(17)]);
  assert.deepEqual([...allowed],[id(10)]);
});
test('unstarted eligible content counts in the denominator',async()=>{
  await db.query("UPDATE student_learning_resource_progress SET is_completed=false,progress_pct=40 WHERE resource_id=$1",[id(10)]);
  const result=await service.getAcademicLearningProgress(id(4));
  assert.equal(result.total,1);
  assert.equal(result.completed,0);
  assert.equal(result.average_progress,0);
});
