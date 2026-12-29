const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {matchesDiscoveryLanguage: matches}=require('../dist/services/learningDiscoveryLanguage');
let db,quality,queries=0;
before(async()=>{
  db=new PGlite();
  await db.exec(`
    CREATE TABLE education_grade_levels(id uuid,code text,name text,class_number int,sort_order int);
    CREATE TABLE subjects(id uuid,name text);
    CREATE TABLE learning_concepts(id uuid PRIMARY KEY,code text,name text,name_hi text,node_type text,academic_year text,subject_code text,chapter_code text,chapter_title text,registry_status text,sequence int,learning_outcome text,learning_outcome_hi text,description text,description_hi text,grade_id uuid,subject_id uuid,is_active boolean);
    CREATE TABLE learning_resource_concepts(concept_id uuid,resource_id uuid,journey_stage text);
    CREATE TABLE learning_resources(id uuid,review_status text,title_hi text,resource_type text);
    CREATE TABLE learning_resource_boards(resource_id uuid,board_id uuid);
    CREATE TABLE learning_question_concepts(concept_id uuid,question_id uuid);
    CREATE TABLE learning_questions(id uuid,review_status text,misconception_code text);
    CREATE TABLE learning_assessment_concepts(concept_id uuid,assessment_id uuid);
    CREATE TABLE learning_assessments(id uuid,review_status text);
    CREATE TYPE learning_quality_entity_type AS ENUM ('CONCEPT','RESOURCE','QUESTION','ASSESSMENT');
    CREATE TABLE learning_quality_gate_reviews(entity_type learning_quality_entity_type,entity_id uuid,gate_code text,status text,note text,reviewer_id uuid,reviewed_at timestamptz);
    INSERT INTO education_grade_levels VALUES ('00000000-0000-0000-0000-000000000001','CLASS_5','Class 5',5,5);
    INSERT INTO subjects VALUES ('00000000-0000-0000-0000-000000000002','Math');
    INSERT INTO learning_concepts(id,code,name,grade_id,subject_id,subject_code,is_active)
      VALUES ('00000000-0000-0000-0000-000000000003','F','Fractions','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','MATH',true);
  `);
  const key=require.resolve('../dist/config/db');
  require.cache[key]={id:key,filename:key,loaded:true,exports:{query:(sql,params=[])=>{queries++;return db.query(sql,params)}}};
  quality=require('../dist/services/learningQuality.service');
});
after(async()=>{if(db)await db.close()});
test('language selection excludes unknown, mixed and conflicting scripts',()=>{
  assert.equal(matches('English',['en'],'Fractions'),true);
  assert.equal(matches('English',['Gujarati'],'Fractions'),false);
  assert.equal(matches('English',['English'],'1.4 PISA પરિચય'),false);
  assert.equal(matches('English',['English','Hindi'],'Fractions'),false);
  assert.equal(matches('English',[],'Fractions'),false);
  assert.equal(matches('Hindi',['hi'],'भिन्न'),true);
  assert.equal(matches('Bilingual',['English, Hindi'],'Fractions'),true);
});
test('coverage is batched and agrees with individual readiness',async()=>{
  queries=0;
  const summary=await quality.getCoverageSummary({classNumber:5,subjectCode:'MATH'});
  assert.equal(queries,2);
  assert.equal(summary.totalConcepts,1);
  const detail=await quality.getConceptReadiness(summary.concepts[0].id);
  assert.equal(summary.concepts[0].readiness.score,detail.score);
  assert.equal((await quality.getCoverageSummary({classNumber:6})).totalConcepts,0);
});
