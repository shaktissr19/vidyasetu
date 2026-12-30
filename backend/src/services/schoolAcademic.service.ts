import type { PoolClient, QueryResultRow } from 'pg';
import type { UUID } from '@vidyasetu/contracts';
import { query, transaction } from '../config/db';
import { SCHOOL_GRADE_VALUES } from '../constants/schoolGrades';

export type Term = 'TERM_1' | 'TERM_2' | 'ANNUAL';
type Actor = { schoolId: UUID; userId: UUID; role: string };
type Move = { studentId: UUID; targetClassId?: UUID; outcome: 'MOVE' | 'GRADUATE' | 'TRANSFER'; rollNumber?: string };
const fail = (message: string, statusCode = 400): never => { throw Object.assign(new Error(message), { statusCode }); };
export function nextYear(year: string) {
  const match = /^(20\d{2})-(\d{2})$/.exec(year);
  if (!match || Number(match[2]) !== (Number(match[1]) + 1) % 100) return fail('Invalid academic year');
  const start = Number(match[1]) + 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
async function audit(client: PoolClient, actor: Actor, action: string, entity: string, id: UUID, data: unknown) {
  await client.query('INSERT INTO audit_log(actor_id,actor_role,school_id,action,entity_type,entity_id,new_value) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)',
    [actor.userId,actor.role,actor.schoolId,action,entity,id,JSON.stringify(data)]);
}
export async function getAcademicSetup(schoolId: UUID) {
  const { rows: [school] } = await query('SELECT academic_year FROM schools WHERE id=$1',[schoolId]);
  if (!school) return fail('School not found',404);
  const currentYear = String(school.academic_year);
  const upcoming = nextYear(currentYear);
  const [classes, students, history] = await Promise.all([
    query('SELECT id,class_name,section,academic_year,is_active FROM school_classes WHERE school_id=$1 AND academic_year IN ($2,$3) ORDER BY class_name,section',[schoolId,currentYear,upcoming]),
    query(`SELECT st.id,st.student_code,u.name,st.class_id,st.roll_number,st.grade_level,st.academic_year
      FROM students st JOIN users u ON u.id=st.user_id WHERE st.school_id=$1 AND st.status='ACTIVE' AND st.school_link_status='APPROVED' ORDER BY u.name`,[schoolId]),
    query(`SELECT action,new_value,created_at FROM audit_log WHERE school_id=$1 AND action='SCHOOL_YEAR_ROLLOVER' ORDER BY created_at DESC LIMIT 10`,[schoolId]),
  ]);
  return { currentYear, nextYear:upcoming, classes:classes.rows, students:students.rows, history:history.rows };
}
export async function prepareNextYear(actor: Actor, expectedYear: string) {
  return transaction(async client => {
    const {rows:[school]} = await client.query('SELECT academic_year FROM schools WHERE id=$1 FOR UPDATE',[actor.schoolId]);
    if (!school || school.academic_year !== expectedYear) return fail('Academic year changed; refresh and try again',409);
    const year = nextYear(expectedYear);
    const {rowCount} = await client.query(`INSERT INTO school_classes(school_id,class_name,section,academic_year,room_number,is_active)
      SELECT school_id,class_name,section,$3,room_number,TRUE FROM school_classes WHERE school_id=$1 AND academic_year=$2 AND is_active=TRUE
      ON CONFLICT(school_id,class_name,section,academic_year) DO NOTHING`,[actor.schoolId,expectedYear,year]);
    await audit(client,actor,'SCHOOL_YEAR_PREPARE','school',actor.schoolId,{year,classesCreated:rowCount});
    return {year,classesCreated:rowCount};
  });
}
export async function rollover(actor: Actor, expectedYear: string, moves: Move[]) {
  return transaction(async client => {
    const {rows:[school]} = await client.query('SELECT academic_year FROM schools WHERE id=$1 FOR UPDATE',[actor.schoolId]);
    if (!school || school.academic_year !== expectedYear) return fail('Academic year changed; refresh before continuing',409);
    const year = nextYear(expectedYear);
    const {rows:students} = await client.query(`SELECT id,class_id,grade_level,academic_year,roll_number FROM students
      WHERE school_id=$1 AND status='ACTIVE' AND school_link_status='APPROVED' FOR UPDATE`,[actor.schoolId]);
    const map = new Map(moves.map(move=>[move.studentId,move]));
    if (map.size!==moves.length || map.size!==students.length || students.some(st=>!map.has(st.id))) return fail('Every active student must have exactly one explicit outcome',409);
    if (students.some(st=>st.academic_year!==expectedYear)) return fail('Resolve mixed-year roster before rollover',409);
    // Do not advance during in-progress school tests.
    const {rows:[active]} = await client.query(`SELECT COUNT(*)::int AS count FROM exam_attempts ea JOIN exams e ON e.id=ea.exam_id
      WHERE e.school_id=$1 AND ea.status='IN_PROGRESS' AND e.end_time>NOW()`,[actor.schoolId]);
    if (Number(active.count)>0) return fail('Finish active exam attempts before rollover',409);
    const {rows:classes} = await client.query('SELECT id,class_name FROM school_classes WHERE school_id=$1 AND academic_year=$2 AND is_active=TRUE',[actor.schoolId,year]);
    if (!classes.length) return fail('Prepare next-year classes first',409);
    const classMap = new Map(classes.map(c=>[c.id,c]));
    for (const student of students) {
      const move = map.get(student.id)!;
      if (move.outcome==='MOVE') {
        const target = classMap.get(move.targetClassId);
        if (!target) return fail('Each destination must be an active next-year class in this school');
        const oldIndex = SCHOOL_GRADE_VALUES.indexOf(student.grade_level);
        const newIndex = SCHOOL_GRADE_VALUES.indexOf(target.class_name);
        if (oldIndex<0 || newIndex<oldIndex || newIndex>oldIndex+1) return fail('Choose the same or immediately following grade');
        await client.query('UPDATE students SET class_id=$2,grade_level=$3,academic_year=$4,roll_number=$5 WHERE id=$1',
          [student.id,target.id,target.class_name,year,move.rollNumber?.trim() || null]);
        await client.query(`UPDATE student_learning_preferences p SET grade_id=g.id,academic_year=$2,updated_at=NOW()
          FROM education_grade_levels g JOIN students st ON st.grade_code=g.code WHERE p.student_id=$1 AND st.id=p.student_id`,[student.id,year]);
      } else {
        if (move.outcome==='GRADUATE' && student.grade_level!=='12') return fail('Only Class 12 may be marked graduated in rollover');
        await client.query('UPDATE students SET status=$2 WHERE id=$1',[student.id,move.outcome==='GRADUATE'?'GRADUATED':'TRANSFERRED']);
      }
    }
    await client.query('UPDATE school_classes SET is_active=FALSE WHERE school_id=$1 AND academic_year=$2',[actor.schoolId,expectedYear]);
    await client.query('UPDATE schools SET academic_year=$2,total_students=$3 WHERE id=$1',[actor.schoolId,year,moves.filter(m=>m.outcome==='MOVE').length]);
    await audit(client,actor,'SCHOOL_YEAR_ROLLOVER','school',actor.schoolId,{from:expectedYear,to:year,moved:moves.filter(m=>m.outcome==='MOVE').length,graduated:moves.filter(m=>m.outcome==='GRADUATE').length,transferred:moves.filter(m=>m.outcome==='TRANSFER').length});
    return {year,processed:moves.length};
  });
}

type Assessment = { classId: UUID; title: string; subjectCode: string; term: Term; date: string; maxMarks: number };
export async function listAssessments(schoolId: UUID) {
  return (await query(`SELECT a.*,COUNT(m.student_id)::int AS students,COUNT(m.student_id) FILTER(WHERE m.marks IS NOT NULL OR m.absent)::int AS recorded
    FROM school_manual_assessments a LEFT JOIN school_manual_marks m ON m.assessment_id=a.id WHERE a.school_id=$1 GROUP BY a.id ORDER BY a.assessment_date DESC,a.created_at DESC`,[schoolId])).rows;
}
export async function createAssessment(actor: Actor, data: Assessment) {
  return transaction(async client=>{
    const {rows:[cls]} = await client.query(`SELECT sc.* FROM school_classes sc JOIN schools s ON s.id=sc.school_id WHERE sc.id=$1 AND sc.school_id=$2 AND sc.is_active=TRUE AND sc.academic_year=s.academic_year FOR SHARE OF sc`,[data.classId,actor.schoolId]);
    if (!cls) return fail('Choose an active class in the current school year');
    const start = Number(String(cls.academic_year).slice(0,4));
    if (data.date<`${start}-04-01` || data.date>=`${start+1}-04-01`) return fail('Assessment date is outside this academic year');
    const {rows:[a]}=await client.query(`INSERT INTO school_manual_assessments(school_id,class_id,academic_year,class_name,section,title,subject_code,term,assessment_date,max_marks,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[actor.schoolId,cls.id,cls.academic_year,cls.class_name,cls.section,data.title,data.subjectCode,data.term,data.date,data.maxMarks,actor.userId]);
    const {rowCount}=await client.query(`INSERT INTO school_manual_marks(assessment_id,student_id,student_name,roll_number)
      SELECT $1,st.id,u.name,st.roll_number FROM students st JOIN users u ON u.id=st.user_id WHERE st.school_id=$2 AND st.class_id=$3 AND st.status='ACTIVE' AND st.school_link_status='APPROVED'`,[a.id,actor.schoolId,cls.id]);
    if (!rowCount) return fail('The selected class has no active students');
    await audit(client,actor,'MANUAL_ASSESSMENT_CREATED','school_assessment',a.id,{classId:cls.id,title:data.title});
    return a;
  });
}
export async function getAssessment(schoolId: UUID, id: UUID) {
  const {rows:[assessment]}=await query('SELECT * FROM school_manual_assessments WHERE id=$1 AND school_id=$2',[id,schoolId]);
  if (!assessment) return fail('Assessment not found',404);
  const {rows:marks}=await query('SELECT * FROM school_manual_marks WHERE assessment_id=$1 ORDER BY student_name',[id]);
  return {assessment,marks};
}
type Mark = {studentId: UUID; marks: number | null; absent: boolean; remarks?: string};
export async function saveMarks(actor: Actor,id: UUID,marks: Mark[]) {
  return transaction(async client=>{
    const {rows:[a]}=await client.query('SELECT * FROM school_manual_assessments WHERE id=$1 AND school_id=$2 FOR UPDATE',[id,actor.schoolId]);
    if (!a) return fail('Assessment not found',404);
    if (a.status!=='DRAFT') return fail('Published results are locked',409);
    if (new Set(marks.map(m=>m.studentId)).size!==marks.length) return fail('Duplicate student');
    for (const m of marks) {
      if (m.marks!==null && (m.marks<0 || m.marks>Number(a.max_marks) || m.absent)) return fail('Marks must be within the maximum and blank for absent students');
      const {rowCount}=await client.query('UPDATE school_manual_marks SET marks=$3,absent=$4,remarks=$5,updated_at=NOW() WHERE assessment_id=$1 AND student_id=$2',[id,m.studentId,m.marks,m.absent,m.remarks||'']);
      if (!rowCount) return fail('Student is not on the assessment roster',404);
    }
    await audit(client,actor,'MANUAL_MARKS_SAVED','school_assessment',id,{students:marks.length});
    return {saved:marks.length};
  });
}
export async function publishAssessment(actor: Actor,id: UUID) {
  return transaction(async client=>{
    const {rows:[a]}=await client.query('SELECT * FROM school_manual_assessments WHERE id=$1 AND school_id=$2 FOR UPDATE',[id,actor.schoolId]);
    if (!a) return fail('Assessment not found',404);
    if (a.status!=='DRAFT') return fail('Already published',409);
    const {rows:[counts]}=await client.query('SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE marks IS NULL AND NOT absent)::int AS missing FROM school_manual_marks WHERE assessment_id=$1',[id]);
    if (!counts.total || counts.missing) return fail('Record marks or absence for every student before publication',409);
    await client.query("UPDATE school_manual_assessments SET status='PUBLISHED',published_by=$2,published_at=NOW() WHERE id=$1",[id,actor.userId]);
    await audit(client,actor,'MANUAL_ASSESSMENT_PUBLISHED','school_assessment',id,{students:counts.total});
    return {published:true};
  });
}

export async function listReportCandidates(schoolId: UUID,classId: UUID,term: Term) {
  return (await query(`SELECT DISTINCT m.student_id AS id,m.student_name AS name,st.student_code
    FROM school_manual_assessments a JOIN school_manual_marks m ON m.assessment_id=a.id JOIN students st ON st.id=m.student_id
    WHERE a.school_id=$1 AND a.class_id=$2 AND a.term=$3 AND a.status='PUBLISHED'
      AND NOT EXISTS(SELECT 1 FROM school_term_reports r WHERE r.school_id=a.school_id AND r.student_id=m.student_id AND r.class_id=a.class_id AND r.term=a.term AND r.academic_year=a.academic_year)
    ORDER BY name`,[schoolId,classId,term])).rows;
}
export async function listTermReports(schoolId: UUID) {
  return (await query('SELECT * FROM school_term_reports WHERE school_id=$1 ORDER BY published_at DESC LIMIT 500',[schoolId])).rows;
}
export async function publishTermReport(actor: Actor,studentId: UUID,classId: UUID,term:Term,remarks:string) {
  return transaction(async client=>{
    const {rows:[ctx]}=await client.query(`SELECT sc.id,sc.class_name,sc.section,sc.academic_year,s.name AS school_name,u.name AS student_name,st.student_code
      FROM school_classes sc JOIN schools s ON s.id=sc.school_id JOIN students st ON st.id=$2 JOIN users u ON u.id=st.user_id
      WHERE sc.id=$1 AND sc.school_id=$3 AND (st.school_id=$3 AND st.class_id=sc.id AND st.school_link_status='APPROVED'
        OR EXISTS(SELECT 1 FROM school_enrollment_history h WHERE h.student_id=st.id AND h.school_id=$3 AND h.class_id=sc.id))`,[classId,studentId,actor.schoolId]);
    if(!ctx) return fail('Student is not associated with this school class',404);
    const {rows:marks}=await client.query(`SELECT a.id,a.title,a.subject_code,a.assessment_date,a.max_marks,m.marks,m.absent,m.remarks
      FROM school_manual_assessments a JOIN school_manual_marks m ON m.assessment_id=a.id
      WHERE a.school_id=$1 AND a.class_id=$2 AND m.student_id=$3 AND a.term=$4 AND a.status='PUBLISHED' ORDER BY a.assessment_date,a.title`,[actor.schoolId,classId,studentId,term]);
    if(!marks.length) return fail('Publish at least one manual assessment for this term first',409);
    const {rows:[pending]}=await client.query(`SELECT COUNT(*)::int AS count FROM school_manual_assessments a JOIN school_manual_marks m ON m.assessment_id=a.id WHERE a.school_id=$1 AND a.class_id=$2 AND m.student_id=$3 AND a.term=$4 AND a.status='DRAFT'`,[actor.schoolId,classId,studentId,term]);
    if(Number(pending.count)) return fail('Publish all draft assessments for this student and term first',409);
    const {rows:[report]}=await client.query(`INSERT INTO school_term_reports(school_id,student_id,class_id,academic_year,term,snapshot,remarks,published_by)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8) ON CONFLICT DO NOTHING RETURNING *`,[actor.schoolId,studentId,classId,ctx.academic_year,term,JSON.stringify({identity:ctx,marks}),remarks,actor.userId]);
    if(!report) return fail('A report is already published for this student and term',409);
    await audit(client,actor,'TERM_REPORT_PUBLISHED','school_term_report',report.id,{studentId,classId,term});
    return report;
  });
}
export async function getPublishedTermReports(studentId: UUID, year: string) {
  return (await query('SELECT id,academic_year,term,snapshot,remarks,published_at FROM school_term_reports WHERE student_id=$1 AND academic_year=$2 ORDER BY published_at DESC',[studentId,year])).rows;
}
export async function getPublishedManualMarks(studentId: UUID,year:string,term?:string|null) {
  return (await query(`SELECT a.id AS exam_id,a.title AS exam_name,NULL AS title_hi,ARRAY[a.subject_code] AS subject_codes,a.assessment_date AS start_time,
    m.marks AS marks_obtained,a.max_marks,m.absent,m.remarks,a.term,NULL AS correct_count,NULL AS wrong_count,NULL AS skipped_count,NULL AS percentile,NULL AS rank_school,NULL AS rank_overall
    FROM school_manual_assessments a JOIN school_manual_marks m ON m.assessment_id=a.id WHERE m.student_id=$1 AND a.academic_year=$2 AND a.status='PUBLISHED' AND ($3::text IS NULL OR a.term=$3)
    ORDER BY a.assessment_date,a.title`,[studentId,year,term||null])).rows;
}
export async function getAuditHistory(schoolId: UUID) {
  return (await query(`SELECT al.id,al.action,al.entity_type,al.entity_id,al.created_at,u.name AS actor_name FROM audit_log al LEFT JOIN users u ON u.id=al.actor_id WHERE al.school_id=$1 ORDER BY al.created_at DESC LIMIT 100`,[schoolId])).rows;
}

export function detectImageType(buffer: Buffer) {
  if(buffer.length<12 || buffer.length>1048576) return null;
  if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if(buffer[0]===255 && buffer[1]===216 && buffer[2]===255) return 'image/jpeg';
  if(buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP') return 'image/webp';
  return null;
}
export async function saveLogo(actor:Actor,buffer:Buffer) {
  const type=detectImageType(buffer);
  if(!type) return fail('Upload a PNG, JPEG or WebP image of at most 1 MB');
  return transaction(async client=>{
    await client.query('INSERT INTO school_logo_images(school_id,media_type,image_data) VALUES($1,$2,$3) ON CONFLICT(school_id) DO UPDATE SET media_type=EXCLUDED.media_type,image_data=EXCLUDED.image_data,updated_at=NOW()',[actor.schoolId,type,buffer]);
    const url=`/api/v1/public/school-logo/${actor.schoolId}`;
    await client.query('UPDATE schools SET logo_url=$2 WHERE id=$1',[actor.schoolId,url]);
    await audit(client,actor,'SCHOOL_LOGO_UPDATED','school',actor.schoolId,{mediaType:type,bytes:buffer.length});
    return {logo_url:url};
  });
}
export async function getLogo(schoolId:UUID) {
  const {rows:[row]}=await query<{media_type:string;image_data:Buffer}&QueryResultRow>(`SELECT i.media_type,i.image_data FROM school_logo_images i JOIN schools s ON s.id=i.school_id WHERE i.school_id=$1 AND s.status='ACTIVE' AND s.logo_url='/api/v1/public/school-logo/'||s.id::text`,[schoolId]);
  return row;
}
