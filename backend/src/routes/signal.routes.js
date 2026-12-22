import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import {
  getCashFlowSignal,
  getSignalSnapshot,
  evaluateOverdueInvoices,
  evaluateFinanceExceptions,
  listFinanceExceptions,
  resolveFinanceException,
  listSignals,
  reconstructTrace,
  pipelineCheck,
  dispatchSignal,
  cleanupDuplicateSignals,
} from '../controllers/signal.controller.js';

const router = express.Router();

router.use(protect);

// Existing endpoints — unchanged
router.get('/cash-flow', getCashFlowSignal);
router.get('/snapshot',  getSignalSnapshot);

// Signal list
router.get('/', listSignals);

// Finance-specific exception rules (Day 6) — literal paths registered before
// the /:signalId/* param routes below.
router.post('/exceptions/evaluate', authorize('admin', 'accountant'), evaluateFinanceExceptions);
router.get('/exceptions', listFinanceExceptions);
router.post('/exceptions/:id/resolve', authorize('admin', 'accountant'), resolveFinanceException);

// Trace reconstruction (Phase 2B)
router.get('/trace/:traceId', reconstructTrace);

// Pipeline dry-run check (Phase 2A)
router.get('/:signalId/pipeline-check', authorize('admin', 'accountant', 'viewer'), pipelineCheck);

// SETU dispatch — real HTTP attempt with explicit result (Phase 2A)
router.post('/:signalId/dispatch', authorize('admin', 'accountant'), dispatchSignal);

// Overdue invoice evaluation
router.post('/evaluate/overdue-invoices', authorize('admin', 'accountant'), evaluateOverdueInvoices);

// Cleanup duplicate signals
router.post('/cleanup', authorize('admin'), cleanupDuplicateSignals);

export default router;
