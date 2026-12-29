import { adminListPage, ListFilters, listText, listEnum, listInteger, listUuid, type AdminListQuery } from '../utils/adminListPage';
import { assertLearningRightsPolicy, assertOfficialEmbedUrl } from './learningDeliveryPolicy';
import type { QueryResultRow } from 'pg';
import type { UUID } from '@vidyasetu/contracts';
import { getDownloadUrl } from '../config/s3';
import { query, transaction } from '../config/db';
import { getResourceReadiness } from './learningQuality.service';
import { resolveLearningAccessPolicy, type LearningAccessRequirement } from './learningAccessPolicy';
import { requirePublishedSyllabusTopic } from './syllabusContentLink.service';

export interface LearningConceptMappingInput {
  conceptId: UUID;
  journeyStage: 'SEE' | 'UNDERSTAND' | 'DO' | 'PRACTISE' | 'APPLY' | 'REVISE';
  isPrimary?: boolean;
  sortOrder?: number;
}

export interface SaveLearningResourceInput {
  title: string;
  titleHi?: string | null;
  summary?: string | null;
  summaryHi?: string | null;
  bodyMarkdown?: string | null;
  bodyMarkdownHi?: string | null;
  resourceType: string;
  category: string;
  visibility: string;
  accessRequirement?: LearningAccessRequirement | string;
  reviewStatus?: string;
  language?: string;
  classMin?: number | null;
  classMax?: number | null;
  subjectId?: UUID | null;
  curriculumTopicId?: UUID | null;
  curriculumAcademicYear?: string | null;
  curriculumMedium?: 'en' | 'hi' | null;
  sourceCode: string;
  sourceUrl?: string | null;
  sourceItemId?: string | null;
  licence: string;
  licenceUrl?: string | null;
  attributionText?: string | null;
  externalUrl?: string | null;
  fileKey?: string | null;
  thumbnailUrl?: string | null;
  durationSecs?: number | null;
  isOfflineReady?: boolean;
  isFeaturedPublic?: boolean;
  boardCodes?: string[];
  publicSlug?: string | null;
  conceptMappings?: LearningConceptMappingInput[];
}

interface SourceRow extends QueryResultRow {
  id: UUID;
  code: string;
  source_kind: string;
  requires_item_license_check: boolean;
}

interface ResourceIdRow extends QueryResultRow { id: UUID; }

type LearningReviewStatus = 'DRAFT' | 'SUBMITTED' | 'ACADEMIC_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'ARCHIVED';

const REVIEW_STATUSES = new Set<LearningReviewStatus>([
  'DRAFT',
  'SUBMITTED',
  'ACADEMIC_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'ARCHIVED',
]);

const REVIEW_TRANSITIONS: Record<LearningReviewStatus, ReadonlySet<LearningReviewStatus>> = {
  DRAFT: new Set(['SUBMITTED', 'ARCHIVED']),
  SUBMITTED: new Set(['DRAFT', 'ACADEMIC_REVIEW', 'ARCHIVED']),
  ACADEMIC_REVIEW: new Set(['SUBMITTED', 'APPROVED', 'ARCHIVED']),
  APPROVED: new Set(['ACADEMIC_REVIEW', 'PUBLISHED', 'ARCHIVED']),
  PUBLISHED: new Set(['ARCHIVED']),
  ARCHIVED: new Set(['DRAFT']),
};

function badRequest(message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function normalizeReviewStatus(value: string): LearningReviewStatus {
  const normalized = value.trim().toUpperCase() as LearningReviewStatus;
  if (!REVIEW_STATUSES.has(normalized)) throw badRequest('Invalid learning review status.');
  return normalized;
}

function assertReviewTransition(fromStatus: string, toStatus: LearningReviewStatus): void {
  const from = normalizeReviewStatus(fromStatus);
  if (from === toStatus) throw badRequest(`Learning resource is already ${toStatus}.`);
  if (!REVIEW_TRANSITIONS[from].has(toStatus)) {
    throw badRequest(`Invalid review transition: ${from} → ${toStatus}. Follow DRAFT → SUBMITTED → ACADEMIC_REVIEW → APPROVED → PUBLISHED.`);
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160) || `learning-${Date.now()}`;
}

function isNroerUrl(value: string): boolean {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/\.$/, '');
    return hostname === 'nroer.gov.in' || hostname.endsWith('.nroer.gov.in');
  } catch {
    return false;
  }
}

function assertSourcePolicy(input: SaveLearningResourceInput, source: SourceRow): void {
  if (source.code === 'NROER') {
    if (!input.sourceUrl?.trim()) throw badRequest('NROER resources require the original source URL.');
    if (!isNroerUrl(input.sourceUrl)) throw badRequest('NROER resources require an original nroer.gov.in source URL.');
    if (!input.attributionText?.trim()) throw badRequest('NROER resources require attribution text.');
    if (!['CC_BY', 'CC_BY_SA', 'PUBLIC_DOMAIN', 'EXTERNAL_LINK_ONLY'].includes(input.licence)) {
      throw badRequest('NROER resources must use a verified open licence or EXTERNAL_LINK_ONLY.');
    }
    if (input.fileKey && input.licence === 'EXTERNAL_LINK_ONLY') {
      throw badRequest('EXTERNAL_LINK_ONLY resources cannot be copied to VidyaSetu storage.');
    }
  }

  if (source.source_kind === 'EXTERNAL_OFFICIAL' && input.fileKey) {
    throw badRequest('Official external-link resources must not be copied into VidyaSetu storage.');
  }

  if (input.resourceType === 'EXTERNAL_LINK' && !input.externalUrl?.trim() && !input.sourceUrl?.trim()) {
    throw badRequest('External-link resources require an external URL.');
  }

  if (input.resourceType === 'ARTICLE' && !input.bodyMarkdown?.trim() && !input.bodyMarkdownHi?.trim()) {
    throw badRequest('Article resources require article body content.');
  }

  if (input.classMin && input.classMax && input.classMin > input.classMax) {
    throw badRequest('classMin cannot be greater than classMax.');
  }
}

export async function getLearningStudioOptions() {
  const [boards, sources] = await Promise.all([
    query(
      `SELECT code, name, short_name, board_type, state
       FROM education_boards
       WHERE is_active=TRUE
       ORDER BY sort_order, name`,
    ),
    query(
      `SELECT code, name, source_kind, homepage_url, default_license,
              attribution_required, allow_rehosting_default, allow_adaptation_default,
              requires_item_license_check, notes
       FROM learning_content_sources
       WHERE is_active=TRUE
       ORDER BY CASE code WHEN 'VIDYASETU_ORIGINAL' THEN 1 WHEN 'NROER' THEN 2 ELSE 9 END, name`,
    ),
  ]);

  return {
    boards: boards.rows,
    sources: sources.rows,
    accessRequirements: [
      { value: 'PUBLIC', label: 'Public Free', description: 'Available without sign-in; requires PUBLIC visibility.' },
      { value: 'REGISTERED', label: 'Registered Free', description: 'Free for signed-in learners within the selected visibility scope.' },
      { value: 'SUBSCRIBER', label: 'Subscriber', description: 'Requires an individual Learning subscription or school Learning licence.' },
    ],
  };
}

export async function listLearningConcepts(classNumber?: number | null, subjectCode?: string | null) {
  const values: unknown[] = [];
  const conditions = ['lc.is_active=TRUE'];
  if (classNumber) {
    values.push(classNumber);
    conditions.push(`egl.class_number=$${values.length}`);
  }
  if (subjectCode?.trim()) {
    values.push(subjectCode.trim().toUpperCase());
    conditions.push(`lc.subject_code=$${values.length}`);
  }
  const { rows } = await query(
    `SELECT lc.id,lc.code,lc.name,lc.name_hi,lc.node_type,lc.academic_year,lc.subject_code,
            lc.chapter_code,lc.chapter_title,lc.registry_status,lc.sequence,
            lc.learning_outcome,lc.learning_outcome_hi,
            egl.code AS grade_code,egl.name AS grade_name,egl.class_number,
            COALESCE(sub.name,lc.subject_code) AS subject_name
     FROM learning_concepts lc
     JOIN education_grade_levels egl ON egl.id=lc.grade_id
     LEFT JOIN subjects sub ON sub.id=lc.subject_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY egl.sort_order,lc.subject_code,lc.sequence,lc.code
     LIMIT 1500`,
    values,
  );
  return rows;
}

export async function listLearningConceptsPage(input: AdminListQuery) {
  const f=new ListFilters();
  const grade=listInteger(input,'class',0,1,12); if(grade) f.add(grade,p=>`class_number=${p}::int`);
  const subject=listText(input,'subject',64); if(subject) f.add(subject.toUpperCase(),p=>`subject_code=${p}`);
  f.search(listText(input,'search'),"concat_ws(' ',code,name,name_hi,chapter_title,subject_name)");
  return adminListPage(`SELECT egl.sort_order AS _sort,lc.id,lc.code,lc.name,lc.name_hi,lc.node_type,lc.academic_year,lc.subject_code,
    lc.chapter_code,lc.chapter_title,lc.registry_status,lc.sequence,lc.learning_outcome,lc.learning_outcome_hi,
    egl.code AS grade_code,egl.name AS grade_name,egl.class_number,COALESCE(sub.name,lc.subject_code) AS subject_name
    FROM learning_concepts lc JOIN education_grade_levels egl ON egl.id=lc.grade_id
    LEFT JOIN subjects sub ON sub.id=lc.subject_id WHERE lc.is_active=TRUE`,
    '_sort, subject_code, sequence, code, id',f,input);
}

export async function listLearningResources() {
  const { rows } = await query(
    `SELECT lr.id, lr.public_slug, lr.title, lr.title_hi, lr.summary,lr.summary_hi,
            to_jsonb(lr)->>'difficulty' AS difficulty,to_jsonb(lr)->>'transcript' AS transcript,to_jsonb(lr)->>'alt_text' AS alt_text,
            lr.resource_type, lr.category, lr.visibility, lr.access_requirement, lr.review_status,
            lr.language, lr.class_min, lr.class_max, lr.subject_id, sub.name AS subject_name,
            lr.subject_label,lr.chapter_label,lr.topic_label,lr.licence,
            lr.source_url, lr.external_url, lr.attribution_text,
            lr.is_featured_public, lr.published_at, lr.created_at,
            (SELECT COUNT(*)=6 FROM learning_quality_gate_reviews q WHERE q.entity_type='RESOURCE'::learning_quality_entity_type AND q.entity_id=lr.id
              AND q.gate_code IN ('ACADEMIC_ACCURACY','AGE_APPROPRIATENESS','ACCESSIBILITY','SAFETY','COPYRIGHT_LICENSING','TECHNICAL_READINESS')
              AND q.status IN ('PASS','NOT_APPLICABLE')) AS quality_review_complete,
            lcs.code AS source_code, lcs.name AS source_name,
            COALESCE(
              ARRAY_AGG(DISTINCT eb.code) FILTER (WHERE eb.code IS NOT NULL),
              ARRAY[]::varchar[]
            ) AS board_codes,
            COALESCE(
              ARRAY_AGG(DISTINCT egl.code) FILTER (WHERE egl.code IS NOT NULL),
              ARRAY[]::varchar[]
            ) AS grade_codes,
            COUNT(DISTINCT lrc.concept_id)::int AS concept_count
     FROM learning_resources lr
     JOIN learning_content_sources lcs ON lcs.id=lr.source_id
     LEFT JOIN learning_resource_boards lrb ON lrb.resource_id=lr.id
     LEFT JOIN education_boards eb ON eb.id=lrb.board_id
     LEFT JOIN learning_resource_grades lrg ON lrg.resource_id=lr.id
     LEFT JOIN education_grade_levels egl ON egl.id=lrg.grade_id
     LEFT JOIN subjects sub ON sub.id=lr.subject_id
     LEFT JOIN learning_resource_concepts lrc ON lrc.resource_id=lr.id
     GROUP BY lr.id, lcs.id, sub.name
     ORDER BY lr.updated_at DESC
     LIMIT 250`,
  );
  return rows;
}

export async function listLearningResourcesPage(input: AdminListQuery) {

  const f = new ListFilters();
  f.search(listText(input,'search'),"concat_ws(' ',title,title_hi,source_name,resource_type,review_status,difficulty,subject_label,chapter_label,topic_label)");
  const id=listUuid(input,'id'); if(id) f.add(id,p=>`id=${p}::uuid`);
  const workflow=listEnum(input,'workflow',['ACTIVE','ALL','DRAFT','IN_REVIEW','PUBLISHED','ARCHIVED']);
  if(workflow==='ACTIVE') f.clauses.push("review_status<>'ARCHIVED'");
  else if(workflow==='IN_REVIEW') f.clauses.push("review_status IN ('SUBMITTED','ACADEMIC_REVIEW','APPROVED')");
  else if(workflow && workflow!=='ALL') f.add(workflow,p=>`review_status::text=${p}`);
  const publication=listEnum(input,'publication',['ALL','PUBLISHED','NOT_PUBLISHED']);
  if(publication==='PUBLISHED') f.clauses.push("review_status='PUBLISHED'");
  if(publication==='NOT_PUBLISHED') f.clauses.push("review_status<>'PUBLISHED'");
  const review=listEnum(input,'review',['ALL','REVIEWED','NOT_REVIEWED']);
  const reviewed="(quality_review_complete OR review_status IN ('ACADEMIC_REVIEW','APPROVED','PUBLISHED'))";
  if(review==='REVIEWED') f.clauses.push(reviewed);
  if(review==='NOT_REVIEWED') f.clauses.push(`NOT ${reviewed}`);
  const board=listText(input,'board',32); if(board) f.add(board,p=>`${p}::varchar=ANY(board_codes)`);
  const grade=listInteger(input,'class',0,1,12);
  if(grade) f.add(grade,p=>`(${p}::int BETWEEN class_min AND class_max OR ('CLASS_'||${p}::text)=ANY(grade_codes))`);
  const earlyGrade=listEnum(input,'grade',['PRE_NURSERY','NURSERY','LKG','UKG']); if(earlyGrade) f.add(earlyGrade,p=>`${p}::varchar=ANY(grade_codes)`);
  const format=listText(input,'format',40); if(format) f.add(format,p=>`resource_type::text=${p}`);
  const language=listText(input,'language',16); if(language) f.add(language,p=>`lower(language)=lower(${p})`);
  const audience=listEnum(input,'audience',['PUBLIC','REGISTERED','SUBSCRIBER']); if(audience) f.add(audience,p=>`access_requirement::text=${p}`);
  const subject=listText(input,'subject',250);
  if(subject.startsWith('label:')) f.add(subject.slice(6),p=>`subject_id IS NULL AND lower(btrim(subject_label))=${p}`);
  else if(subject) { listUuid(input,'subject'); f.add(subject,p=>`subject_id=${p}::uuid`); }
  return adminListPage(`SELECT lr.updated_at AS _sort, lr.id, lr.public_slug, lr.title, lr.title_hi, lr.summary,lr.summary_hi,
            to_jsonb(lr)->>'difficulty' AS difficulty,to_jsonb(lr)->>'transcript' AS transcript,to_jsonb(lr)->>'alt_text' AS alt_text,
            lr.resource_type, lr.category, lr.visibility, lr.access_requirement, lr.review_status,
            lr.language, lr.class_min, lr.class_max, lr.subject_id, sub.name AS subject_name,
            lr.subject_label,lr.chapter_label,lr.topic_label,lr.licence,
            lr.source_url, lr.external_url, lr.attribution_text,
            lr.is_featured_public, lr.published_at, lr.created_at,
            (SELECT COUNT(*)=6 FROM learning_quality_gate_reviews q WHERE q.entity_type='RESOURCE'::learning_quality_entity_type AND q.entity_id=lr.id
              AND q.gate_code IN ('ACADEMIC_ACCURACY','AGE_APPROPRIATENESS','ACCESSIBILITY','SAFETY','COPYRIGHT_LICENSING','TECHNICAL_READINESS')
              AND q.status IN ('PASS','NOT_APPLICABLE')) AS quality_review_complete,
            lcs.code AS source_code, lcs.name AS source_name,
            COALESCE(
              ARRAY_AGG(DISTINCT eb.code) FILTER (WHERE eb.code IS NOT NULL),
              ARRAY[]::varchar[]
            ) AS board_codes,
            COALESCE(
              ARRAY_AGG(DISTINCT egl.code) FILTER (WHERE egl.code IS NOT NULL),
              ARRAY[]::varchar[]
            ) AS grade_codes,
            COUNT(DISTINCT lrc.concept_id)::int AS concept_count
     FROM learning_resources lr
     JOIN learning_content_sources lcs ON lcs.id=lr.source_id
     LEFT JOIN learning_resource_boards lrb ON lrb.resource_id=lr.id
     LEFT JOIN education_boards eb ON eb.id=lrb.board_id
     LEFT JOIN learning_resource_grades lrg ON lrg.resource_id=lr.id
     LEFT JOIN education_grade_levels egl ON egl.id=lrg.grade_id
     LEFT JOIN subjects sub ON sub.id=lr.subject_id
     LEFT JOIN learning_resource_concepts lrc ON lrc.resource_id=lr.id
     GROUP BY lr.id, lcs.id, sub.name`, "_sort DESC, id ASC", f, input);
}

export async function createLearningResource(input: SaveLearningResourceInput, createdBy: UUID) {
  const access = resolveLearningAccessPolicy(input.visibility, input.accessRequirement);
  const sourceCode = input.sourceCode.toUpperCase();
  const { rows: [source] } = await query<SourceRow>(
    `SELECT id, code, source_kind, requires_item_license_check
     FROM learning_content_sources
     WHERE code=$1 AND is_active=TRUE`,
    [sourceCode],
  );
  if (!source) throw badRequest('Unknown or inactive learning content source.');
  assertSourcePolicy(input, source);

  const boardCodes = (input.boardCodes?.length ? input.boardCodes : ['COMMON'])
    .map((code) => code.toUpperCase());
  const requestedStatus = normalizeReviewStatus(input.reviewStatus || 'DRAFT');
  if (requestedStatus !== 'DRAFT') {
    throw badRequest('New learning resources must start in DRAFT and pass the review workflow before publication.');
  }
  const slug = input.publicSlug?.trim() || slugify(input.title);
  const conceptMappings = input.conceptMappings || [];

  return transaction(async (client) => {
    const { rows: boards } = await client.query<{ id: UUID; code: string }>(
      `SELECT id, code FROM education_boards WHERE code=ANY($1::varchar[]) AND is_active=TRUE`,
      [boardCodes],
    );
    if (boards.length !== new Set(boardCodes).size) throw badRequest('One or more selected board codes are invalid.');

    if (input.curriculumTopicId) {
      const gradeCodes=input.classMin&&input.classMax===input.classMin?[`CLASS_${input.classMin}`]:[];
      await requirePublishedSyllabusTopic(client,input.curriculumTopicId,{
        boardCodes,gradeCodes,subjectId:input.subjectId,academicYear:input.curriculumAcademicYear,
        medium:input.curriculumMedium,conceptId:conceptMappings[0]?.conceptId,
      });
    }

    if (conceptMappings.length) {
      const uniqueConceptIds = [...new Set(conceptMappings.map((mapping) => mapping.conceptId))];
      const { rows: concepts } = await client.query<{ id: UUID }>(
        `SELECT id FROM learning_concepts WHERE id=ANY($1::uuid[]) AND is_active=TRUE`,
        [uniqueConceptIds],
      );
      if (concepts.length !== uniqueConceptIds.length) throw badRequest('One or more selected canonical concepts are invalid.');
    }
    const primaryConceptId = conceptMappings.find((mapping) => mapping.isPrimary !== false)?.conceptId || conceptMappings[0]?.conceptId;
    const { rows: [mappedConcept] } = primaryConceptId
      ? await client.query<{ subject_id: UUID | null }>(
          `SELECT COALESCE(lc.subject_id,(
             SELECT s.id FROM subjects s
             WHERE UPPER(s.code)=UPPER(lc.subject_code) OR UPPER(s.name)=UPPER(lc.subject_code)
             ORDER BY CASE WHEN UPPER(s.code)=UPPER(lc.subject_code) THEN 0 ELSE 1 END
             LIMIT 1
           )) AS subject_id
           FROM learning_concepts lc WHERE lc.id=$1::uuid`,
          [primaryConceptId],
        )
      : { rows: [] as Array<{ subject_id: UUID | null }> };

    const { rows: [resource] } = await client.query<ResourceIdRow>(
      `INSERT INTO learning_resources
         (public_slug, title, title_hi, summary, summary_hi, body_markdown, body_markdown_hi,
          resource_type, category, visibility, review_status, language, class_min, class_max,
          subject_id,curriculum_topic_id,source_id, source_url, source_item_id, licence, licence_url, attribution_text,
          external_url, file_key, thumbnail_url, duration_secs, is_offline_ready,
          is_featured_public, access_requirement, created_by, reviewed_by, reviewed_at, published_at)
       VALUES
         ($1,$2,$3,$4,$5,$6,$7,$8::learning_resource_type,$9::learning_category,
          $10::learning_visibility,$11::learning_review_status,$12,$13,$14,$15::uuid,$16::uuid,$17::uuid,$18,$19,
          $20::learning_license_code,$21,$22,$23,$24,$25,$26,$27,$28,$29::learning_access_requirement,$30::uuid,
          NULL::uuid,NULL::timestamptz,NULL::timestamptz)
       RETURNING id`,
      [
        slug, input.title.trim(), input.titleHi?.trim() || null, input.summary?.trim() || null,
        input.summaryHi?.trim() || null, input.bodyMarkdown?.trim() || null,
        input.bodyMarkdownHi?.trim() || null, input.resourceType, input.category,
        access.visibility, requestedStatus, input.language || 'en', input.classMin || null,
        input.classMax || null,input.subjectId||mappedConcept?.subject_id||null,input.curriculumTopicId||null, source.id, input.sourceUrl?.trim() || null,
        input.sourceItemId?.trim() || null, input.licence, input.licenceUrl?.trim() || null,
        input.attributionText?.trim() || null, input.externalUrl?.trim() || null,
        input.fileKey?.trim() || null, input.thumbnailUrl?.trim() || null,
        input.durationSecs || null, Boolean(input.isOfflineReady), Boolean(input.isFeaturedPublic),
        access.accessRequirement, createdBy,
      ],
    );

    for (const board of boards) {
      await client.query(
        `INSERT INTO learning_resource_boards (resource_id, board_id)
         VALUES ($1::uuid,$2::uuid) ON CONFLICT DO NOTHING`,
        [resource.id, board.id],
      );
    }

    for (const mapping of conceptMappings) {
      await client.query(
        `INSERT INTO learning_resource_concepts(resource_id,concept_id,is_primary,sort_order,journey_stage)
         VALUES($1::uuid,$2::uuid,$3,$4,$5::learning_journey_stage)
         ON CONFLICT(resource_id,concept_id) DO UPDATE SET
           is_primary=EXCLUDED.is_primary,sort_order=EXCLUDED.sort_order,journey_stage=EXCLUDED.journey_stage`,
        [resource.id, mapping.conceptId, mapping.isPrimary !== false, mapping.sortOrder || 0, mapping.journeyStage],
      );
    }

    await client.query(
      `INSERT INTO learning_resource_reviews (resource_id, reviewer_id, from_status, to_status, review_note)
       VALUES ($1::uuid,$2::uuid,NULL,$3::learning_review_status,$4)`,
      [resource.id, createdBy, requestedStatus, `Resource created in Learning Studio · access=${access.accessRequirement}`],
    );

    return resource;
  });
}

async function assertResourceDeliveryPolicy(resourceId: UUID, accessRequirement?: string) {
  const { rows: [row] } = await query(`SELECT lr.*,lcs.code AS source_code FROM learning_resources lr JOIN learning_content_sources lcs ON lcs.id=lr.source_id WHERE lr.id=$1::uuid`,[resourceId]);
  if (!row) throw Object.assign(new Error('Learning resource not found'),{ statusCode: 404 });
  try {
    if (row.source_code !== 'VIDYASETU_ORIGINAL' || row.asset_id) {
      if (row.rights_status !== 'VERIFIED') throw new Error('Verify item-level delivery rights before publishing or changing access');
      assertLearningRightsPolicy({ deliveryMode: row.delivery_mode || 'EXTERNAL_LINK', licence: row.licence, sourceCode: row.source_code, embedUrl: row.external_url, attribution: row.attribution_text, evidenceUrl: row.rights_evidence_url, accessRequirement: accessRequirement || row.access_requirement });
      if (row.delivery_mode === 'OFFICIAL_EMBED') assertOfficialEmbedUrl(row.external_url || '');
    }
    const hasNativeLesson = ['ARTICLE','QUIZ'].includes(row.resource_type)
      && Boolean(String(row.body_markdown || '').trim() || String(row.body_markdown_hi || '').trim());
    const hasHostedFile = ['VIDEO','AUDIO','IMAGE','PDF','WORKSHEET','QUESTION_PAPER'].includes(String(row.resource_type)) && Boolean(row.file_key);
    const hasApprovedEmbed = row.delivery_mode === 'OFFICIAL_EMBED' && Boolean(row.external_url);
    if (row.resource_type === 'EXTERNAL_LINK' || (!hasNativeLesson && !hasHostedFile && !hasApprovedEmbed)) {
      throw new Error('This item only opens on its original source and cannot be published in VidyaSetu Learning. Use an approved in-page player or a permitted hosted media file.');
    }
  } catch (error) { throw badRequest((error as Error).message); }
}

export async function updateLearningResourceAccessPolicy(
  resourceId: UUID,
  visibility: string,
  accessRequirement: string,
) {
  const access = resolveLearningAccessPolicy(visibility, accessRequirement);
  if (access.visibility === 'SCHOOL_ONLY') throw badRequest('School-specific delivery is not integrated');
  await assertResourceDeliveryPolicy(resourceId,access.accessRequirement);
  const { rows: [updated] } = await query(
    `UPDATE learning_resources
     SET visibility=$2::learning_visibility,
         access_requirement=$3::learning_access_requirement,
         is_featured_public=CASE WHEN $2::learning_visibility='PUBLIC' THEN is_featured_public ELSE FALSE END,
         updated_at=NOW()
     WHERE id=$1::uuid
     RETURNING id,public_slug,title,visibility,access_requirement,review_status,is_featured_public,updated_at`,
    [resourceId, access.visibility, access.accessRequirement],
  );
  if (!updated) throw Object.assign(new Error('Learning resource not found'), { statusCode: 404 });
  return updated;
}

export async function updateLearningResourceStatus(
  resourceId: UUID,
  nextStatus: string,
  reviewerId: UUID,
  note?: string | null,
) {
  const normalizedNextStatus = normalizeReviewStatus(nextStatus);
  if (['APPROVED','PUBLISHED'].includes(normalizedNextStatus)) await assertResourceDeliveryPolicy(resourceId);

  const readiness = ['APPROVED', 'PUBLISHED'].includes(normalizedNextStatus)
    ? await getResourceReadiness(resourceId)
    : null;
  if (normalizedNextStatus === 'APPROVED' && readiness && !readiness.readyForApproval) {
    throw badRequest(`Resource is not ready for approval: ${readiness.blockers.slice(0, 6).join(' ')}`);
  }
  if (normalizedNextStatus === 'PUBLISHED' && readiness && !readiness.readyForPublication) {
    throw badRequest(`Resource is not publish-ready: ${readiness.blockers.slice(0, 6).join(' ')}`);
  }

  return transaction(async (client) => {
    const { rows: [existing] } = await client.query<{ review_status: string; visibility: string; public_slug: string | null }>(
      `SELECT review_status, visibility, public_slug FROM learning_resources WHERE id=$1::uuid FOR UPDATE`,
      [resourceId],
    );
    if (!existing) throw Object.assign(new Error('Learning resource not found'), { statusCode: 404 });

    assertReviewTransition(existing.review_status, normalizedNextStatus);
    if (normalizedNextStatus === 'PUBLISHED' && !existing.public_slug) {
      throw badRequest('Published resources require a public slug.');
    }

    const { rows: [updated] } = await client.query(
      `UPDATE learning_resources
       SET review_status=$2::learning_review_status,
           reviewed_by=CASE WHEN $2::learning_review_status IN ('APPROVED','PUBLISHED') THEN $3::uuid ELSE reviewed_by END,
           reviewed_at=CASE WHEN $2::learning_review_status IN ('APPROVED','PUBLISHED') THEN NOW() ELSE reviewed_at END,
           published_at=CASE WHEN $2::learning_review_status='PUBLISHED' THEN COALESCE(published_at,NOW()) ELSE published_at END
       WHERE id=$1::uuid
       RETURNING id, public_slug, title, review_status, visibility, access_requirement, published_at`,
      [resourceId, normalizedNextStatus, reviewerId],
    );

    await client.query(
      `INSERT INTO learning_resource_reviews (resource_id, reviewer_id, from_status, to_status, review_note)
       VALUES ($1::uuid,$2::uuid,$3::learning_review_status,$4::learning_review_status,$5)`,
      [resourceId, reviewerId, existing.review_status, normalizedNextStatus, note?.trim() || null],
    );

    return updated;
  });
}

/** Soft-delete resources by moving them to ARCHIVED, retaining their audit history and restore path. */
export async function archiveLearningResources(resourceIds: UUID[], reviewerId: UUID) {
  const ids = [...new Set(resourceIds)];
  if (!ids.length || ids.length > 250) throw badRequest('Select between 1 and 250 resources to delete.');
  return transaction(async (client) => {
    const { rows } = await client.query<{ id: UUID; title: string; review_status: string }>(
      `SELECT id,title,review_status FROM learning_resources WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [ids],
    );
    if (rows.length !== ids.length) throw Object.assign(new Error('One or more selected resources no longer exist. Refresh the Library and try again.'), { statusCode: 404 });
    for (const resource of rows) assertReviewTransition(resource.review_status, 'ARCHIVED');
    for (const resource of rows) {
      await client.query(
        `UPDATE learning_resources SET review_status='ARCHIVED'::learning_review_status WHERE id=$1::uuid`,
        [resource.id],
      );
      await client.query(
        `INSERT INTO learning_resource_reviews(resource_id,reviewer_id,from_status,to_status,review_note)
         VALUES($1::uuid,$2::uuid,$3::learning_review_status,'ARCHIVED'::learning_review_status,$4)`,
        [resource.id,reviewerId,resource.review_status,'Removed from active Content Library by administrator; retained as archived for recovery.'],
      );
    }
    return { archivedCount: rows.length, resourceIds: ids };
  });
}

/**
 * One Library action for reviewers who own the complete approval permission.
 * The established statuses are still written in order for audit/history, but
 * admins do not have to submit the same item through four separate screens.
 */
export async function reviewAndPublishLearningResource(resourceId: UUID, reviewerId: UUID) {
  await assertResourceDeliveryPolicy(resourceId);
  const readiness = await getResourceReadiness(resourceId);
  if (!readiness.readyForPublication) {
    throw badRequest(`Resource is not ready to publish: ${readiness.blockers.slice(0,6).join(' ')}`);
  }
  return transaction(async (client) => {
    const { rows: [existing] } = await client.query<{ review_status:string; public_slug:string|null }>(
      `SELECT review_status,public_slug FROM learning_resources WHERE id=$1::uuid FOR UPDATE`,[resourceId],
    );
    if (!existing) throw Object.assign(new Error('Learning resource not found'),{statusCode:404});
    if (!existing.public_slug) throw badRequest('Published resources require a public slug.');
    const nextByStatus:Record<string,LearningReviewStatus[]>={
      DRAFT:['SUBMITTED','ACADEMIC_REVIEW','APPROVED','PUBLISHED'],
      SUBMITTED:['ACADEMIC_REVIEW','APPROVED','PUBLISHED'],
      ACADEMIC_REVIEW:['APPROVED','PUBLISHED'],
      APPROVED:['PUBLISHED'],
    };
    const transitions=nextByStatus[existing.review_status];
    if (!transitions) throw badRequest(`A ${existing.review_status} resource cannot be published from this action.`);
    let previous=existing.review_status;
    for (const next of transitions) {
      await client.query(
        `INSERT INTO learning_resource_reviews(resource_id,reviewer_id,from_status,to_status,review_note,created_at)
         VALUES($1::uuid,$2::uuid,$3::learning_review_status,$4::learning_review_status,$5,clock_timestamp())`,
        [resourceId,reviewerId,previous,next,'Reviewed and published from Content Library; intermediate governance transitions retained for audit.'],
      );
      await client.query(
        `UPDATE learning_resources
         SET review_status=$2::learning_review_status,
             reviewed_by=CASE WHEN $2='APPROVED' THEN $3::uuid ELSE reviewed_by END,
             reviewed_at=CASE WHEN $2='APPROVED' THEN NOW() ELSE reviewed_at END,
             published_at=CASE WHEN $2='PUBLISHED' THEN COALESCE(published_at,NOW()) ELSE published_at END
         WHERE id=$1::uuid`,
        [resourceId,next,reviewerId],
      );
      previous=next;
    }
    const { rows:[updated] }=await client.query(
      `SELECT id,public_slug,title,review_status,visibility,access_requirement,published_at
       FROM learning_resources WHERE id=$1::uuid`,
      [resourceId],
    );
    return updated;
  });
}

/** Super-admin only preview uses the same media delivery as learner pages, before publication. */
export async function getLearningResourcePreview(resourceId: UUID) {
  const { rows: [row] } = await query(`SELECT lr.*,(SELECT array_agg(g.code) FROM learning_resource_grades rg JOIN education_grade_levels g ON g.id=rg.grade_id WHERE rg.resource_id=lr.id) AS grade_codes,(SELECT array_agg(b.code) FROM learning_resource_boards rb JOIN education_boards b ON b.id=rb.board_id WHERE rb.resource_id=lr.id) AS board_codes,(SELECT array_agg(rc.concept_id) FROM learning_resource_concepts rc WHERE rc.resource_id=lr.id) AS concept_ids,lcs.code AS source_code FROM learning_resources lr JOIN learning_content_sources lcs ON lcs.id=lr.source_id WHERE lr.id=$1::uuid`,[resourceId]);
  if (!row) throw Object.assign(new Error('Learning resource not found'),{ statusCode: 404 });
  let embedUrl: string | null = null;
  if (row.delivery_mode === 'OFFICIAL_EMBED' && row.rights_status === 'VERIFIED') {
    try { embedUrl = assertOfficialEmbedUrl(row.external_url || ''); } catch { /* Failed policy is shown by review gate, never executed. */ }
  }
  const contentUrl = row.file_key ? await getDownloadUrl(row.file_key,300) : null;
  const { file_key: _key,...safe } = row;
  return { ...safe,content_url: contentUrl,embed_url: embedUrl };
}


export async function learningResourceListSummary() {
  const [counts, boards, subjects] = await Promise.all([
    query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE review_status<>'ARCHIVED')::int AS active,
      count(*) FILTER (WHERE review_status='DRAFT')::int AS drafts,
      count(*) FILTER (WHERE review_status IN ('SUBMITTED','ACADEMIC_REVIEW','APPROVED'))::int AS in_review,
      count(*) FILTER (WHERE review_status='PUBLISHED')::int AS published,
      count(*) FILTER (WHERE review_status='ARCHIVED')::int AS archived FROM learning_resources`),
    query(`SELECT DISTINCT eb.code FROM learning_resource_boards lrb JOIN education_boards eb ON eb.id=lrb.board_id ORDER BY eb.code`),
    query(`SELECT DISTINCT COALESCE(lr.subject_id::text,'label:'||lower(btrim(lr.subject_label))) AS id,
      COALESCE(sub.name,lr.subject_label) AS name FROM learning_resources lr LEFT JOIN subjects sub ON sub.id=lr.subject_id
      WHERE COALESCE(sub.name,lr.subject_label,'')<>'' ORDER BY name,id`),
  ]);
  return { ...counts.rows[0], boards: boards.rows.map(row=>String(row.code)), subjects: subjects.rows.map(row=>({id:String(row.id),name:String(row.name)})) };
}
