import settlementService from '../services/settlement.service.js';
import logger from '../config/logger.js';

/**
 * Settlement controllers — thin HTTP wrappers around settlementService.
 * Validation errors carry statusCode (400/404) and are echoed as-is;
 * anything else is a 500.
 */
const sendError = (res, error) => {
  const status = error.statusCode || 500;
  if (status >= 500) logger.error('Settlement error:', error);
  res.status(status).json({ success: false, message: error.message });
};

// @desc    Create and apply a settlement batch
// @route   POST /api/v1/banking/settlements
// @access  Private (admin, accountant)
export const createSettlement = async (req, res) => {
  try {
    const { settlementType, invoiceIds, amounts, paymentMethod, reference, notes } = req.body;
    const settlement = await settlementService.createSettlement({
      type: settlementType,
      invoiceIds,
      amounts,
      paymentMethod,
      reference,
      notes,
      userId: req.user._id,
    });
    res.status(201).json({ success: true, data: settlement });
  } catch (error) {
    sendError(res, error);
  }
};

// @desc    List settlements
// @route   GET /api/v1/banking/settlements
// @access  Private (admin, accountant, viewer)
export const getSettlements = async (req, res) => {
  try {
    const { settlementType, status, page, limit } = req.query;
    const result = await settlementService.getSettlements({ settlementType, status, page, limit });
    res.json({ success: true, data: result.settlements, pagination: result.pagination });
  } catch (error) {
    sendError(res, error);
  }
};

// @desc    Get one settlement
// @route   GET /api/v1/banking/settlements/:id
// @access  Private (admin, accountant, viewer)
export const getSettlement = async (req, res) => {
  try {
    const settlement = await settlementService.getSettlement(req.params.id);
    res.json({ success: true, data: settlement });
  } catch (error) {
    sendError(res, error);
  }
};
