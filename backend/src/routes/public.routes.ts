import { Router } from 'express';
import { z } from 'zod';
import { getLogo } from '../services/schoolAcademic.service';
import * as ctrl from '../controllers/public.controller';

const router = Router();

router.get('/overview', ctrl.overview);
router.get('/schools', ctrl.schools);
router.get('/homepage', ctrl.homepage);
router.get('/pages/learn', ctrl.learnPage);
router.get('/pages/modules/:slug', ctrl.modulePage);
router.get('/homepage/videos/:filename', ctrl.homepageVideo);

router.get('/school-logo/:id', async (req,res,next)=>{
  try {
    if(!z.string().uuid().safeParse(req.params.id).success) return res.sendStatus(404);
    const logo=await getLogo(req.params.id);
    if(!logo) return res.sendStatus(404);
    res.set({'Content-Type':logo.media_type,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=60','Content-Security-Policy':"default-src 'none'"});
    return res.send(logo.image_data);
  }catch(error){next(error);}
});
export = router;
