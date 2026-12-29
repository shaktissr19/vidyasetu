import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import * as ctrl from '../controllers/adminLearning.controller';
import * as qualityCtrl from '../controllers/learningQualityAdmin.controller';
import * as mediaCtrl from '../controllers/adminLearningMedia.controller';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';

const router = Router();
const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

router.use(authenticate);
router.use(authorize('SUPER_ADMIN'));

const accessRequirementSchema = z.enum(['PUBLIC','REGISTERED','SUBSCRIBER']);
const visibilitySchema = z.enum(['PUBLIC','REGISTERED','CLASS_ONLY','SCHOOL_ONLY']);

function validateAccessPolicy(
  value: { visibility: 'PUBLIC' | 'REGISTERED' | 'CLASS_ONLY' | 'SCHOOL_ONLY'; accessRequirement?: 'PUBLIC' | 'REGISTERED' | 'SUBSCRIBER' },
  ctx: z.RefinementCtx,
): void {
  const requirement = value.accessRequirement || (value.visibility === 'PUBLIC' ? 'PUBLIC' : 'REGISTERED');
  if (value.visibility === 'PUBLIC' && requirement !== 'PUBLIC') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['accessRequirement'], message: 'PUBLIC visibility must use PUBLIC access requirement' });
  }
  if (value.visibility !== 'PUBLIC' && requirement === 'PUBLIC') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['accessRequirement'], message: 'PUBLIC access requirement is only valid with PUBLIC visibility' });
  }
}

const accessPolicySchema = z.object({
  visibility: visibilitySchema,
  accessRequirement: accessRequirementSchema,
}).superRefine(validateAccessPolicy);

const conceptMappingSchema = z.object({
  conceptId: z.string().uuid(),
  journeyStage: z.enum(['SEE','UNDERSTAND','DO','PRACTISE','APPLY','REVISE']),
  isPrimary: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(500).optional(),
});

const resourceSchema = z.object({
  title: z.string().trim().min(3).max(300),
  titleHi: z.string().trim().max(300).nullable().optional(),
  summary: z.string().trim().max(1200).nullable().optional(),
  summaryHi: z.string().trim().max(1200).nullable().optional(),
  bodyMarkdown: z.string().max(30000).nullable().optional(),
  bodyMarkdownHi: z.string().max(30000).nullable().optional(),
  resourceType: z.enum(['ARTICLE','VIDEO','AUDIO','IMAGE','PDF','WORKSHEET','QUIZ','QUESTION_PAPER','INTERACTIVE','EXTERNAL_LINK']),
  category: z.enum(['ACADEMIC','MOTIVATION','STUDY_SKILLS','WORK_ETHIC','SOCIAL_RESPONSIBILITY','LIFE_SKILLS','WELLBEING','CAREER_AWARENESS','DIGITAL_CITIZENSHIP']),
  visibility: visibilitySchema,
  accessRequirement: accessRequirementSchema.optional(),
  reviewStatus: z.enum(['DRAFT','SUBMITTED','ACADEMIC_REVIEW','APPROVED','PUBLISHED','ARCHIVED']).optional(),
  language: z.string().trim().min(2).max(5).optional(),
  classMin: z.number().int().min(1).max(12).nullable().optional(),
  classMax: z.number().int().min(1).max(12).nullable().optional(),
  sourceCode: z.string().trim().min(2).max(40),
  sourceUrl: z.string().url().nullable().optional(),
  sourceItemId: z.string().trim().max(180).nullable().optional(),
  licence: z.enum(['VIDYASETU_ORIGINAL','CC_BY','CC_BY_SA','CC_BY_NC','CC_BY_NC_SA','CC_BY_ND','CC_BY_NC_ND','PUBLIC_DOMAIN','EXTERNAL_LINK_ONLY','OTHER']),
  licenceUrl: z.string().url().nullable().optional(),
  attributionText: z.string().trim().max(2000).nullable().optional(),
  externalUrl: z.string().url().nullable().optional(),
  fileKey: z.string().trim().max(1000).nullable().optional(),
  thumbnailUrl: z.string().trim().max(1000).nullable().optional(),
  durationSecs: z.number().int().min(1).max(86400).nullable().optional(),
  isOfflineReady: z.boolean().optional(),
  isFeaturedPublic: z.boolean().optional(),
  boardCodes: z.array(z.string().trim().min(2).max(30)).max(25).optional(),
  publicSlug: z.string().trim().min(3).max(180).regex(/^[a-z0-9-]+$/).nullable().optional(),
  conceptMappings: z.array(conceptMappingSchema).max(12).optional(),
}).superRefine(validateAccessPolicy);

const statusSchema = z.object({
  status: z.enum(['DRAFT','SUBMITTED','ACADEMIC_REVIEW','APPROVED','PUBLISHED','ARCHIVED']),
  note: z.string().trim().max(2000).nullable().optional(),
});
const archiveResourcesSchema = z.object({ resourceIds: z.array(z.string().uuid()).min(1).max(250) });

const questionSchema = z.object({
  publicCode: z.string().trim().min(3).max(50).optional(),
  prompt: z.string().trim().min(3).max(5000),
  promptHi: z.string().trim().max(5000).nullable().optional(),
  questionType: z.enum(['MCQ_SINGLE','MCQ_MULTIPLE','TRUE_FALSE','SHORT_ANSWER','NUMERIC']),
  difficulty: z.enum(['FOUNDATION','EASY','MEDIUM','HARD','CHALLENGE']),
  explanation: z.string().trim().max(5000).nullable().optional(),
  explanationHi: z.string().trim().max(5000).nullable().optional(),
  correctAnswer: z.unknown(),
  marks: z.number().positive().max(100).optional(),
  negativeMarks: z.number().min(0).max(100).optional(),
  classMin: z.number().int().min(1).max(12).nullable().optional(),
  classMax: z.number().int().min(1).max(12).nullable().optional(),
  subjectId: z.string().uuid().nullable().optional(),
  sourceCode: z.string().trim().min(2).max(40).optional(),
  sourceUrl: z.string().url().nullable().optional(),
  licence: z.enum(['VIDYASETU_ORIGINAL','CC_BY','CC_BY_SA','CC_BY_NC','CC_BY_NC_SA','CC_BY_ND','CC_BY_NC_ND','PUBLIC_DOMAIN','EXTERNAL_LINK_ONLY','OTHER']).optional(),
  attributionText: z.string().trim().max(2000).nullable().optional(),
  visibility: visibilitySchema.optional(),
  reviewStatus: z.enum(['DRAFT','SUBMITTED','ACADEMIC_REVIEW','APPROVED','PUBLISHED','ARCHIVED']).optional(),
  boardCodes: z.array(z.string().trim().min(2).max(30)).max(25).optional(),
  options: z.array(z.object({ key: z.string().trim().min(1).max(10), text: z.string().trim().min(1).max(2000), textHi: z.string().trim().max(2000).nullable().optional() })).max(12).optional(),
  conceptIds: z.array(z.string().uuid()).max(12).optional(),
  cognitiveSkill: z.enum(['REMEMBER','UNDERSTAND','APPLY','ANALYSE','EVALUATE','CREATE']).optional(),
  skillCode: z.string().trim().max(120).nullable().optional(),
  learningOutcomeCode: z.string().trim().max(160).nullable().optional(),
  misconceptionCode: z.string().trim().max(160).nullable().optional(),
  misconceptionText: z.string().trim().max(3000).nullable().optional(),
  misconceptionTextHi: z.string().trim().max(3000).nullable().optional(),
});

const assessmentSchema = z.object({
  publicSlug: z.string().trim().min(3).max(180).regex(/^[a-z0-9-]+$/).nullable().optional(),
  title: z.string().trim().min(3).max(300),
  titleHi: z.string().trim().max(300).nullable().optional(),
  summary: z.string().trim().max(2000).nullable().optional(),
  assessmentType: z.enum(['DIAGNOSTIC','PRACTICE','CHAPTER_TEST','UNIT_TEST','MOCK','DAILY']),
  visibility: visibilitySchema,
  accessRequirement: accessRequirementSchema.optional(),
  reviewStatus: z.enum(['DRAFT','SUBMITTED','ACADEMIC_REVIEW','APPROVED','PUBLISHED','ARCHIVED']).optional(),
  classMin: z.number().int().min(1).max(12).nullable().optional(),
  classMax: z.number().int().min(1).max(12).nullable().optional(),
  subjectId: z.string().uuid().nullable().optional(),
  timeLimitMins: z.number().int().min(1).max(300).nullable().optional(),
  passingPct: z.number().min(0).max(100).optional(),
  maxAttempts: z.number().int().min(1).max(100).nullable().optional(),
  shuffleQuestions: z.boolean().optional(),
  isFeaturedPublic: z.boolean().optional(),
  boardCodes: z.array(z.string().trim().min(2).max(30)).max(25).optional(),
  questionIds: z.array(z.string().uuid()).min(1).max(200),
  conceptIds: z.array(z.string().uuid()).max(30).optional(),
}).superRefine(validateAccessPolicy);

const conceptMetadataSchema = z.object({
  nameHi: z.string().trim().max(300).nullable().optional(),
  description: z.string().trim().max(8000).nullable().optional(),
  descriptionHi: z.string().trim().max(8000).nullable().optional(),
  learningOutcome: z.string().trim().max(4000).nullable().optional(),
  learningOutcomeHi: z.string().trim().max(4000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one concept metadata field is required' });

const qualityGateSchema = z.object({
  status: z.enum(['PENDING','PASS','FAIL','NOT_APPLICABLE']),
  note: z.string().trim().max(3000).nullable().optional(),
});

const mediaUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(240),
  contentType: z.enum(['video/mp4','video/webm','audio/mpeg','audio/mp4','audio/wav','audio/ogg','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain','image/png','image/jpeg','image/webp']),
});

const intakeSchema = z.object({
  sourceCode: z.string().trim().min(2).max(40),
  sourceItemId: z.string().trim().max(220).nullable().optional(),
  title: z.string().trim().min(3).max(300),
  sourceUrl: z.string().url(),
  licenceCandidate: z.enum(['VIDYASETU_ORIGINAL','CC_BY','CC_BY_SA','CC_BY_NC','CC_BY_NC_SA','CC_BY_ND','CC_BY_NC_ND','PUBLIC_DOMAIN','EXTERNAL_LINK_ONLY','OTHER']).nullable().optional(),
  attributionText: z.string().trim().max(3000).nullable().optional(),
  classHint: z.string().trim().max(50).nullable().optional(),
  boardHint: z.string().trim().max(50).nullable().optional(),
  subjectHint: z.string().trim().max(120).nullable().optional(),
});

const intakeStatusSchema = z.object({
  status: z.enum(['DISCOVERED','LICENCE_REVIEW','CONTENT_REVIEW','APPROVED','REJECTED','IMPORTED']),
  note: z.string().trim().max(3000).nullable().optional(),
});

router.get('/options', ctrl.options);
router.get('/concepts', qualityCtrl.concepts);
router.patch('/concepts/:conceptId', validate(conceptMetadataSchema), qualityCtrl.updateConcept);
router.get('/coverage', qualityCtrl.coverage);
router.get('/readiness/:entityType/:entityId', qualityCtrl.readiness);
router.put('/quality/:entityType/:entityId/:gateCode', validate(qualityGateSchema), qualityCtrl.setQualityGate);
router.post('/media/upload-url', validate(mediaUploadSchema), mediaCtrl.uploadUrl);

router.get('/resources/summary', ctrl.resourceSummary);
router.get('/resources', ctrl.resources);
router.get('/resources/:resourceId/preview', ctrl.resourcePreview);
router.get('/review-packs', ctrl.reviewPacks);
router.get('/review/pressure-v1', ctrl.pressureReview);
router.get('/review/:packKey', ctrl.contentPackReview);
router.post('/resources', validate(resourceSchema), ctrl.createResource);
router.patch('/resources/:resourceId/access', validate(accessPolicySchema), ctrl.updateResourceAccess);
router.patch('/resources/:resourceId/status', validate(statusSchema), ctrl.updateStatus);
router.post('/resources/bulk-archive', validate(archiveResourcesSchema), ctrl.archiveResources);
router.post('/resources/:resourceId/review-publish', ctrl.reviewAndPublish);

router.get('/questions', ctrl.questions);
router.post('/questions', validate(questionSchema), ctrl.createQuestion);
router.patch('/questions/:questionId/status', validate(statusSchema), ctrl.updateQuestionStatus);
router.get('/assessments', ctrl.assessments);
router.post('/assessments', validate(assessmentSchema), ctrl.createAssessment);
router.patch('/assessments/:assessmentId/access', validate(accessPolicySchema), ctrl.updateAssessmentAccess);
router.patch('/assessments/:assessmentId/status', validate(statusSchema), ctrl.updateAssessmentStatus);
router.get('/intake', ctrl.intake);
router.post('/intake', validate(intakeSchema), ctrl.createIntake);
router.patch('/intake/:intakeId/status', validate(intakeStatusSchema), ctrl.updateIntakeStatus);

// Global Learning Bulk Importer — Platform Admin only.
// Uploads are staged and validated first; no Learning content is created until commit.
router.get('/imports/options', ctrl.importOptions);
router.get('/imports/template', ctrl.importTemplate);
router.get('/imports', ctrl.importBatches);
router.get('/imports/:batchId', ctrl.importBatch);
router.post('/imports/stage', importUpload.single('file'), ctrl.stageImport);
router.post('/imports/:batchId/commit', ctrl.commitImport);

export = router;
