import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { auditLogger } from '../middleware/security.js';
import {
  createBudget,
  getBudgets,
  getBudgetById,
  updateBudget,
  getBudgetVariance,
} from '../controllers/budget.controller.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .get(authorize('admin', 'accountant', 'viewer'), getBudgets)
  .post(authorize('admin', 'accountant'), auditLogger('budget_created', 'Budget'), createBudget);

router.route('/:id')
  .get(authorize('admin', 'accountant', 'viewer'), getBudgetById)
  .put(authorize('admin', 'accountant'), auditLogger('budget_updated', 'Budget'), updateBudget);

router.route('/:id/variance')
  .get(authorize('admin', 'accountant', 'viewer'), getBudgetVariance);

export default router;
