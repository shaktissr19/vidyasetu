// Source-level regression guards. Browser interaction and API integration
// remain the responsibility of the frontend build and Learning E2E suites.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = path => readFileSync(join(__dirname, '..', 'src', path), 'utf8');
const admin = 'app/(admin)/';
const learning = admin + 'admin/learning/';
const layout = read(admin + 'layout.tsx');
const sidebar = read('components/layout/DashSidebar.tsx');
const practice = read(learning + 'practice/page.tsx');
const pipeline = read(learning + 'pipeline/page.tsx');
const factory = read(learning + 'factory/page.tsx');
const library = read(learning + 'page.tsx');
const theme = read(admin + 'admin-theme.css');

test('admin hides the overlapping version label without altering other sidebar defaults', () => {
  assert.match(layout, /showVersion=\{false\}/);
  assert.match(sidebar, /showVersion = true/);
  assert.match(sidebar, /\{showVersion && <div/);
});
test('all learning tools remain reachable and owner authorization remains in place', () => {
  for (const route of ['factory','pipeline','syllabus','practice','coverage','governance','imports','diagnostics']) {
    assert.ok(layout.includes(`href: '/admin/learning/${route}'`), route);
  }
  assert.match(layout, /OWNER_ONLY_PATHS = .*'\/admin\/learning'/);
  assert.match(layout, /user\?\.role === 'PLATFORM_ADMIN'/);
});
test('practice editor and pipeline distinguish views without deleting form controls', () => {
  assert.match(practice, /hidden=\{view !== 'questions'\}/);
  assert.match(practice, /hidden=\{view !== 'assessments'\}/);
  assert.match(practice, /assessmentConceptsQuery\.data/);
  assert.match(practice, /queryKey: \['learning-studio-concepts', assessmentClass\]/);
  assert.match(practice, /background: '#FFFFFF', color: '#14213D'/);
  assert.match(pipeline, /hidden=\{view !== 'author'\}/);
  assert.match(pipeline, /hidden=\{view !== 'review'\}/);
  assert.match(theme, /\.admin-shell \.admin-main \[hidden\] \{ display: none !important; \}/);
});
test('pipeline keeps stage, rights, approval and draft handoff API calls', () => {
  for (const call of ['stageLearningPipelineContent','verifyLearningPipelineRights','approveLearningPipelineIntake','materialiseLearningPipelineIntake']) {
    assert.ok(pipeline.includes(call + '('), call);
  }
  assert.match(pipeline, /item\.rights_status !== 'VERIFIED' \|\| item\.status !== 'APPROVED'/);
  assert.match(pipeline, /checked=\{form\.gradeCodes\.includes\(grade\.code\)\}/);
  assert.match(pipeline, /checked=\{form\.boardCodes\.includes\(board\.code\)\}/);
});
test('factory retains multilingual and multi-subject search context', () => {
  assert.match(factory, /saved\.languageSearchPolicy === LANGUAGE_SEARCH_POLICY/);
  assert.match(factory, /setExtraSubjects\(Array\.isArray\(saved\.extraSubjects\)/);
  assert.match(factory, /subjectId,extraSubjects,chapterText/);
  assert.match(factory, /\[subjectId,\.\.\.extraSubjects\]/);
  assert.match(factory, /Only items with matching source language metadata/);
  assert.match(factory, /Review in Content Library/);
});
test('Library retains rights confirmation, advanced filters and archive protection', () => {
  assert.match(library, /!intakeRightsConfirmed\|\|!intakeRightsReady/);
  assert.match(library, /More filters/);
  assert.match(library, /setPublicationFilter/);
  assert.match(library, /setReviewFilter/);
  assert.match(library, /disabled=\{resource\.review_status==='ARCHIVED'\}/);
  assert.match(library, /resourcesQuery\.isSuccess && !filteredResources\.length/);
});
