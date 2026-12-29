import { hasListPaging } from '../utils/adminListPage';
import type { NextFunction, Request, Response } from 'express';
import type { UUID } from '@vidyasetu/contracts';
import * as learningService from '../services/adminLearning.service';
import * as assetGovernance from '../services/learningAssetGovernance.service';
import * as practiceService from '../services/adminLearningPractice.service';
import * as importService from '../services/adminLearningImport.service';
import * as reviewService from '../services/adminLearningReview.service';
import * as qualityService from '../services/learningQuality.service';
import * as R from '../utils/response';

export async function options(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await learningService.getLearningStudioOptions()); }
  catch (error: unknown) { next(error); }
}

export async function concepts(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    const parsedClass = typeof req.query.class === 'string' ? Number.parseInt(req.query.class, 10) : null;
    const classNumber = Number.isFinite(parsedClass) ? parsedClass : null;
    const subjectCode = typeof req.query.subject === 'string' ? req.query.subject : null;
    return R.ok(res, await learningService.listLearningConcepts(classNumber, subjectCode));
  } catch (error: unknown) { next(error); }
}

export async function coverage(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    const parsedClass = typeof req.query.class === 'string' ? Number.parseInt(req.query.class, 10) : null;
    const classNumber = Number.isFinite(parsedClass) ? parsedClass : null;
    const subjectCode = typeof req.query.subject === 'string' ? req.query.subject : null;
    return R.ok(res, await qualityService.getCoverageSummary({ classNumber, subjectCode }));
  } catch (error: unknown) { next(error); }
}

export async function readiness(
  req: Request<{ entityType: string; entityId: UUID }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try { return R.ok(res, await qualityService.getEntityReadiness(req.params.entityType, req.params.entityId)); }
  catch (error: unknown) { next(error); }
}

export async function setQualityGate(
  req: Request<{ entityType: string; entityId: UUID; gateCode: string }, unknown, { status: string; note?: string | null }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await qualityService.setQualityGate(
      req.params.entityType,
      req.params.entityId,
      req.params.gateCode,
      req.body.status,
      req.user.userId,
      req.body.note,
    ));
  } catch (error: unknown) { next(error); }
}

export async function resources(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    if (hasListPaging(req.query)) { const result=await learningService.listLearningResourcesPage(req.query); return R.ok(res,result.data,result.meta); }
    return R.ok(res, await learningService.listLearningResources());
  }
  catch (error: unknown) { next(error); }
}

export async function reviewPacks(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, reviewService.listSupportedContentPacks()); }
  catch (error: unknown) { next(error); }
}

export async function contentPackReview(
  req: Request<{ packKey: string }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try { return R.ok(res, await reviewService.getContentPackReview(req.params.packKey)); }
  catch (error: unknown) { next(error); }
}

export async function pressureReview(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await reviewService.getPressurePackReview()); }
  catch (error: unknown) { next(error); }
}

export async function createResource(
  req: Request<Record<string, string>, unknown, learningService.SaveLearningResourceInput>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.created(res, await learningService.createLearningResource(req.body, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function updateResourceAccess(
  req: Request<{ resourceId: UUID }, unknown, { visibility: string; accessRequirement: string }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await learningService.updateLearningResourceAccessPolicy(
      req.params.resourceId,
      req.body.visibility,
      req.body.accessRequirement,
    ));
  } catch (error: unknown) { next(error); }
}

export async function updateStatus(
  req: Request<{ resourceId: UUID }, unknown, { status: string; note?: string | null }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    if (req.body.status === 'ACADEMIC_REVIEW') await assetGovernance.assertReadyForAcademicReview(req.params.resourceId);
    return R.ok(res, await learningService.updateLearningResourceStatus(req.params.resourceId, req.body.status, req.user.userId, req.body.note));
  } catch (error: unknown) { next(error); }
}

export async function archiveResources(
  req: Request<Record<string, string>, unknown, { resourceIds: UUID[] }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await learningService.archiveLearningResources(req.body.resourceIds, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function reviewAndPublish(req:Request<{resourceId:UUID}>,res:Response,next:NextFunction):Promise<Response|void>{
  try {
    if(!req.user)return R.unauthorized(res);
    return R.ok(res,await learningService.reviewAndPublishLearningResource(req.params.resourceId,req.user.userId));
  } catch(error:unknown){next(error);}
}

export async function questions(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    if (hasListPaging(req.query)) { const result=await practiceService.listQuestionsPage(req.query); return R.ok(res,result.data,result.meta); }
    return R.ok(res, await practiceService.listQuestions());
  }
  catch (error: unknown) { next(error); }
}

export async function createQuestion(
  req: Request<Record<string, string>, unknown, practiceService.SaveQuestionInput>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.created(res, await practiceService.createQuestion(req.body, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function updateQuestionStatus(
  req: Request<{ questionId: UUID }, unknown, { status: string }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await practiceService.updateQuestionStatus(req.params.questionId, req.body.status, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function assessments(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    if (hasListPaging(req.query)) { const result=await practiceService.listAssessmentsPage(req.query); return R.ok(res,result.data,result.meta); }
    return R.ok(res, await practiceService.listAssessments());
  }
  catch (error: unknown) { next(error); }
}

export async function createAssessment(
  req: Request<Record<string, string>, unknown, practiceService.SaveAssessmentInput>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.created(res, await practiceService.createAssessment(req.body, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function updateAssessmentAccess(
  req: Request<{ assessmentId: UUID }, unknown, { visibility: string; accessRequirement: string }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await practiceService.updateAssessmentAccessPolicy(
      req.params.assessmentId,
      req.body.visibility,
      req.body.accessRequirement,
    ));
  } catch (error: unknown) { next(error); }
}

export async function updateAssessmentStatus(
  req: Request<{ assessmentId: UUID }, unknown, { status: string }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await practiceService.updateAssessmentStatus(req.params.assessmentId, req.body.status, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function intake(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await practiceService.listIntake()); }
  catch (error: unknown) { next(error); }
}

export async function createIntake(
  req: Request<Record<string, string>, unknown, practiceService.SaveIntakeInput>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.created(res, await practiceService.createIntake(req.body, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function updateIntakeStatus(
  req: Request<{ intakeId: UUID }, unknown, { status: string; note?: string | null }>,
  res: Response,
  next: NextFunction,
): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await practiceService.updateIntakeStatus(req.params.intakeId, req.body.status, req.user.userId, req.body.note));
  } catch (error: unknown) { next(error); }
}

export async function importOptions(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await importService.getImportOptions()); }
  catch (error: unknown) { next(error); }
}

export async function importTemplate(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    const format = String(req.query.format || 'csv').toUpperCase() === 'JSON' ? 'JSON' : 'CSV';
    const requestedSample = String(req.query.sample || 'BLANK').toUpperCase();
    const sample = (['CLASS_5','CLASS_8','EARLY_YEARS','BLANK'].includes(requestedSample) ? requestedSample : 'BLANK') as 'CLASS_5' | 'CLASS_8' | 'EARLY_YEARS' | 'BLANK';
    const fileName = `vidyasetu-learning-import-${sample.toLowerCase()}.${format.toLowerCase()}`;
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.type(format === 'JSON' ? 'application/json' : 'text/csv');
    return res.send(format === 'JSON' ? importService.getJsonTemplate(sample) : importService.getCsvTemplate(sample));
  } catch (error: unknown) { next(error); }
}

export async function importBatches(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await importService.listImportBatches()); }
  catch (error: unknown) { next(error); }
}

export async function importBatch(req: Request<{ batchId: UUID }>, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await importService.getImportBatch(req.params.batchId)); }
  catch (error: unknown) { next(error); }
}

export async function stageImport(req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    if (!req.file) return R.validationError(res, 'CSV or JSON file is required');
    const extension = req.file.originalname.toLowerCase().endsWith('.json') ? 'JSON' : req.file.originalname.toLowerCase().endsWith('.csv') ? 'CSV' : null;
    if (!extension) return R.validationError(res, 'Only .csv and .json files are supported');
    return R.created(res, await importService.stageImport({
      fileName: req.file.originalname,
      format: extension,
      content: req.file.buffer.toString('utf8'),
    }, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function commitImport(req: Request<{ batchId: UUID }>, res: Response, next: NextFunction): Promise<Response | void> {
  try {
    if (!req.user) return R.unauthorized(res);
    return R.ok(res, await importService.commitImportBatch(req.params.batchId, req.user.userId));
  } catch (error: unknown) { next(error); }
}

export async function resourcePreview(req: Request<{ resourceId: UUID }>, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res,await learningService.getLearningResourcePreview(req.params.resourceId)); }
  catch (error: unknown) { next(error); }
}


export async function resourceSummary(_req: Request, res: Response, next: NextFunction): Promise<Response | void> {
  try { return R.ok(res, await learningService.learningResourceListSummary()); }
  catch(error: unknown) { next(error); }
}
