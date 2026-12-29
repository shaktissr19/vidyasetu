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

test('bulk import uses the admin theme and retains validation and commit gates', () => {
  const imports = read(learning + 'imports/page.tsx');
  assert.doesNotMatch(imports, /publicLearning\.module\.css/);
  assert.match(imports, /admin-two-column/);
  assert.match(imports, /stageLearningImport\(selected\)/);
  assert.match(imports, /commitLearningImport\(batchId\)/);
  assert.match(imports, /selectedBatch\.error_rows > 0/);
  assert.match(imports, /batchesQuery\.isError/);
});
test('admin topbar is opt-in and public navigation is preserved elsewhere', () => {
  const topbar = read('components/layout/GlobalTopbar.tsx');
  assert.match(layout, /<GlobalTopbar adminWorkspace/);
  assert.match(topbar, /adminWorkspace = false/);
  assert.match(topbar, /!adminWorkspace && <nav/);
  assert.match(topbar, /href="\/" className="global-topbar-control admin-website-link"/);
});
test('revenue and grievances no longer use dark cards and distinguish fetch errors', () => {
  const revenue = read(admin + 'revenue/page.tsx');
  const grievances = read(admin + 'admin/grievances/page.tsx');
  assert.doesNotMatch(revenue, /<StatCard dark/);
  assert.match(revenue, /if \(isError\)/);
  assert.doesNotMatch(grievances, /background:'#0E1830'/);
  assert.match(grievances, /detailError/);
});
test('primary text, muted text and orange action meet 4.5:1 contrast on their chosen surfaces', () => {
  const luminance = hex => {
    const rgb = hex.match(/.{2}/g).map(v => parseInt(v,16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  };
  for (const [fg,bg] of [['14213D','FFFFFF'],['53627B','F3F6FA'],['14213D','FF8A3D'],['E3EAF5','10254B']]) {
    const [a,b] = [luminance(fg),luminance(bg)].sort((x,y)=>y-x);
    assert.ok((a+.05)/(b+.05)>=4.5, fg + '/' + bg);
  }
});

test('upload entry points and Library status colors are explicit', () => {
  assert.match(pipeline, /Upload content<\/button>/);
  assert.match(pipeline, /className="admin-upload-box"/);
  assert.ok(pipeline.indexOf('className="admin-upload-box"') < pipeline.indexOf('English title *'));
  assert.match(library, /mode=upload/);
  assert.match(factory, /mode=upload/);
  assert.match(theme, /--status-fill:#E0F2E8/);
  assert.match(library, /Library list: \{apiErrorText/);
  assert.match(library, /Pending source review/);
});
