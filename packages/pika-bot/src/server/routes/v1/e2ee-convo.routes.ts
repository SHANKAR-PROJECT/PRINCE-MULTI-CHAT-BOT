import { Router } from 'express';
import { e2eeConvoController } from '@/server/controllers/v1/e2ee-convo.controller.js';

const e2eeConvoRouter = Router();

e2eeConvoRouter.post('/start', (req, res) => e2eeConvoController.start(req, res));
e2eeConvoRouter.post('/stop', (req, res) => e2eeConvoController.stop(req, res));
e2eeConvoRouter.get('/status', (req, res) => e2eeConvoController.status(req, res));

export default e2eeConvoRouter;
