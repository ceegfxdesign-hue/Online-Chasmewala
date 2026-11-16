import { Router } from 'express';
import { sendSuccess } from '../../utils/ApiResponse.js';

const router = Router();

/**
 * GET /api/v1/health
 * Liveness/readiness probe for load balancers and uptime checks.
 */
router.get('/', (req, res) =>
  sendSuccess(res, {
    message: 'Online Chasmewala API is healthy',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  })
);

export default router;
