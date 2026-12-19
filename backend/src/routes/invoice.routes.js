import express from 'express';
import { body } from 'express-validator';
import {
  createInvoice,
  getInvoices,
  getInvoice,
  getSharedInvoice,
  getSharedInvoices,
  updateInvoice,
  sendInvoice,
  recordPayment,
  cancelInvoice,
  getInvoiceStats,
  downloadInvoicePDF,
  postPurchaseBill,
  getPayablesAging,
  getPayablesSchedule,
} from '../controllers/invoice.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate, auditLogger } from '../middleware/security.js';
import { cacheMiddleware } from '../middleware/cache.js';

const router = express.Router();

// Validation rules with support for both items and lines
const invoiceValidation = [
  body('customerName').custom((value, { req }) => {
    // Purchase bills carry vendorName instead; the service enforces that.
    if (req.body.type === 'purchase') {
      if (value || req.body.vendorName) return true;
      return Promise.reject(new Error('Vendor name is required for a purchase bill'));
    }
    return String(value || '').trim().length > 0
      || Promise.reject(new Error('Customer name is required'));
  }),
  body('customerEmail').custom((value, { req }) => {
    // Purchase bills are addressed to a vendor, so the customer email rule
    // does not apply; when one is supplied it must still be a valid address.
    if (req.body.type === 'purchase') {
      if (!value) return true;
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))
        || Promise.reject(new Error('Valid email required'));
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''))
      || Promise.reject(new Error('Valid email required'));
  }),
  body('invoiceDate').custom((value, { req }) => {
    // Purchase bills default their dates server-side.
    if (req.body.type === 'purchase' && !value) return true;
    return !isNaN(Date.parse(value));
  }).withMessage('Valid invoice date required'),
  body('dueDate').custom((value, { req }) => {
    if (req.body.type === 'purchase' && !value) return true;
    return !isNaN(Date.parse(value));
  }).withMessage('Valid due date required'),
  body().custom((value, { req }) => {
    const hasItems = req.body.items && Array.isArray(req.body.items) && req.body.items.length > 0;
    const hasLines = req.body.lines && Array.isArray(req.body.lines) && req.body.lines.length > 0;
    
    if (!hasItems && !hasLines) {
      throw new Error('At least 1 line item required');
    }
    return true;
  }),
];

const paymentValidation = [
  body('amount').isNumeric().withMessage('Payment amount is required'),
  body('paymentMethod')
    .isIn(['cash', 'bank_transfer', 'check', 'card', 'upi', 'other'])
    .withMessage('Valid payment method required'),
];

// All routes require authentication
router.use(protect);

// Routes
router.route('/stats').get(cacheMiddleware(900), getInvoiceStats);

// Accounts payable views — literal paths, registered before /:id so
// 'payables' can never be captured as an invoice id.
router.route('/payables/aging').get(cacheMiddleware(300), getPayablesAging);
router.route('/payables/schedule').get(cacheMiddleware(300), getPayablesSchedule);

router.route('/shared').get(getSharedInvoices);
router.route('/:id/shared').get(getSharedInvoice);

router
  .route('/')
  .get(cacheMiddleware(300), getInvoices)
  .post(
    authorize('accountant', 'admin'),
    invoiceValidation,
    validate,
    auditLogger('invoice.created', 'Invoice'),
    createInvoice
  );

router
  .route('/:id')
  .get(cacheMiddleware(600), getInvoice)
  .put(
    authorize('accountant', 'admin'),
    validate,
    auditLogger('invoice.updated', 'Invoice'),
    updateInvoice
  );

router
  .route('/:id/send')
  .post(
    authorize('accountant', 'admin'),
    auditLogger('invoice.sent', 'Invoice'),
    sendInvoice
  );

// Purchase bills post to the ledger (sales invoices use /send instead).
router
  .route('/:id/post')
  .post(
    authorize('accountant', 'admin'),
    auditLogger('purchase_bill.posted', 'Invoice'),
    postPurchaseBill
  );

router
  .route('/:id/payment')
  .post(
    authorize('accountant', 'admin'),
    paymentValidation,
    validate,
    auditLogger('invoice.payment_recorded', 'Invoice'),
    recordPayment
  );

router
  .route('/:id/cancel')
  .post(
    authorize('accountant', 'admin'),
    auditLogger('invoice.cancelled', 'Invoice'),
    cancelInvoice
  );

router
  .route('/:id/pdf')
  .get(downloadInvoicePDF);

export default router;