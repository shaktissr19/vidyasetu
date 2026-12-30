import type { QueryResultRow } from 'pg';
import type { UUID } from '@vidyasetu/contracts';
import { query } from '../config/db';
import {
  canAccessLearningRequirement,
  getLearningAccessContext,
  learningAccessLockReason,
  type LearningAccessContext,
} from './learningEntitlement.service';

interface StudentContextRow extends QueryResultRow {
  student_id: UUID;
  grade_level: string;
  grade_code: string | null;
  class_name: string | null;
  school_id: UUID | null;
  school_name: string | null;
  board_code: string | null;
  board_name: string | null;
  language: string;
  academic_year: string | null;
  medium: string;
}

interface ResourceAccessRow extends QueryResultRow {
  id: UUID;
  access_requirement: string;
}

function appError(message: string, statusCode: number): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

export function canonicalGradeCode(ctx: StudentContextRow): string {
  if (ctx.grade_code) return ctx.grade_code;
  const raw = String(ctx.class_name || ctx.grade_level || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (['PN', 'PRENURSERY', 'PRE_NURSERY'].includes(raw)) return 'PRE_NURSERY';
  if (raw === 'NURSERY') return 'NURSERY';
  if (['LKG', 'LOWER_KG', 'LOWER_KINDERGARTEN'].includes(raw)) return 'LKG';
  if (['UKG', 'UPPER_KG', 'UPPER_KINDERGARTEN'].includes(raw)) return 'UKG';
  const numeric = raw.match(/^(?:CLASS_)?(\d{1,2})$/);
  if (numeric) {
    const value = Number.parseInt(numeric[1], 10);
    if (value >= 1 && value <= 12) return `CLASS_${value}`;
  }
  throw appError('Student grade is not supported by the Learning catalogue', 409);
}

function gradeNumber(gradeCode: string): number | null {
  const match = gradeCode.match(/^CLASS_(\d{1,2})$/);
  if (!match) return null;
  const value = Number.parseInt(match[1], 10);
  return value >= 1 && value <= 12 ? value : null;
}

function gradeLabel(gradeCode: string): string {
  if (gradeCode === 'PRE_NURSERY') return 'Pre-Nursery';
  if (gradeCode === 'NURSERY') return 'Nursery';
  if (gradeCode === 'LKG') return 'LKG';
  if (gradeCode === 'UKG') return 'UKG';
  const numeric = gradeNumber(gradeCode);
  return numeric ? `Class ${numeric}` : gradeCode.replaceAll('_', ' ');
}

// Learner catalogues only expose resources that the VidyaSetu player can render.
// `source_url` is provenance, never a learner playback fallback.
export const PLAYABLE_RESOURCE_SQL = `(
  (lr.resource_type::text IN ('VIDEO','AUDIO','IMAGE','PDF','WORKSHEET','QUESTION_PAPER')
    AND NULLIF(BTRIM(lr.file_key),'') IS NOT NULL)
  OR (lr.resource_type::text IN ('ARTICLE','QUIZ')
    AND (NULLIF(BTRIM(lr.body_markdown),'') IS NOT NULL OR NULLIF(BTRIM(lr.body_markdown_hi),'') IS NOT NULL))
  OR (to_jsonb(lr)->>'delivery_mode'='OFFICIAL_EMBED' AND NULLIF(BTRIM(lr.external_url),'') IS NOT NULL)
)`;

export async function getStudentContext(userId: UUID): Promise<StudentContextRow> {
  const { rows: [student] } = await query<StudentContextRow>(
    `SELECT s.id AS student_id, s.grade_level, to_jsonb(s)->>'grade_code' AS grade_code, sc.class_name,
            CASE WHEN COALESCE(to_jsonb(s)->>'school_link_status','APPROVED')='APPROVED' THEN s.school_id END AS school_id, sch.name AS school_name,u.language,to_jsonb(s)->>'academic_year' AS academic_year,
            COALESCE(NULLIF(to_jsonb(sch)->>'medium',''),NULLIF(to_jsonb(sch)->'settings'->>'medium',''),'en') AS medium,
            eb.board_code, eb.board_name
     FROM students s
     JOIN users u ON u.id=s.user_id
     LEFT JOIN school_classes sc ON sc.id=s.class_id AND COALESCE(to_jsonb(s)->>'school_link_status','APPROVED')='APPROVED'
     LEFT JOIN schools sch ON sch.id=s.school_id AND COALESCE(to_jsonb(s)->>'school_link_status','APPROVED')='APPROVED'
     LEFT JOIN LATERAL (
       SELECT candidate.code AS board_code, candidate.name AS board_name
       FROM education_boards candidate
       WHERE candidate.id=sch.board_id
          OR (sch.board_id IS NULL AND (
            regexp_replace(lower(trim(COALESCE(to_jsonb(sch)->>'board',''))), '[^a-z0-9]', '', 'g') IN (
              regexp_replace(lower(candidate.code), '[^a-z0-9]', '', 'g'),
              regexp_replace(lower(candidate.short_name), '[^a-z0-9]', '', 'g'),
              regexp_replace(lower(candidate.name), '[^a-z0-9]', '', 'g')
            )
            OR (candidate.code='CISCE' AND regexp_replace(lower(trim(COALESCE(to_jsonb(sch)->>'board',''))), '[^a-z0-9]', '', 'g') IN ('icse','isc'))
          ))
       ORDER BY CASE WHEN candidate.id=sch.board_id THEN 0 ELSE 1 END
       LIMIT 1
     ) eb ON TRUE
     WHERE s.user_id=$1::uuid AND s.status='ACTIVE'`,
    [userId],
  );
  if (!student) throw appError('Student profile not found', 404);
  if (!student.school_id) {
    const schema = await query("SELECT to_regclass('public.student_learning_preferences') IS NOT NULL AS ready");
    if (schema.rows[0]?.ready) {
      const { rows:[preference] } = await query(`SELECT eb.code AS board_code,eb.name AS board_name,egl.code AS grade_code,p.language AS medium,p.academic_year FROM student_learning_preferences p JOIN education_boards eb ON eb.id=p.board_id JOIN education_grade_levels egl ON egl.id=p.grade_id WHERE p.student_id=$1 AND eb.is_active=TRUE AND egl.is_active=TRUE`,[student.student_id]);
      if (preference) Object.assign(student,preference);
    }
  }
  return student;
}

export function resourceScopeSql(boardParam: number, gradeCodeParam: number, classParam: number): string {
  return `
    (
      EXISTS (
        SELECT 1
        FROM learning_resource_grades lrg_scope
        JOIN education_grade_levels egl_scope ON egl_scope.id=lrg_scope.grade_id
        WHERE lrg_scope.resource_id=lr.id AND egl_scope.code=$${gradeCodeParam}
      )
      OR (
        NOT EXISTS (SELECT 1 FROM learning_resource_grades lrg_none WHERE lrg_none.resource_id=lr.id)
        AND (
          ($${classParam}::int IS NULL AND lr.class_min IS NULL AND lr.class_max IS NULL)
          OR (
            $${classParam}::int IS NOT NULL
            AND (lr.class_min IS NULL OR lr.class_min <= $${classParam})
            AND (lr.class_max IS NULL OR lr.class_max >= $${classParam})
          )
        )
      )
    )
    AND EXISTS (
      SELECT 1
      FROM learning_resource_boards lrb_scope
      JOIN education_boards eb_scope ON eb_scope.id=lrb_scope.board_id
      WHERE lrb_scope.resource_id=lr.id
        AND (eb_scope.code='COMMON' OR eb_scope.code=$${boardParam})
    )`;
}

function accessSummary(access: LearningAccessContext) {
  return {
    tier: access.tier,
    individualSubscriber: access.individualSubscriber,
    schoolLicensed: access.schoolLicensed,
    subscriberAccess: access.subscriberAccess,
  };
}

interface CanonicalCatalogueRow extends QueryResultRow {
  id: UUID;
  code: string;
  name: string;
  name_hi: string | null;
  color_hex: string | null;
  resource_count: number;
  accessible_resource_count: number;
  completed_resource_count: number;
  started_resource_count: number;
}

export async function getCanonicalLearningCatalogue(userId: UUID) {
  const [student, access] = await Promise.all([
    getStudentContext(userId),
    getLearningAccessContext(userId),
  ]);
  const gradeCode = canonicalGradeCode(student);
  const grade = gradeNumber(gradeCode);
  const board = student.board_code || 'COMMON';

  const { rows } = await query<CanonicalCatalogueRow>(
    `SELECT sub.id,
            sub.code,
            sub.name,
            sub.name_hi, sub.color_hex,
            COUNT(DISTINCT lr.id)::int AS resource_count,
            COUNT(DISTINCT lr.id) FILTER (
              WHERE COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED')
                 OR (to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $4::boolean)
            )::int AS accessible_resource_count,
            COUNT(DISTINCT lr.id) FILTER (
              WHERE slrp.is_completed=TRUE
                AND (COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED')
                     OR (to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $4::boolean))
            )::int AS completed_resource_count,
            COUNT(DISTINCT lr.id) FILTER (
              WHERE slrp.resource_id IS NOT NULL
                AND (COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED')
                     OR (to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $4::boolean))
            )::int AS started_resource_count
     FROM learning_resources lr
     JOIN subjects sub ON sub.id=lr.subject_id
     LEFT JOIN student_learning_resource_progress slrp
       ON slrp.resource_id=lr.id AND slrp.student_id=$1::uuid
     WHERE lr.review_status='PUBLISHED'
       AND lr.category='ACADEMIC'
       AND lr.visibility IN ('PUBLIC','REGISTERED','CLASS_ONLY')
       AND ${PLAYABLE_RESOURCE_SQL}
       AND ${resourceScopeSql(2, 3, 5)}
       AND ${await getResourceGovernanceSql(6, 7)}
     GROUP BY sub.id,sub.code,sub.name,sub.name_hi,sub.color_hex
     ORDER BY sub.name`,
    [student.student_id, board, gradeCode, access.subscriberAccess, grade, student.medium, student.school_id],
  );

  return {
    learner: {
      studentId: student.student_id,
      gradeCode,
      gradeLabel: gradeLabel(gradeCode),
      className: grade ?? student.grade_level,
      schoolName: student.school_name,
      boardCode: board,
      boardName: student.board_name || 'Cross-board / Common Learning',
    },
    access: accessSummary(access),
    subjects: rows.map(row => ({ ...row, progress_pct: row.accessible_resource_count ? Math.round(100 * row.completed_resource_count / row.accessible_resource_count) : 0 })),
  };
}

export async function getCanonicalSubjectResources(userId: UUID, subjectId: UUID) {
  const [student, access] = await Promise.all([
    getStudentContext(userId),
    getLearningAccessContext(userId),
  ]);
  const gradeCode = canonicalGradeCode(student);
  const grade = gradeNumber(gradeCode);
  const board = student.board_code || 'COMMON';

  const { rows: [subject] } = await query(
    `SELECT id, code, name, name_hi FROM subjects WHERE id=$1::uuid`,
    [subjectId],
  );
  if (!subject) throw appError('Subject not found', 404);

  const { rows } = await query(
    `SELECT lr.id, lr.public_slug, lr.title, lr.title_hi, lr.summary, lr.summary_hi,
            to_jsonb(lr)->>'difficulty' AS difficulty,to_jsonb(lr)->>'transcript' AS transcript,to_jsonb(lr)->>'alt_text' AS alt_text,
            lr.resource_type, lr.category, lr.visibility, COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') AS access_requirement,
            lr.thumbnail_url, lr.duration_secs, lr.is_offline_ready, lr.is_featured_public,
            lcs.code AS source_code, lcs.name AS source_name,
            COALESCE(slrp.progress_pct,0)::float AS progress_pct,
            COALESCE(slrp.is_completed,FALSE) AS is_completed,
            EXISTS (
              SELECT 1 FROM student_learning_bookmarks b
              WHERE b.student_id=$1::uuid AND b.resource_id=lr.id
            ) AS bookmarked,
            COALESCE(
              ARRAY_AGG(DISTINCT lc.name) FILTER (WHERE lc.name IS NOT NULL),
              ARRAY[]::varchar[]
            ) AS concept_names,
            CASE
              WHEN COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED') THEN TRUE
              WHEN to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $4::boolean THEN TRUE
              ELSE FALSE
            END AS is_accessible
     FROM learning_resources lr
     JOIN learning_content_sources lcs ON lcs.id=lr.source_id
     LEFT JOIN student_learning_resource_progress slrp
       ON slrp.resource_id=lr.id AND slrp.student_id=$1::uuid
     LEFT JOIN learning_resource_concepts lrc ON lrc.resource_id=lr.id
     LEFT JOIN learning_concepts lc ON lc.id=lrc.concept_id
     WHERE lr.review_status='PUBLISHED'
       AND lr.category='ACADEMIC'
       AND lr.subject_id=$6::uuid
       AND lr.visibility IN ('PUBLIC','REGISTERED','CLASS_ONLY')
       AND ${PLAYABLE_RESOURCE_SQL}
       AND ${resourceScopeSql(2, 3, 5)}
       AND ${await getResourceGovernanceSql(7, 8)}
     GROUP BY lr.id, lcs.id, slrp.student_id, slrp.resource_id
     ORDER BY
       CASE WHEN COALESCE(slrp.is_completed,FALSE) THEN 2
            WHEN COALESCE(slrp.progress_pct,0) > 0 THEN 0 ELSE 1 END,
       lr.is_featured_public DESC,
       lr.sort_order,
       lr.published_at DESC NULLS LAST`,
    [student.student_id, board, gradeCode, access.subscriberAccess, grade, subjectId, student.medium, student.school_id],
  );

  return {
    subject,
    access: accessSummary(access),
    resources: rows.map((row: Record<string, unknown>) => ({
      ...row,
      lock_reason: Boolean(row.is_accessible)
        ? null
        : learningAccessLockReason(String(row.access_requirement || 'REGISTERED'), access),
    })),
  };
}

// Shared by discovery and direct access. Parameters $2/$3/$5/$6 are
// the learner board, grade, language and school respectively.
function assetScopeSql(languageParam = 5, schoolParam = 6, boardParam = 2, gradeParam = 3): string {
  return `       (
         NOT EXISTS (SELECT 1 FROM learning_asset_nodes scoped_node JOIN learning_content_assets scoped_asset ON scoped_asset.id=scoped_node.asset_id WHERE scoped_asset.resource_id=lr.id)
         OR EXISTS (
           SELECT 1 FROM learning_asset_nodes scoped_node
           JOIN learning_content_assets scoped_asset ON scoped_asset.id=scoped_node.asset_id
           WHERE scoped_asset.resource_id=lr.id AND (
             scoped_node.visibility='PUBLIC'
             OR (scoped_node.board_id=(SELECT id FROM education_boards WHERE code=$${boardParam})
                 AND scoped_node.grade_code=$${gradeParam}
                 AND scoped_node.medium=CASE WHEN $${languageParam}='hi' THEN 'hi' ELSE 'en' END
                 AND scoped_node.visibility='CLASS_RESTRICTED')
             OR (scoped_node.board_id=(SELECT id FROM education_boards WHERE code=$${boardParam})
                 AND scoped_node.grade_code=$${gradeParam}
                 AND scoped_node.medium=CASE WHEN $${languageParam}='hi' THEN 'hi' ELSE 'en' END
                 AND scoped_node.visibility='SCHOOL_PRIVATE' AND scoped_node.school_id=$${schoolParam}::uuid)
           )
         )
       )`;
}

export async function getResourceGovernanceSql(languageParam = 5, schoolParam = 6, boardParam = 2, gradeParam = 3): Promise<string> {
  const { rows: [schema] } = await query(`SELECT to_regclass('public.learning_asset_nodes') IS NOT NULL
    AND to_regclass('public.learning_content_assets') IS NOT NULL AS scoped,
    to_regclass('public.learning_asset_moderation') IS NOT NULL AS moderated`);
  const scope = schema?.scoped ? assetScopeSql(languageParam,schoolParam,boardParam,gradeParam)
    : `($${languageParam}::text IS NULL OR $${languageParam}::text IS NOT NULL) AND ($${schoolParam}::uuid IS NULL OR $${schoolParam}::uuid IS NOT NULL)`;
  const moderation = schema?.moderated
    ? "NOT EXISTS (SELECT 1 FROM learning_asset_moderation m WHERE m.asset_id=lr.asset_id AND m.state='TAKEN_DOWN')"
    : 'TRUE';
  return `(${scope}) AND (${moderation})`;
}

async function assertResourceForLearner(userId: UUID, resourceId: UUID) {
  const [student, access] = await Promise.all([
    getStudentContext(userId),
    getLearningAccessContext(userId),
  ]);
  const gradeCode = canonicalGradeCode(student);
  const grade = gradeNumber(gradeCode);
  const board = student.board_code || 'COMMON';

  // Existing certified Learning regression environments intentionally stop
  // before migration 044. Preserve their legacy access contract until the
  // entitlement schema is explicitly installed; after 044, enforce the new
  // commercial access requirement at this same boundary.
  const selectAccess = access.schemaReady
    ? 'lr.access_requirement::text AS access_requirement'
    : "'REGISTERED'::text AS access_requirement";

  const { rows: [resource] } = await query<ResourceAccessRow>(
    `SELECT lr.id, ${selectAccess}
     FROM learning_resources lr
     WHERE lr.id=$1::uuid
       AND lr.review_status='PUBLISHED'
       AND lr.visibility IN ('PUBLIC','REGISTERED','CLASS_ONLY')
       AND ${PLAYABLE_RESOURCE_SQL}
       AND ${resourceScopeSql(2, 3, 4)}
       AND ${await getResourceGovernanceSql()}`,
    [resourceId, board, gradeCode, grade, student.medium, student.school_id],
  );
  if (!resource) throw appError('Learning resource not found for this learner', 404);
  if (!canAccessLearningRequirement(resource.access_requirement, access)) {
    throw appError(learningAccessLockReason(resource.access_requirement, access) || 'Learning access required', 403);
  }
  return { student, access, resource };
}

export async function getCanonicalLearningResource(userId: UUID, resourceId: UUID) {
  const { student, access } = await assertResourceForLearner(userId, resourceId);
  const { rows: [resource] } = await query(
    `SELECT lr.id, lr.public_slug, lr.title, lr.title_hi, lr.summary, lr.summary_hi,
            lr.body_markdown, lr.body_markdown_hi, to_jsonb(lr)->>'difficulty' AS difficulty,to_jsonb(lr)->>'transcript' AS transcript,to_jsonb(lr)->>'alt_text' AS alt_text,
            lr.resource_type, lr.category,
            lr.visibility, COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') AS access_requirement, lr.language,
            lr.class_min, lr.class_max, lr.thumbnail_url, lr.duration_secs,
            lr.external_url, lr.source_url, lr.file_key, lr.licence, lr.licence_url,
            lr.attribution_text, lr.is_offline_ready, lr.published_at,
            to_jsonb(lr)->>'delivery_mode' AS delivery_mode,
            to_jsonb(lr)->>'rights_status' AS rights_status,
            sub.id AS subject_id, sub.code AS subject_code, sub.name AS subject_name,
            lcs.code AS source_code, lcs.name AS source_name, lcs.source_kind,
            COALESCE(slrp.progress_pct,0)::float AS progress_pct,
            COALESCE(slrp.is_completed,FALSE) AS is_completed,
            EXISTS (
              SELECT 1 FROM student_learning_bookmarks b
              WHERE b.student_id=$2::uuid AND b.resource_id=lr.id
            ) AS bookmarked,
            COALESCE(
              jsonb_agg(DISTINCT jsonb_build_object(
                'id',lc.id,'code',lc.code,'name',lc.name,'nameHi',lc.name_hi,
                'journeyStage',lrc.journey_stage
              )) FILTER (WHERE lc.id IS NOT NULL),
              '[]'::jsonb
            ) AS concepts
     FROM learning_resources lr
     JOIN learning_content_sources lcs ON lcs.id=lr.source_id
     LEFT JOIN subjects sub ON sub.id=lr.subject_id
     LEFT JOIN student_learning_resource_progress slrp
       ON slrp.resource_id=lr.id AND slrp.student_id=$2::uuid
     LEFT JOIN learning_resource_concepts lrc ON lrc.resource_id=lr.id
     LEFT JOIN learning_concepts lc ON lc.id=lrc.concept_id
     WHERE lr.id=$1::uuid
     GROUP BY lr.id, sub.id, lcs.id, slrp.student_id, slrp.resource_id`,
    [resourceId, student.student_id],
  );
  if (!resource) throw appError('Learning resource not found', 404);
  return { ...resource, access: accessSummary(access) };
}

export async function updateCanonicalResourceProgress(userId: UUID, resourceId: UUID, progressPct: number) {
  const { student } = await assertResourceForLearner(userId, resourceId);
  const progress = Math.min(Math.max(progressPct, 0), 100);
  const { rows: [row] } = await query(
    `INSERT INTO student_learning_resource_progress
       (student_id,resource_id,progress_pct,is_completed,last_accessed,completed_at)
     VALUES($1::uuid,$2::uuid,$3::numeric,($3::numeric>=100::numeric),NOW(),
            CASE WHEN $3::numeric>=100::numeric THEN NOW() ELSE NULL END)
     ON CONFLICT(student_id,resource_id) DO UPDATE SET
       progress_pct=GREATEST(student_learning_resource_progress.progress_pct,EXCLUDED.progress_pct),
       is_completed=student_learning_resource_progress.is_completed OR EXCLUDED.is_completed,
       last_accessed=NOW(),
       completed_at=CASE
         WHEN student_learning_resource_progress.completed_at IS NOT NULL THEN student_learning_resource_progress.completed_at
         WHEN EXCLUDED.is_completed THEN NOW() ELSE NULL END,
       updated_at=NOW()
     RETURNING resource_id,progress_pct::float,is_completed,last_accessed,completed_at`,
    [student.student_id, resourceId, progress],
  );
  return row;
}

export async function addCanonicalBookmark(userId: UUID, resourceId: UUID) {
  const { student } = await assertResourceForLearner(userId, resourceId);
  await query(
    `INSERT INTO student_learning_bookmarks(student_id,resource_id)
     VALUES($1::uuid,$2::uuid) ON CONFLICT DO NOTHING`,
    [student.student_id, resourceId],
  );
  return { bookmarked: true };
}

export async function removeCanonicalBookmark(userId: UUID, resourceId: UUID) {
  const student = await getStudentContext(userId);
  await query(
    `DELETE FROM student_learning_bookmarks WHERE student_id=$1::uuid AND resource_id=$2::uuid`,
    [student.student_id, resourceId],
  );
  return { bookmarked: false };
}

export interface StudentCatalogueSearch {
  q?: string;
  subjects?: string[];
  type?: string;
  saved?: boolean;
  offset?: number;
}

// Return metadata only. Playback and saving always recheck access at the
// resource endpoint, including after a subscription or school change.
export async function searchStudentLearning(userId: UUID, filters: StudentCatalogueSearch) {
  const [student, access] = await Promise.all([getStudentContext(userId), getLearningAccessContext(userId)]);
  const gradeCode = canonicalGradeCode(student);
  const grade = gradeNumber(gradeCode);
  const board = student.board_code || 'COMMON';
  const subjects = filters.subjects?.length ? filters.subjects : null;
  const offset = Math.max(0, Math.min(100000, filters.offset || 0));
  const { rows } = await query(
    `SELECT lr.id,lr.title,lr.title_hi,lr.summary,lr.resource_type,lr.category,
            COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') AS access_requirement,sub.name AS subject_name,lr.duration_secs,
            COALESCE(p.progress_pct,0)::float AS progress_pct,COALESCE(p.is_completed,FALSE) AS is_completed,
            EXISTS(SELECT 1 FROM student_learning_bookmarks b WHERE b.student_id=$1::uuid AND b.resource_id=lr.id) AS bookmarked,
            (COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED') OR
              (to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $7::boolean)) AS is_accessible,
            count(*) OVER()::int AS total_count
     FROM learning_resources lr
     LEFT JOIN subjects sub ON sub.id=lr.subject_id
     LEFT JOIN student_learning_resource_progress p ON p.resource_id=lr.id AND p.student_id=$1::uuid
     WHERE lr.review_status='PUBLISHED'
       AND lr.visibility IN ('PUBLIC','REGISTERED','CLASS_ONLY')
       AND ${PLAYABLE_RESOURCE_SQL}
       AND ${resourceScopeSql(2,3,4)}
       AND ${await getResourceGovernanceSql()}
       AND ($8::text='' OR strpos(lower(concat_ws(' ',lr.title,lr.title_hi,lr.summary,lr.subject_label,lr.chapter_label,lr.topic_label,sub.name)),lower($8))>0)
       AND ($9::uuid[] IS NULL OR lr.subject_id=ANY($9))
       AND ($10::text IS NULL OR lr.resource_type::text=$10)
       AND (NOT $11::boolean OR EXISTS(SELECT 1 FROM student_learning_bookmarks b WHERE b.student_id=$1::uuid AND b.resource_id=lr.id))
     ORDER BY lr.published_at DESC NULLS LAST,lr.id
     LIMIT 30 OFFSET $12::int`,
    [student.student_id,board,gradeCode,grade,student.medium,student.school_id,
      access.subscriberAccess,filters.q || '',subjects,filters.type || null,Boolean(filters.saved),offset],
  );
  // Locked items may be discoverable within the learner's scope. No media URL
  // or body is returned until the entitlement check succeeds.
  return { items: rows.map(({ total_count, ...row }) => ({
    ...row, lock_reason: row.is_accessible ? null : learningAccessLockReason(row.access_requirement, access),
  })), total: Number(rows[0]?.total_count || 0), offset, limit: 30 };
}

/** Academic resource completion is the same metric everywhere in the Student portal. */
export async function getAcademicLearningProgress(userId: UUID) {
  const catalogue = await getCanonicalLearningCatalogue(userId);
  const subjects = catalogue.subjects.map(row => ({
    subject_id: row.id as UUID, name: String(row.name), name_hi: row.name_hi as string | null,
    code: String(row.code), color_hex: row.color_hex as string | null,
    total_items: Number(row.accessible_resource_count), completed_items: Number(row.completed_resource_count),
    progress_pct: Number(row.progress_pct), started_items: Number(row.started_resource_count),
  })).filter(row => row.total_items > 0);
  const total = subjects.reduce((n, row) => n + row.total_items, 0);
  const completed = subjects.reduce((n, row) => n + row.completed_items, 0);
  return { subjects, total, completed, started: subjects.reduce((n, row) => n + row.started_items, 0),
    average_progress: total ? Math.round(100 * completed / total) : 0 };
}

export async function getScopedResourceIds(userId: UUID, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const [student, access] = await Promise.all([getStudentContext(userId),getLearningAccessContext(userId)]);
  const gradeCode = canonicalGradeCode(student);
  const { rows } = await query(`SELECT lr.id FROM learning_resources lr WHERE lr.id=ANY($1::uuid[])
    AND lr.review_status='PUBLISHED' AND lr.visibility IN ('PUBLIC','REGISTERED','CLASS_ONLY')
    AND ${PLAYABLE_RESOURCE_SQL} AND ${resourceScopeSql(2,3,4)}
    AND ${await getResourceGovernanceSql()}
    AND (COALESCE(to_jsonb(lr)->>'access_requirement','REGISTERED') IN ('PUBLIC','REGISTERED')
         OR (to_jsonb(lr)->>'access_requirement'='SUBSCRIBER' AND $7::boolean))`,
    [ids,student.board_code || 'COMMON',gradeCode,gradeNumber(gradeCode),student.medium,student.school_id,access.subscriberAccess]);
  return new Set(rows.map(row => String(row.id)));
}
