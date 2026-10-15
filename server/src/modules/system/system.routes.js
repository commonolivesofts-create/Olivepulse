import { Router } from 'express';
import { createSystemController } from './system.controller.js';

/** @param {{ checkDatabase: () => Promise<{ latencyMs: number }> }} deps */
export function createSystemRouter(deps) {
  const router = Router();
  const controller = createSystemController(deps);

  router.get('/health', controller.health);
  router.get('/ready', controller.ready);

  return router;
}
