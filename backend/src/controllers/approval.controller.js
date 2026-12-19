import approvalService from '../services/approval.service.js';
import logger from '../config/logger.js';

function handleError(res, error, label) {
  const status = error.status || 400;
  if (status >= 500) logger.error(`${label} error:`, error);
  return res.status(status).json({
    success: false,
    message: error.message,
  });
}

// @desc    Create an approval request
// @route   POST /api/v1/approvals
// @access  Private (admin, accountant, ceo, co_founder; MITRA via its host)
export const createApproval = async (req, res) => {
  try {
    // viaAgent marks a request raised by MITRA acting under this host user.
    // The flag only ever adds restriction (the host is then blocked from
    // approving), so a client-supplied value cannot escalate privilege.
    const agentContext = {
      viaAgent: req.body?.viaAgent === true,
      agentCapability: req.body?.agentCapability || '',
    };
    const doc = await approvalService.createRequest(req.body, req.user, agentContext);
    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    return handleError(res, error, 'Create approval');
  }
};

// @desc    List approval requests
// @route   GET /api/v1/approvals
// @access  Private
export const getApprovals = async (req, res) => {
  try {
    const result = await approvalService.listRequests(
      {
        status: req.query.status,
        subjectType: req.query.subjectType,
        subjectRef: req.query.subjectRef,
        pendingForRole: req.query.pendingForRole,
      },
      { page: req.query.page, limit: req.query.limit },
    );
    res.json({
      success: true,
      data: result.items,
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  } catch (error) {
    return handleError(res, error, 'List approvals');
  }
};

// @desc    Get a single approval request
// @route   GET /api/v1/approvals/:id
// @access  Private
export const getApproval = async (req, res) => {
  try {
    const doc = await approvalService.getRequest(req.params.id);
    res.json({ success: true, data: doc });
  } catch (error) {
    return handleError(res, error, 'Get approval');
  }
};

// @desc    Approve the current step
// @route   POST /api/v1/approvals/:id/approve
// @access  Private (step role or admin)
export const approveApproval = async (req, res) => {
  try {
    const doc = await approvalService.approveRequest(
      req.params.id,
      req.user,
      req.body?.comment,
    );
    res.json({ success: true, data: doc });
  } catch (error) {
    return handleError(res, error, 'Approve request');
  }
};

// @desc    Reject the current step (terminates the request)
// @route   POST /api/v1/approvals/:id/reject
// @access  Private (step role or admin)
export const rejectApproval = async (req, res) => {
  try {
    const doc = await approvalService.rejectRequest(
      req.params.id,
      req.user,
      req.body?.reason,
    );
    res.json({ success: true, data: doc });
  } catch (error) {
    return handleError(res, error, 'Reject request');
  }
};

// @desc    Cancel a pending request (initiator or admin)
// @route   POST /api/v1/approvals/:id/cancel
// @access  Private
export const cancelApproval = async (req, res) => {
  try {
    const doc = await approvalService.cancelRequest(req.params.id, req.user);
    res.json({ success: true, data: doc });
  } catch (error) {
    return handleError(res, error, 'Cancel request');
  }
};
