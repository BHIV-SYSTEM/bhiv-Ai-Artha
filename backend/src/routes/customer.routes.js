import express from 'express';
import { body } from 'express-validator';
import { customerController } from '../controllers/party.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate, auditLogger } from '../middleware/security.js';
import { cacheMiddleware } from '../middleware/cache.js';

const router = express.Router();

const commonValidation = [
  body('email').optional({ values: 'falsy' }).isEmail().withMessage('Valid email required'),
  body('gstin').optional({ values: 'falsy' })
    .matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/)
    .withMessage('Valid GSTIN required'),
  body('paymentTermsDays').optional({ values: 'falsy' })
    .isInt({ min: 0 })
    .withMessage('paymentTermsDays must be a non-negative integer'),
  body('creditLimit').optional({ values: 'falsy' })
    .isNumeric()
    .withMessage('creditLimit must be numeric'),
];

// Create requires a name; update is a partial document so name is optional
// but must be non-empty when supplied.
const createValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  ...commonValidation,
];

const updateValidation = [
  body('name').optional({ values: 'falsy' }).trim().notEmpty().withMessage('Name cannot be empty'),
  ...commonValidation,
];

// All routes require authentication
router.use(protect);

router
  .route('/totals')
  .get(cacheMiddleware(60), customerController.totals);

router
  .route('/')
  .get(cacheMiddleware(120), customerController.list)
  .post(
    authorize('accountant', 'admin'),
    createValidation,
    validate,
    auditLogger('customer.created', 'Customer'),
    customerController.create
  );

router
  .route('/:id')
  .get(cacheMiddleware(300), customerController.getById)
  .put(
    authorize('accountant', 'admin'),
    updateValidation,
    validate,
    auditLogger('customer.updated', 'Customer'),
    customerController.update
  );

router
  .route('/:id/summary')
  .get(cacheMiddleware(60), customerController.summary);

// Parties are deactivated, never deleted — history must stay attributable.
router
  .route('/:id/deactivate')
  .post(
    authorize('admin'),
    auditLogger('customer.deactivated', 'Customer'),
    customerController.deactivate
  );

export default router;
