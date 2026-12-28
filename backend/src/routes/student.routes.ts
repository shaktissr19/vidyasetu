import { Router } from 'express';
import { z } from 'zod';
import * as ctrl from '../controllers/student.controller';
import * as learningRuntimeCtrl from '../controllers/studentLearningRuntime.controller';
import * as registrationLinkCtrl from '../controllers/registrationLink.controller';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';

const router = Router();
const studentGradeSchema = z.string().regex(/^(?:PN|NURSERY|LKG|UKG|[1-9]|1[0-2])$/, 'Grade must be Pre-Nursery, Nursery, LKG, UKG or Class 1-12');

const completeProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  language: z.enum(['hi', 'en', 'ta', 'te', 'mr', 'bn', 'gu', 'kn', 'or']),
  gradeLevel: studentGradeSchema,
  schoolId: z.string().uuid().nullable().optional(),
  classId: z.string().uuid().nullable().optional(),
  schoolNote: z.string().max(500).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable().optional(),
}).superRefine((value, ctx) => {
  if (value.schoolId && !value.classId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['classId'], message: 'Class/section is required when a school is selected' });
  }
});

const parentInvitationSchema = z.object({
  parentName: z.string().trim().min(2).max(120).optional().or(z.literal('')),
  parentMobile: z.string().regex(/^\d{10}$/).optional().or(z.literal('')),
  parentEmail: z.string().email().max(180).optional().or(z.literal('')),
  parentRelation: z.enum(['FATHER', 'MOTHER', 'GUARDIAN', 'PARENT']).optional(),
}).refine((value) => Boolean(value.parentMobile) || Boolean(value.parentEmail), {
  message: 'Parent mobile or email is required',
});

const relationshipDecisionSchema = z.object({ action: z.enum(['APPROVE', 'REJECT']) });
const learningProgressSchema = z.object({ progressPct: z.number().min(0).max(100) });
const assetEventSchema = z.object({eventCode:z.enum(['PLAY_START','WATCH_PROGRESS','COMPLETED','AUDIO_PLAY']),durationSecs:z.number().int().min(0).max(86400).nullable().optional()});
const learningSubmitSchema = z.object({
  answers: z.array(z.object({ questionId: z.string().uuid(), answer: z.unknown() })).max(200),
  timeSpentSecs: z.number().int().min(0).max(86400).nullable().optional(),
});
const personalizedPreferenceSchema = z.object({
  dailyMinutes: z.union([z.literal(15), z.literal(25), z.literal(40)]),
  planStyle: z.enum(['BALANCED', 'FOCUS']).optional(),
});

router.use(authenticate);
router.use(authorize('STUDENT'));

router.get('/profile/status', ctrl.getProfileStatus);
router.get('/profile/setup-options', ctrl.getProfileSetupOptions);
router.post('/profile/complete', validate(completeProfileSchema), ctrl.completeProfile);
router.get('/school-link', ctrl.getSchoolLink);
router.post('/parent-link-requests', validate(parentInvitationSchema), registrationLinkCtrl.createStudentParentRequest);
router.get('/parent-link-requests', registrationLinkCtrl.getStudentParentRequests);
router.patch('/parent-link-requests/:requestId', validate(relationshipDecisionSchema), registrationLinkCtrl.reviewStudentParentRequest);

router.get('/dashboard', ctrl.getDashboard);
router.get('/attendance', ctrl.getAttendance);
router.get('/attendance/:year/:month', ctrl.getAttendance);
router.get('/report-card', ctrl.getReportCard);
router.post('/content/:contentItemId/complete', ctrl.markContentComplete);

router.get('/learning/home', learningRuntimeCtrl.getLearningHome);
const catalogueSearchSchema = z.object({
  q: z.string().trim().max(160).default(''),
  subjects: z.preprocess(value => typeof value === 'string' ? value.split(',') : value, z.array(z.string().uuid()).max(20)).optional(),
  type: z.enum(['ARTICLE','VIDEO','AUDIO','IMAGE','PDF','WORKSHEET','QUESTION_PAPER','QUIZ','INTERACTIVE','DOCUMENT']).optional(),
  saved: z.enum(['true','false']).transform(value => value === 'true').optional(),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});
router.get('/learning/search', validate(catalogueSearchSchema, 'query'), ctrl.searchStudentLearning);
router.get('/learning/catalogue', ctrl.getCanonicalLearningCatalogue);
router.get('/learning/catalogue/subjects/:subjectId', ctrl.getCanonicalSubjectResources);
router.get('/learning/resources/:resourceId', ctrl.getCanonicalLearningResource);
router.get('/learning/adaptive-plan', learningRuntimeCtrl.getAdaptiveLearningPlan);
router.get('/learning/diagnostics/profile', learningRuntimeCtrl.getDiagnosticProfile);
router.get('/learning/journey/today', learningRuntimeCtrl.getPersonalizedJourney);
router.get('/learning/journey/preferences', learningRuntimeCtrl.getPersonalizedPreferences);
router.patch('/learning/journey/preferences', validate(personalizedPreferenceSchema), learningRuntimeCtrl.updatePersonalizedPreferences);
router.post('/learning/journey/items/:itemId/skip', learningRuntimeCtrl.skipPersonalizedJourneyItem);
router.patch('/learning/resources/:resourceId/progress', validate(learningProgressSchema), learningRuntimeCtrl.updateLearningResourceProgress);
router.post('/learning/resources/:resourceId/events',validate(z.object({resourceId:z.string().uuid()}),'params'),validate(assetEventSchema),learningRuntimeCtrl.recordLearningAssetEvent);
router.post('/learning/resources/:resourceId/bookmark', ctrl.addLearningBookmark);
router.delete('/learning/resources/:resourceId/bookmark', ctrl.removeLearningBookmark);
router.get('/learning/assessments', ctrl.getLearningAssessments);
router.get('/learning/assessments/:assessmentId', ctrl.getLearningAssessment);
router.post('/learning/assessments/:assessmentId/start', ctrl.startLearningAssessment);
router.post('/learning/attempts/:attemptId/submit', validate(learningSubmitSchema), learningRuntimeCtrl.submitLearningAssessment);

router.get('/notifications', ctrl.getNotifications);
router.patch('/notifications/read-all', ctrl.markAllNotifRead);
router.patch('/notifications/:id/read', ctrl.markNotifRead);
router.get('/offline-downloads', ctrl.getOfflineDownloads);
router.delete('/offline-downloads/:contentItemId', ctrl.removeOfflineDownload);

export = router;
