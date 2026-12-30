import type { AdminListParams, AdminListEnvelope } from './adminListPaging';
import api from './api';
import type { ApiEnvelope } from '@/types/api';
import type { LearningMediaUpload } from './learningMediaService';

export type PipelineMediaKind = 'ARTICLE' | 'VIDEO' | 'AUDIO' | 'IMAGE' | 'INTERACTIVE' | 'PDF' | 'WORKSHEET' | 'QUESTION_PAPER' | 'DOCUMENT' | 'EXTERNAL_LINK';
export type PipelineDeliveryMode = 'EXTERNAL_LINK' | 'OFFICIAL_EMBED' | 'LICENSED_REHOST' | 'VIDYASETU_ORIGINAL';
export type PipelineLicence = 'VIDYASETU_ORIGINAL' | 'CC_BY' | 'CC_BY_SA' | 'CC_BY_NC' | 'CC_BY_NC_SA' | 'CC_BY_ND' | 'CC_BY_NC_ND' | 'PUBLIC_DOMAIN' | 'EXTERNAL_LINK_ONLY' | 'PERMISSION_GRANTED' | 'OTHER';
export type PipelineCategory = 'ACADEMIC' | 'MOTIVATION' | 'STUDY_SKILLS' | 'WORK_ETHIC' | 'SOCIAL_RESPONSIBILITY' | 'LIFE_SKILLS' | 'WELLBEING' | 'CAREER_AWARENESS' | 'DIGITAL_CITIZENSHIP';
export type PipelineVisibility = 'PUBLIC' | 'REGISTERED' | 'CLASS_ONLY' | 'SCHOOL_ONLY';
export type PipelineAccess = 'PUBLIC' | 'REGISTERED' | 'SUBSCRIBER';

export interface PipelineGradeOption { code: string; name: string; short_name?: string | null; stage: string; class_number?: number | null; sort_order: number; }
export interface PipelineBoardOption { code: string; name: string; short_name?: string | null; board_type: string; state?: string | null; }
export interface PipelineSourceOption {
  code: string; name: string; source_kind: string; homepage_url?: string | null; default_license: string;
  attribution_required: boolean; allow_rehosting_default: boolean; allow_adaptation_default: boolean;
  requires_item_license_check: boolean; notes?: string | null;
}
export interface PipelineOptions {
  subjects: Array<{ id: string; name: string; code: string }>;
  concepts: Array<{ id: string; name: string; name_hi?: string; chapter_title?: string; subject_id?: string; grade_code: string }>;
  grades: PipelineGradeOption[];
  boards: PipelineBoardOption[];
  sources: PipelineSourceOption[];
  categories: Array<{ code: PipelineCategory; label: string }>;
  mediaKinds: PipelineMediaKind[];
  deliveryModes: Array<{ code: PipelineDeliveryMode; label: string; description: string }>;
  policy: string;
}

export interface PipelineQueueItem {
  discovery_candidate_id?: string | null;
  id: string; title: string; source_url: string; source_item_id?: string | null; media_kind: PipelineMediaKind;
  curriculum_topic_id?:string|null;
  curriculum_academic_year?:string|null;
  curriculum_medium?:'en'|'hi'|null;
  curriculum_board_code?:string|null;
  curriculum_class_name?:string|null;
  curriculum_subject_name?:string|null;
  curriculum_chapter_title?:string|null;
  curriculum_topic_title?:string|null;
  category: PipelineCategory; delivery_mode: PipelineDeliveryMode; rights_status: string; licence_candidate?: PipelineLicence | null;
  licence_url?: string | null; attribution_text?: string | null; rights_evidence_url?: string | null;
  grade_code?: string | null; status: string; created_at: string; reviewed_at?: string | null;
  imported_resource_id?: string | null; source_code: string; source_name: string; asset_id?: string | null;
  discovery_metadata?: { youtubeLicense?: string; youtubeMadeForKids?: boolean; youtubeAudienceClassification?: string; embedOnly?: boolean } | null;
  metadata?: Partial<StagePipelinePayload>; embed_url?: string | null; discovered_media_kind?: string | null; discovered_embed_url?: string | null; discovered_asset_url?: string | null; discovery_context?:Partial<StagePipelinePayload>; discovered_language?:string | null; discovered_duration?:number | null; discovered_thumbnail_url?: string | null; class_hint?: string | null; board_hint?: string | null; subject_hint?: string | null;
  storage_key?: string | null; mime_type?: string | null; byte_size?: number | null;
  processing_status?: string | null; asset_verified_at?: string | null; resource_id?: string | null;
}

export interface StagePipelinePayload {
  intakeId?: string;
  originalFileName?: string | null;
  curriculumTopicId?:string|null;
  curriculumAcademicYear?:string|null;
  curriculumMedium?:'en'|'hi'|null;
  titleHi?: string | null; difficulty?: 'EASY' | 'MODERATE' | 'ADVANCED' | null; conceptIds?: string[];
  journeyStage?: 'SEE' | 'UNDERSTAND' | 'DO' | 'PRACTISE' | 'APPLY' | 'REVISE';
  transcript?: string | null; altText?: string | null;
  sourceCode: string; title: string; mediaKind: PipelineMediaKind; deliveryMode: PipelineDeliveryMode;
  sourceUrl?: string | null; sourceItemId?: string | null; embedUrl?: string | null; storageKey?: string | null;
  mimeType?: string | null; byteSize?: number | null; checksumSha256?: string | null;
  licenceCandidate?: PipelineLicence | null; licenceUrl?: string | null; attributionText?: string | null;
  rightsEvidenceUrl?: string | null; category: PipelineCategory; gradeCodes: string[]; boardCodes: string[]; subjectId?: string | null;
  subjectLabel?: string | null; chapterLabel?: string | null; topicLabel?: string | null; language?: string | null;
  visibility: PipelineVisibility; accessRequirement: PipelineAccess; bodyMarkdown?: string | null;
  bodyMarkdownHi?: string | null; summary?: string | null; summaryHi?: string | null; thumbnailUrl?: string | null;
  durationSecs?: number | null;
}

export interface VerifyPipelineRightsPayload {
  licenceCandidate: PipelineLicence; licenceUrl?: string | null; attributionText: string;
  rightsEvidenceUrl?: string | null; reviewerNote?: string | null;
}

const base = '/admin/learning/pipeline';
export const getLearningPipelineOptions = () => api.get<ApiEnvelope<PipelineOptions>>(`${base}/options`);
export const getLearningPipelineQueue = (params?: AdminListParams) => api.get<AdminListEnvelope<PipelineQueueItem[]>>(`${base}/queue`, { params });
export const stageLearningPipelineContent = (payload: StagePipelinePayload) => api.post<ApiEnvelope<{ intakeId: string; assetId: string; status: string; message: string }>>(`${base}/stage`, payload);
export const verifyLearningPipelineRights = (intakeId: string, payload: VerifyPipelineRightsPayload) => api.patch<ApiEnvelope<PipelineQueueItem>>(`${base}/intake/${intakeId}/rights`, payload);
export const approveLearningPipelineIntake = (intakeId: string, note?: string | null) => api.post<ApiEnvelope<PipelineQueueItem>>(`${base}/intake/${intakeId}/approve`, { note });
export const materialiseLearningPipelineIntake = (intakeId: string) => api.post<ApiEnvelope<{ resourceId: string; intakeId: string; reviewStatus: string; message: string }>>(`${base}/intake/${intakeId}/materialise`);

export async function uploadLearningPipelineFile(file: File): Promise<LearningMediaUpload & { byteSize: number }> {
  if (file.size > 500 * 1024 * 1024) throw new Error('Learning media must be 500 MB or smaller');
  if (!file.size) throw new Error('The selected file is empty');
  const mimeByExtension:Record<string,string> = {mp4:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'};
  const expectedMime = mimeByExtension[file.name.toLowerCase().split('.').pop() || ''];
  if (!expectedMime) throw new Error('Unsupported media file extension');
  const suppliedMime = file.type.toLowerCase();
  const contentType = !suppliedMime || suppliedMime==='application/octet-stream' || (suppliedMime==='audio/x-wav'&&expectedMime==='audio/wav') || (suppliedMime==='audio/x-m4a'&&expectedMime==='audio/mp4') ? expectedMime : suppliedMime;
  if (contentType!==expectedMime) throw new Error('The selected file type does not match its extension');
  const upload = await api.post<ApiEnvelope<LearningMediaUpload>>('/admin/learning/media/upload-url', {
    fileName: file.name,
    contentType,
  }).then((response) => response.data.data);
  let response: Response;
  try {
    response = await fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': upload.contentType },
      body: file,
    });
  } catch {
    throw new Error('Could not reach learning media storage. Check your connection and ask an administrator to verify bucket CORS if the problem persists.');
  }
  if (!response.ok) throw new Error(response.status === 403
    ? 'Learning media storage rejected the upload. Check bucket write permission and retry with a fresh upload.'
    : `Media upload failed (HTTP ${response.status}). Retry before saving the draft.`);
  return { ...upload, byteSize: file.size };
}

export const updateLearningPipelineDraft = (resourceId: string,payload: StagePipelinePayload) => api.patch<ApiEnvelope<{ resourceId: string; message: string }>>(`${base}/resources/${resourceId}/details`,payload);

export const acquireLearningContent = (payload:StagePipelinePayload & {assetUrl:string;permissionConfirmed:true}) => api.post<ApiEnvelope<{intakeId:string;assetId:string}>>(`${base}/acquire`,payload,{timeout:120000});
export const createLearningCurriculumTopic = (payload:{gradeCode:string;subjectId:string;name:string;nameHi?:string;chapterTitle?:string;academicYear:string;evidenceUrl:string}) => api.post<ApiEnvelope<{id:string;name:string}>>(`${base}/curriculum-topics`,payload);
