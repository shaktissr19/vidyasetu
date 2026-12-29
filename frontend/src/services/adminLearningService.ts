import type { AdminListParams, AdminListEnvelope } from './adminListPaging';
import api from './api';
import type { ApiEnvelope } from '@/types/api';
import type { LearningCategory } from './publicService';

export type LearningReviewStatus = 'DRAFT' | 'SUBMITTED' | 'ACADEMIC_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'ARCHIVED';
export type LearningJourneyStage = 'SEE' | 'UNDERSTAND' | 'DO' | 'PRACTISE' | 'APPLY' | 'REVISE';
export type LearningCognitiveSkill = 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'ANALYSE' | 'EVALUATE' | 'CREATE';
export type LearningAccessRequirement = 'PUBLIC' | 'REGISTERED' | 'SUBSCRIBER';
export type LearningVisibility = 'PUBLIC' | 'REGISTERED' | 'CLASS_ONLY' | 'SCHOOL_ONLY';
export type QualityEntityType = 'RESOURCE' | 'QUESTION' | 'ASSESSMENT' | 'CONCEPT';
export type QualityGateStatus = 'PENDING' | 'PASS' | 'FAIL' | 'NOT_APPLICABLE';

export interface LearningStudioBoard {
  code: string;
  name: string;
  short_name?: string | null;
  board_type: string;
  state?: string | null;
}

export interface LearningStudioSource {
  code: string;
  name: string;
  source_kind: string;
  homepage_url?: string | null;
  default_license: string;
  attribution_required: boolean;
  allow_rehosting_default: boolean;
  allow_adaptation_default: boolean;
  requires_item_license_check: boolean;
  notes?: string | null;
}

export interface LearningAccessOption {
  value: LearningAccessRequirement;
  label: string;
  description?: string;
}

export interface LearningStudioOptions {
  boards: LearningStudioBoard[];
  sources: LearningStudioSource[];
  accessRequirements?: LearningAccessOption[];
}

export interface LearningStudioConcept {
  subject_id?: string | null;
  id: string;
  code: string;
  name: string;
  name_hi?: string | null;
  description?: string | null;
  description_hi?: string | null;
  learning_outcome?: string | null;
  learning_outcome_hi?: string | null;
  node_type: string;
  academic_year: string;
  subject_code: string;
  subject_name?: string | null;
  chapter_code?: string | null;
  chapter_title?: string | null;
  registry_status: string;
  sequence: number;
  grade_code: string;
  grade_name: string;
  class_number?: number | null;
}

export interface UpdateLearningStudioConcept {
  nameHi?: string | null;
  description?: string | null;
  descriptionHi?: string | null;
  learningOutcome?: string | null;
  learningOutcomeHi?: string | null;
}

export interface LearningStudioResource {
  id: string; public_slug?: string | null; title: string; title_hi?: string | null; summary?: string | null; summary_hi?: string | null;
  resource_type: string; category: LearningCategory; visibility: LearningVisibility; access_requirement: LearningAccessRequirement;
  review_status: LearningReviewStatus; language: string;
  class_min?: number | null; class_max?: number | null; subject_id?: string | null; subject_name?: string | null; subject_label?: string | null; chapter_label?: string | null; topic_label?: string | null; licence: string; source_url?: string | null;
  external_url?: string | null; attribution_text?: string | null; is_featured_public: boolean;
  quality_review_complete?: boolean;
  published_at?: string | null; created_at: string; source_code: string; source_name: string; board_codes: string[]; grade_codes?: string[];
  concept_count?: number; difficulty?: 'EASY' | 'MODERATE' | 'ADVANCED' | null;
}

export interface SaveLearningStudioResource {
  title: string; titleHi?: string | null; summary?: string | null; summaryHi?: string | null;
  bodyMarkdown?: string | null; bodyMarkdownHi?: string | null;
  resourceType: 'ARTICLE' | 'VIDEO' | 'AUDIO' | 'IMAGE' | 'PDF' | 'WORKSHEET' | 'QUIZ' | 'QUESTION_PAPER' | 'INTERACTIVE' | 'EXTERNAL_LINK';
  category: LearningCategory; visibility: LearningVisibility; accessRequirement?: LearningAccessRequirement;
  reviewStatus?: LearningReviewStatus;
  language?: string; classMin?: number | null; classMax?: number | null; sourceCode: string;
  sourceUrl?: string | null; sourceItemId?: string | null;
  licence: 'VIDYASETU_ORIGINAL' | 'CC_BY' | 'CC_BY_SA' | 'CC_BY_NC' | 'CC_BY_NC_SA' | 'CC_BY_ND' | 'CC_BY_NC_ND' | 'PUBLIC_DOMAIN' | 'EXTERNAL_LINK_ONLY' | 'OTHER';
  licenceUrl?: string | null; attributionText?: string | null; externalUrl?: string | null; fileKey?: string | null;
  thumbnailUrl?: string | null; durationSecs?: number | null; isOfflineReady?: boolean; isFeaturedPublic?: boolean;
  boardCodes?: string[]; publicSlug?: string | null;
  conceptMappings?: Array<{ conceptId: string; journeyStage: LearningJourneyStage; isPrimary?: boolean; sortOrder?: number }>;
}

export interface LearningStudioQuestion {
  id: string; public_code: string; prompt: string; prompt_hi?: string | null; question_type: string; difficulty: string; marks: number;
  negative_marks: number; explanation?: string | null; explanation_hi?: string | null;
  class_min?: number | null; class_max?: number | null; visibility: string; review_status: LearningReviewStatus;
  subject_name?: string | null; source_code: string; board_codes: string[]; option_count: number; missing_hindi_option_count: number;
  concept_ids: string[]; cognitive_skill?: LearningCognitiveSkill | null; skill_code?: string | null; learning_outcome_code?: string | null;
  misconception_code?: string | null; misconception_text?: string | null; misconception_text_hi?: string | null;
}

export interface SaveLearningStudioQuestion {
  publicCode?: string; prompt: string; promptHi?: string | null;
  questionType: 'MCQ_SINGLE' | 'MCQ_MULTIPLE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'NUMERIC';
  difficulty: 'FOUNDATION' | 'EASY' | 'MEDIUM' | 'HARD' | 'CHALLENGE';
  explanation?: string | null; explanationHi?: string | null; correctAnswer: unknown; marks?: number; negativeMarks?: number;
  classMin?: number | null; classMax?: number | null; subjectId?: string | null; sourceCode?: string;
  sourceUrl?: string | null; licence?: string; attributionText?: string | null;
  visibility?: LearningVisibility; reviewStatus?: LearningReviewStatus;
  boardCodes?: string[]; options?: Array<{ key: string; text: string; textHi?: string | null }>;
  conceptIds?: string[]; cognitiveSkill?: LearningCognitiveSkill; skillCode?: string | null; learningOutcomeCode?: string | null;
  misconceptionCode?: string | null; misconceptionText?: string | null; misconceptionTextHi?: string | null;
}

export interface LearningStudioAssessment {
  id: string; public_slug?: string | null; title: string; title_hi?: string | null; summary?: string | null; assessment_type: string;
  visibility: LearningVisibility; access_requirement: LearningAccessRequirement; review_status: LearningReviewStatus;
  class_min?: number | null; class_max?: number | null;
  time_limit_mins?: number | null; passing_pct: number; max_attempts?: number | null; is_featured_public: boolean;
  subject_name?: string | null; question_count: number; published_question_count: number; total_marks: number; board_codes: string[]; concept_ids: string[];
}

export interface SaveLearningStudioAssessment {
  publicSlug?: string | null; title: string; titleHi?: string | null; summary?: string | null;
  assessmentType: 'PRACTICE' | 'CHAPTER_TEST' | 'UNIT_TEST' | 'MOCK' | 'DAILY';
  visibility: LearningVisibility; accessRequirement?: LearningAccessRequirement; reviewStatus?: LearningReviewStatus;
  classMin?: number | null; classMax?: number | null; subjectId?: string | null; timeLimitMins?: number | null;
  passingPct?: number; maxAttempts?: number | null; shuffleQuestions?: boolean; isFeaturedPublic?: boolean;
  boardCodes?: string[]; questionIds: string[]; conceptIds?: string[];
}

export interface LearningQualityCheck {
  code: string;
  label: string;
  passed: boolean;
  reason: string;
  weight: number;
}

export interface LearningQualityGate {
  gateCode: string;
  status: QualityGateStatus;
  note?: string | null;
  reviewerId?: string | null;
  reviewedAt?: string | null;
}

export interface LearningEntityReadiness {
  entityType: QualityEntityType;
  entityId: string;
  score: number;
  readyForApproval: boolean;
  readyForPublication: boolean;
  checks: LearningQualityCheck[];
  manualGates: LearningQualityGate[];
  blockers: string[];
}

export interface LearningCoverageConcept extends LearningStudioConcept {
  readiness: { score: number; learnerReady: boolean; blockers: string[] };
}

export interface LearningCoverageSummary {
  totalConcepts: number;
  learnerReadyConcepts: number;
  reviewReadyConcepts: number;
  bilingualOutcomeConcepts: number;
  averageCompletenessScore: number;
  concepts: LearningCoverageConcept[];
}

export interface LearningStudioIntake {
  id: string; source_item_id?: string | null; title: string; source_url: string; licence_candidate?: string | null;
  attribution_text?: string | null; class_hint?: string | null; board_hint?: string | null; subject_hint?: string | null;
  status: string; reviewer_note?: string | null; created_at: string; reviewed_at?: string | null; source_code: string; source_name: string;
}

export interface SaveLearningStudioIntake {
  sourceCode: string; sourceItemId?: string | null; title: string; sourceUrl: string; licenceCandidate?: string | null;
  attributionText?: string | null; classHint?: string | null; boardHint?: string | null; subjectHint?: string | null;
}

export interface LearningImportGrade {
  id: string; code: string; name: string; short_name: string; stage: string; class_number?: number | null; sort_order: number;
}

export interface LearningImportOptions {
  grades: LearningImportGrade[];
  boards: LearningStudioBoard[];
  sources: Array<Pick<LearningStudioSource, 'code' | 'name' | 'source_kind' | 'default_license' | 'requires_item_license_check'>>;
  accessRequirements?: Array<Pick<LearningAccessOption, 'value' | 'label'>>;
}

export interface LearningImportRow {
  id: string; row_number: number; record_type: 'RESOURCE' | 'QUESTION'; normalized_payload: Record<string, unknown>;
  validation_status: 'VALID' | 'INVALID'; errors: string[]; warnings: string[]; imported_resource_id?: string | null; imported_question_id?: string | null;
}

export interface LearningImportBatch {
  id: string; source_filename: string; import_format: 'CSV' | 'JSON'; status: 'STAGED' | 'VALIDATED' | 'IMPORTING' | 'COMPLETED' | 'FAILED';
  total_rows: number; valid_rows: number; error_rows: number; imported_rows: number; summary?: Record<string, unknown>; created_at: string;
  validated_at?: string | null; completed_at?: string | null; created_by_name?: string | null; rows?: LearningImportRow[];
}

export interface LearningAccessPolicyPayload {
  visibility: LearningVisibility;
  accessRequirement: LearningAccessRequirement;
}

export const getLearningStudioOptions = () => api.get<ApiEnvelope<LearningStudioOptions>>('/admin/learning/options');
export const getLearningStudioConcepts = (params?: AdminListParams) => api.get<AdminListEnvelope<LearningStudioConcept[]>>('/admin/learning/concepts', { params });
export const updateLearningStudioConcept = (conceptId: string, payload: UpdateLearningStudioConcept) => api.patch<ApiEnvelope<LearningStudioConcept>>(`/admin/learning/concepts/${conceptId}`, payload);
export const getLearningCoverage = (params?: { class?: number; subject?: string }) => api.get<ApiEnvelope<LearningCoverageSummary>>('/admin/learning/coverage', { params });
export const getLearningEntityReadiness = (entityType: QualityEntityType, entityId: string) => api.get<ApiEnvelope<LearningEntityReadiness>>(`/admin/learning/readiness/${entityType}/${entityId}`);
export const setLearningQualityGate = (entityType: QualityEntityType, entityId: string, gateCode: string, status: QualityGateStatus, note?: string | null) =>
  api.put<ApiEnvelope<LearningQualityGate>>(`/admin/learning/quality/${entityType}/${entityId}/${encodeURIComponent(gateCode)}`, { status, note });

export const getLearningStudioResources = (params?: AdminListParams) => api.get<AdminListEnvelope<LearningStudioResource[]>>('/admin/learning/resources', { params });
export const createLearningStudioResource = (payload: SaveLearningStudioResource) => api.post<ApiEnvelope<{ id: string }>>('/admin/learning/resources', payload);
export const updateLearningStudioResourceAccess = (resourceId: string, payload: LearningAccessPolicyPayload) => api.patch<ApiEnvelope<LearningStudioResource>>(`/admin/learning/resources/${resourceId}/access`, payload);
export const updateLearningStudioStatus = (resourceId: string, status: string, note?: string) => api.patch<ApiEnvelope<LearningStudioResource>>(`/admin/learning/resources/${resourceId}/status`, { status, note });
export const archiveLearningStudioResources = (resourceIds:string[]) => api.post<ApiEnvelope<{archivedCount:number;resourceIds:string[]}>>('/admin/learning/resources/bulk-archive',{resourceIds});
export const reviewAndPublishLearningStudioResource = (resourceId:string) => api.post<ApiEnvelope<LearningStudioResource>>(`/admin/learning/resources/${resourceId}/review-publish`);

export const getLearningStudioQuestions = (params?: AdminListParams) => api.get<AdminListEnvelope<LearningStudioQuestion[]>>('/admin/learning/questions', { params });
export const createLearningStudioQuestion = (payload: SaveLearningStudioQuestion) => api.post<ApiEnvelope<{ id: string; public_code: string }>>('/admin/learning/questions', payload);
export const updateLearningStudioQuestionStatus = (questionId: string, status: string) => api.patch<ApiEnvelope<LearningStudioQuestion>>(`/admin/learning/questions/${questionId}/status`, { status });
export const getLearningStudioAssessments = (params?: AdminListParams) => api.get<AdminListEnvelope<LearningStudioAssessment[]>>('/admin/learning/assessments', { params });
export const createLearningStudioAssessment = (payload: SaveLearningStudioAssessment) => api.post<ApiEnvelope<{ id: string; public_slug: string }>>('/admin/learning/assessments', payload);
export const updateLearningStudioAssessmentAccess = (assessmentId: string, payload: LearningAccessPolicyPayload) => api.patch<ApiEnvelope<LearningStudioAssessment>>(`/admin/learning/assessments/${assessmentId}/access`, payload);
export const updateLearningStudioAssessmentStatus = (assessmentId: string, status: string) => api.patch<ApiEnvelope<LearningStudioAssessment>>(`/admin/learning/assessments/${assessmentId}/status`, { status });
export const getLearningStudioIntake = () => api.get<ApiEnvelope<LearningStudioIntake[]>>('/admin/learning/intake');
export const createLearningStudioIntake = (payload: SaveLearningStudioIntake) => api.post<ApiEnvelope<{ id: string; title: string; status: string }>>('/admin/learning/intake', payload);
export const updateLearningStudioIntakeStatus = (intakeId: string, status: string, note?: string) => api.patch<ApiEnvelope<LearningStudioIntake>>(`/admin/learning/intake/${intakeId}/status`, { status, note });

export const getLearningImportOptions = () => api.get<ApiEnvelope<LearningImportOptions>>('/admin/learning/imports/options');
export const getLearningImportBatches = () => api.get<ApiEnvelope<LearningImportBatch[]>>('/admin/learning/imports');
export const getLearningImportBatch = (batchId: string) => api.get<ApiEnvelope<LearningImportBatch>>(`/admin/learning/imports/${batchId}`);
export const stageLearningImport = (file: File) => {
  const data = new FormData();
  data.append('file', file);
  return api.post<ApiEnvelope<LearningImportBatch>>('/admin/learning/imports/stage', data, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const commitLearningImport = (batchId: string) => api.post<ApiEnvelope<LearningImportBatch>>(`/admin/learning/imports/${batchId}/commit`);
export const learningImportTemplateUrl = (format: 'csv' | 'json', sample: 'BLANK' | 'EARLY_YEARS' | 'CLASS_5' | 'CLASS_8' = 'BLANK') =>
  `/api/v1/admin/learning/imports/template?format=${encodeURIComponent(format)}&sample=${encodeURIComponent(sample)}`;

export interface LearningResourcePreview extends LearningStudioResource {
  body_markdown?: string | null; body_markdown_hi?: string | null;
  grade_codes?: string[]; concept_ids?: string[]; subject_id?: string; subject_label?: string; chapter_label?: string; topic_label?: string; delivery_mode?: string;
  content_url?: string | null; embed_url?: string | null; transcript?: string | null; alt_text?: string | null; rights_evidence_url?: string | null; licence_url?: string | null;
}
export const getLearningResourcePreview = (id: string) => api.get<ApiEnvelope<LearningResourcePreview>>(`/admin/learning/resources/${id}/preview`);


export const getLearningResourceSummary = () => api.get<ApiEnvelope<{total:number;active:number;drafts:number;in_review:number;published:number;archived:number;boards:string[];subjects:{id:string;name:string}[]}>>('/admin/learning/resources/summary');
