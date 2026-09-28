import { Router } from 'express';
import { userSettingsController } from '@/server/controllers/v1/user-settings.controller.js';

const userSettingsRouter = Router();

userSettingsRouter.get('/groq-key', (req, res) => {
  void userSettingsController.getGroqKeyStatus(req, res);
});

userSettingsRouter.put('/groq-key', (req, res) => {
  void userSettingsController.saveGroqKeys(req, res);
});

userSettingsRouter.delete('/groq-key', (req, res) => {
  void userSettingsController.deleteGroqKeys(req, res);
});

export default userSettingsRouter;
