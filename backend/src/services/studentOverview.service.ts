import type { QueryResultRow } from 'pg';
import type { LanguageCode, UUID } from '@vidyasetu/contracts';
import { query } from '../config/db';
import { getAcademicLearningProgress } from './studentCanonicalLearning.service';
import * as enrollmentService from './enrollment.service';

export interface StudentOverviewRow extends QueryResultRow {
  id: UUID;
  user_id: UUID;
  student_code: string;
  grade_level: string;
  school_link_status: string;
  school_id: UUID | null;
  class_id: UUID | null;
  roll_number: string | null;
  academic_year: string;
  date_of_birth: string | Date | null;
  gender: string | null;
  name: string;
  username: string | null;
  email: string | null;
  mobile: string;
  language: LanguageCode;
  profile_photo: string | null;
  school_name: string | null;
  udise_code: string | null;
  class_name: string | null;
  section: string | null;
}

interface AcademicRankRow extends QueryResultRow {
  rank: string | number;
  average: string | number | null;
}

interface AttendanceSummaryRow extends QueryResultRow {
  working_days: number | string;
  present_days: number | string;
  absent_days: number | string;
  late_days: number | string;
  half_days: number | string;
  percentage: number | string | null;
}

interface SubjectProgressRow extends QueryResultRow {
  subject_id: UUID;
  name: string;
  name_hi: string | null;
  code: string;
  color_hex: string | null;
  total_items: number | string;
  completed_items: number | string;
  progress_pct: number | string | null;
}

interface UpcomingExamRow extends QueryResultRow {
  id: UUID;
  title: string;
  title_hi: string | null;
  type: string;
  status: string;
  start_time: string | Date;
  end_time: string | Date;
  duration_mins: number;
  prize_pool: number | string | null;
  subject_codes: string[];
  registered: boolean;
}

interface RecentResultRow extends QueryResultRow {
  id: UUID;
  title: string;
  type: string;
  start_time: string | Date;
  subject_codes: string[];
  total_marks: number | string;
  max_marks: number | string;
  correct_count: number;
  wrong_count: number;
  skipped_count: number;
  rank_school: number | null;
  rank_overall: number | null;
  percentage: number | string;
}

interface NotificationRow extends QueryResultRow {
  id: UUID;
  type: string;
  title: string;
  body: string;
  reference_type: string | null;
  reference_id: string | null;
  is_read: boolean;
  read_at: string | Date | null;
  created_at: string | Date;
}

interface TimetableRow extends QueryResultRow {
  id: UUID;
  day: string;
  period_number: number;
  start_time: string;
  end_time: string;
  subject_code: string | null;
  is_break: boolean;
  break_label: string | null;
  room_number: string | null;
  teacher_name: string | null;
}

interface AnnouncementRow extends QueryResultRow {
  id: UUID;
  title: string;
  body: string;
  is_pinned: boolean;
  published_at: string | Date;
  expires_at: string | Date | null;
}

interface RowsOnly<T extends QueryResultRow> {
  rows: T[];
}

function emptyRows<T extends QueryResultRow>(): RowsOnly<T> {
  return { rows: [] };
}

export async function getStudent(userId: UUID): Promise<StudentOverviewRow> {
  const { rows: [student] } = await query<StudentOverviewRow>(
    `SELECT s.id, s.user_id, s.student_code, s.grade_level, s.school_link_status,
            s.school_id, s.class_id, s.roll_number, s.academic_year, s.date_of_birth, s.gender,
            u.name, u.username, u.email, u.mobile, u.language, u.profile_photo,
            sch.name AS school_name, sch.udise_code,
            sc.class_name, sc.section
     FROM students s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN schools sch ON sch.id = s.school_id
     LEFT JOIN school_classes sc ON sc.id = s.class_id
     WHERE s.user_id = $1 AND s.status = 'ACTIVE'`,
    [userId],
  );
  if (!student) {
    throw Object.assign(new Error('Student profile not found'), { statusCode: 404 });
  }
  return student;
}

async function getAcademicRank(
  student: StudentOverviewRow,
  scope: 'class' | 'school',
): Promise<{ rank: number; average: number } | null> {
  if (student.school_link_status !== 'APPROVED' || !student.class_id || !student.school_id) {
    return null;
  }
  const scopePredicate = scope === 'school' ? 's2.school_id = $1' : 's2.class_id = $1';
  const scopeValue = scope === 'school' ? student.school_id : student.class_id;

  const { rows: [row] } = await query<AcademicRankRow>(
    `WITH student_scores AS (
       SELECT s2.id AS student_id,
              SUM(ea.total_marks)::numeric / NULLIF(SUM(e.total_questions * e.marks_per_question),0) * 100 AS avg_pct
       FROM students s2
       JOIN exam_attempts ea ON ea.student_id = s2.id AND ea.status = 'SCORED'
       JOIN exams e ON e.id = ea.exam_id AND e.type = 'SCHOOL_TEST'
       WHERE ${scopePredicate}
         AND s2.status = 'ACTIVE'
         AND s2.school_link_status = 'APPROVED'
         AND s2.grade_level=$3 AND s2.academic_year=$4
         AND e.status='COMPLETED'
         AND e.start_time >= make_date(split_part($4,'-',1)::int,4,1)
         AND e.start_time < make_date(split_part($4,'-',1)::int+1,4,1)
       GROUP BY s2.id
     ), ranked AS (
       SELECT student_id, avg_pct,
              RANK() OVER (ORDER BY avg_pct DESC NULLS LAST) AS rank
       FROM student_scores
     )
     SELECT rank, ROUND(avg_pct::numeric, 1) AS average
     FROM ranked WHERE student_id = $2`,
    [scopeValue, student.id, student.grade_level, student.academic_year],
  );
  return row ? { rank: Number(row.rank), average: Number(row.average || 0) } : null;
}

async function getOverviewSubjectProgress(userId: UUID, student: StudentOverviewRow, grade: string) {
  const {rows:[schema]} = await query("SELECT to_regclass('public.learning_resource_grades') IS NOT NULL AS ready");
  if (schema?.ready) return { rows: (await getAcademicLearningProgress(userId)).subjects };
  // Compatibility with pre-catalogue deployments. Production preflight now
  // requires canonical learning tables; do not silently fall back on API errors.
  return query<SubjectProgressRow>(`SELECT sub.id AS subject_id,sub.name,sub.name_hi,sub.code,sub.color_hex,
      COUNT(ci.id)::int AS total_items,COUNT(scp.id) FILTER (WHERE scp.is_completed)::int AS completed_items,
      ROUND(100.0*COUNT(scp.id) FILTER(WHERE scp.is_completed)/NULLIF(COUNT(ci.id),0)) AS progress_pct
    FROM subjects sub JOIN chapters ch ON ch.subject_id=sub.id AND ch.class_name=$2 AND ch.is_active
    JOIN content_items ci ON ci.chapter_id=ch.id AND ci.status='PUBLISHED'
    LEFT JOIN student_content_progress scp ON scp.content_item_id=ci.id AND scp.student_id=$1
    WHERE sub.is_active GROUP BY sub.id ORDER BY sub.sort_order,sub.name`,[student.id,grade]);
}

export async function getDashboard(userId: UUID): Promise<{
  student: {
    id: UUID;
    userId: UUID;
    studentCode: string;
    name: string;
    username: string | null;
    email: string | null;
    mobile: string;
    language: LanguageCode;
    profilePhoto: string | null;
    gradeLevel: string;
    className: string;
    section: string | null;
    classLabel: string;
    schoolName: string | null;
    schoolLinkStatus: string;
    rollNumber: string | null;
    academicYear: string;
  };
  schoolLink: enrollmentService.StudentLinkSummary | null;
  monthlyAttendance: AttendanceSummaryRow | null;
  attendance: AttendanceSummaryRow | null;
  subjectProgress: SubjectProgressRow[];
  subjects: SubjectProgressRow[];
  upcomingExams: UpcomingExamRow[];
  recentResults: RecentResultRow[];
  academic: {
    average: number | null;
    classRank: number | null;
    schoolRank: number | null;
    scoredSchoolTests: number;
  };
  timetable: TimetableRow[];
  announcements: AnnouncementRow[];
  notifications: NotificationRow[];
  unreadNotifications: number;
}> {
  const student = await getStudent(userId);
  const grade = student.class_name || student.grade_level;
  const approvedSchool = Boolean(
    student.school_link_status === 'APPROVED' && student.school_id && student.class_id,
  );

  const [
    attendanceResult,
    subjectProgressResult,
    examsResult,
    recentResultsResult,
    notificationResult,
    timetableResult,
    announcementResult,
    classAcademicRank,
    schoolAcademicRank,
    linkSummary,
    annualTests,
    unreadResult,
  ] = await Promise.all([
    approvedSchool
      ? query<AttendanceSummaryRow>(
          `SELECT working_days, present_days, absent_days, late_days, half_days, percentage
           FROM attendance_monthly_summary
           WHERE student_id = $1
             AND year = EXTRACT(YEAR FROM CURRENT_DATE)
             AND month = EXTRACT(MONTH FROM CURRENT_DATE)`,
          [student.id],
        )
      : Promise.resolve(emptyRows<AttendanceSummaryRow>()),
    getOverviewSubjectProgress(userId,student,grade),
    query<UpcomingExamRow>(
      `SELECT e.id, e.title, e.title_hi, e.type, e.status, e.start_time, e.end_time,
              e.duration_mins, e.prize_pool, e.subject_codes,
              (er.id IS NOT NULL) AS registered
       FROM exams e
       LEFT JOIN exam_registrations er ON er.exam_id = e.id AND er.student_id = $1
       WHERE e.status IN ('REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE')
         AND e.end_time > NOW()
         AND (e.start_time > NOW() OR e.status='LIVE')
         AND ($2 = ANY(e.class_names) OR cardinality(e.class_names) = 0)
         AND (e.school_id IS NULL OR ($3::uuid IS NOT NULL AND e.school_id = $3::uuid))
       ORDER BY e.start_time ASC
       LIMIT 5`,
      [student.id, grade, approvedSchool ? student.school_id : null],
    ),
    query<RecentResultRow>(
      `SELECT e.id, e.title, e.type, e.start_time, e.subject_codes,
              ea.total_marks,
              (e.total_questions * e.marks_per_question) AS max_marks,
              ea.correct_count, ea.wrong_count, ea.skipped_count,
              ea.rank_school, ea.rank_overall,
              ROUND(
                CASE WHEN e.total_questions > 0 AND e.marks_per_question > 0
                  THEN (ea.total_marks / (e.total_questions * e.marks_per_question)) * 100
                  ELSE 0 END,
                1
              ) AS percentage
       FROM exam_attempts ea
       JOIN exams e ON e.id = ea.exam_id
       WHERE ea.student_id = $1 AND ea.status = 'SCORED' AND e.status='COMPLETED'
       ORDER BY ea.submitted_at DESC
       LIMIT 8`,
      [student.id],
    ),
    query<NotificationRow>(
      `SELECT id, type, title, body, reference_type, reference_id, is_read, read_at, sent_at AS created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY sent_at DESC
       LIMIT 8`,
      [userId],
    ),
    approvedSchool
      ? query<TimetableRow>(
          `SELECT tp.id, tp.day, tp.period_number, tp.start_time, tp.end_time,
                  tp.subject_code, tp.is_break, tp.break_label, tp.room_number,
                  u.name AS teacher_name
           FROM timetable_periods tp
           LEFT JOIN teachers t ON t.id = tp.teacher_id
           LEFT JOIN users u ON u.id = t.user_id
           WHERE tp.class_id = $1
           ORDER BY ARRAY_POSITION(ARRAY['MON','TUE','WED','THU','FRI','SAT']::text[], tp.day::text), tp.period_number`,
          [student.class_id],
        )
      : Promise.resolve(emptyRows<TimetableRow>()),
    approvedSchool
      ? query<AnnouncementRow>(
          `SELECT a.id, a.title, a.body, a.is_pinned, a.published_at, a.expires_at
           FROM announcements a
           WHERE a.school_id = $1
             AND a.published_at <= NOW()
             AND (a.expires_at IS NULL OR a.expires_at > NOW())
             AND ('STUDENT' = ANY(a.target_roles))
             AND (cardinality(a.target_classes) = 0 OR $2 = ANY(a.target_classes))
           ORDER BY a.is_pinned DESC, a.published_at DESC
           LIMIT 8`,
          [student.school_id, grade],
        )
      : Promise.resolve(emptyRows<AnnouncementRow>()),
    getAcademicRank(student, 'class'),
    getAcademicRank(student, 'school'),
    enrollmentService.getStudentLinkSummary(userId),
    approvedSchool ? query(`SELECT COUNT(*)::int AS count,
      ROUND(SUM(ea.total_marks)::numeric / NULLIF(SUM(e.total_questions * e.marks_per_question),0) * 100,1) AS average
      FROM exam_attempts ea JOIN exams e ON e.id=ea.exam_id
      WHERE ea.student_id=$1 AND ea.status='SCORED' AND e.type='SCHOOL_TEST' AND e.status='COMPLETED'
        AND e.start_time >= make_date(split_part($2,'-',1)::int,4,1)
        AND e.start_time < make_date(split_part($2,'-',1)::int+1,4,1)`,[student.id,student.academic_year]) : Promise.resolve({ rows: [] }),
    query(`SELECT COUNT(*)::int AS count FROM notifications WHERE user_id=$1 AND NOT is_read`,[userId]),
  ]);

  const recentResults = recentResultsResult.rows;
  const annual = annualTests.rows[0];
  const academicAverage = annual?.average == null ? null : Number(annual.average);

  return {
    student: {
      id: student.id,
      userId: student.user_id,
      studentCode: student.student_code,
      name: student.name,
      username: student.username,
      email: student.email,
      mobile: student.mobile,
      language: student.language,
      profilePhoto: student.profile_photo,
      gradeLevel: grade,
      className: student.class_name || grade,
      section: student.section || null,
      classLabel: student.class_name ? `${student.class_name}-${student.section}` : `Class ${grade}`,
      schoolName: student.school_name,
      schoolLinkStatus: student.school_link_status,
      rollNumber: student.roll_number,
      academicYear: student.academic_year,
    },
    schoolLink: linkSummary,
    monthlyAttendance: attendanceResult.rows[0] || null,
    attendance: attendanceResult.rows[0] || null,
    subjectProgress: subjectProgressResult.rows,
    subjects: subjectProgressResult.rows,
    upcomingExams: examsResult.rows,
    recentResults,
    academic: {
      average: academicAverage,
      classRank: classAcademicRank?.rank || null,
      schoolRank: schoolAcademicRank?.rank || null,
      scoredSchoolTests: Number(annual?.count || 0),
    },
    timetable: timetableResult.rows,
    announcements: announcementResult.rows,
    notifications: notificationResult.rows,
    unreadNotifications: Number(unreadResult.rows[0]?.count || 0),
  };
}
