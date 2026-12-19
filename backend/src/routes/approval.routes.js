import express from 'express';
import { body, param } from 'express-validator';
import {
  createApproval,
  getApprovals,
  getApproval,
  approveApproval,
  rejectApproval,
  cancelApproval,
} from '../controllers/approval.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate, auditLogger } from '../middleware/security.js';

const router = express.Router();

// Roles that may raise an approval request. MITRA raises requests through
// this same route under its host user's role, flagging viaAgent so the host
// is then blocked from approving MITRA's own action.
const REQUESTER_ROLES = ['admin', 'accountant', 'ceo', 'co_founder'];
// Roles that may act on a chain step. The service additionally enforces the
// exact step role (or admin override), so this is only the outer boundary.
const ACTOR_ROLES = ['admin', 'accountant', 'ceo', 'co_founder'];

const SUBJECT_TYPES = [
  'expense',
  'purchase_invoice',
  'payment',
  'invoice',
  'journal_entry',
  'report',
  'config',
  'mitra_action',
  'other',
];

const CHAIN_ROLES = ['admin', 'accountant', 'ceo', 'co_founder'];

const createValidation = [
  body('subjectType')
    .isIn(SUBJECT_TYPES)
    .withMessage(`subjectType must be one of: ${SUBJECT_TYPES.join(', ')}`),
  body('title').trim().notEmpty().withMessage('title is required'),
  body('amount')
    .optional({ nullable: true })
    .custom((v) => v === '' || v === null || (!isNaN(Number(v)) && isFinite(Number(v))))
    .withMessage('amount must be numeric'),
  body('chain')
    .optional({ nullable: true })
    .isArray()
    .withMessage('chain must be an array'),
  body('chain.*')
    .optional()
    .isIn(CHAIN_ROLES)
    .withMessage(`chain roles must be one of: ${CHAIN_ROLES.join(', ')}`),
  body('viaAgent')
    .optional()
    .isBoolean()
    .withMessage('viaAgent must be a boolean'),
];

const idValidation = [
  param('id').isMongoId().withMessage('Valid request id required'),
];

router.use(protect);

router
  .route('/')
  .get(authorize(...REQUESTER_ROLES, 'viewer'), getApprovals)
  .post(
    authorize(...REQUESTER_ROLES),
    createValidation,
    validate,
    auditLogger('approval.requested', 'ApprovalRequest'),
    createApproval,
  );

router
  .route('/:id')
  .get(authorize(...REQUESTER_ROLES, 'viewer'), idValidation, validate, getApproval);

router
  .route('/:id/approve')
  .post(
    authorize(...ACTOR_ROLES),
    idValidation,
    validate,
    auditLogger('approval.approved', 'ApprovalRequest'),
    approveApproval,
  );

router
  .route('/:id/reject')
  .post(
    authorize(...ACTOR_ROLES),
    idValidation,
    validate,
    auditLogger('approval.rejected', 'ApprovalRequest'),
    rejectApproval,
  );

router
  .route('/:id/cancel')
  .post(
    authorize(...REQUESTER_ROLES),
    idValidation,
    validate,
    auditLogger('approval.cancelled', 'ApprovalRequest'),
    cancelApproval,
  );

export default router;
