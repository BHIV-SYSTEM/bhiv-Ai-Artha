import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import ApprovalRequest from '../models/ApprovalRequest.js';
import auditService from './audit.service.js';
import logger from '../config/logger.js';

/**
 * Generic multi-step approval workflow (CA -> CEO -> co-founder).
 *
 * Integrity rules enforced here:
 *  1. Segregation of duties: the initiating user can never approve (or
 *     reject) their own request.
 *  2. MITRA self-approval guard: requests raised by MITRA carry
 *     `initiatedBy.viaAgent = true`. The host user under whose authority the
 *     agent acted is blocked from approving that request, so MITRA can never
 *     approve its own action by acting through its host.
 *  3. Step ownership: only a user holding the step's role may act on it.
 *     `admin` may act on any step but the step is flagged `override`.
 *  4. Sequential: steps are acted on in order; a rejection terminates the
 *     whole request (`status: 'rejected'`).
 *  5. Approvals never mutate the subject document. Downstream services read
 *     `status === 'approved'` before acting; ARTHA remains the only ledger.
 */

const DEFAULT_CHAIN = ['accountant', 'ceo', 'co_founder'];
const ALLOWED_CHAIN_ROLES = ['admin', 'accountant', 'ceo', 'co_founder'];

class ApprovalService {
  /**
   * Create a new approval request.
   * @param {object} input - { subjectType, subjectId?, subjectRef?, title,
   *   description?, amount?, currency?, metadata?, chain? }
   * @param {object} user - initiating user (req.user)
   * @param {object} [agentContext] - { viaAgent, agentCapability } set when
   *   MITRA raises the request through executeCapability().
   */
  async createRequest(input, user, agentContext = {}) {
    const {
      subjectType,
      subjectId,
      subjectRef,
      title,
      description = '',
      amount = '',
      currency = 'INR',
      metadata = {},
      chain,
    } = input;

    if (!title || !String(title).trim()) {
      throw this._err(400, 'title is required');
    }
    if (!subjectType) {
      throw this._err(400, 'subjectType is required');
    }

    const chainRoles = this._normalizeChain(chain);
    const steps = chainRoles.map((role, i) => ({
      seq: i,
      role,
      status: 'pending',
    }));

    const requestNumber = await this._nextRequestNumber();

    const doc = await ApprovalRequest.create({
      requestNumber,
      subjectType,
      subjectId: subjectId
        ? new mongoose.Types.ObjectId(String(subjectId))
        : null,
      subjectRef: subjectRef || '',
      title: String(title).trim(),
      description,
      amount: amount === null || amount === undefined ? '' : String(amount),
      currency,
      metadata,
      status: 'pending',
      chain: steps,
      currentStep: 0,
      initiatedBy: {
        userId: user._id,
        role: user.role || '',
        viaAgent: !!agentContext.viaAgent,
        agentCapability: agentContext.agentCapability || '',
      },
      createdBy: user._id,
    });

    await auditService.recordEvent({
      eventType: 'USER_ACTION',
      entityType: 'ApprovalRequest',
      entityId: doc._id,
      traceId: randomUUID(),
      userId: user._id,
      details: {
        action: 'approval.requested',
        requestNumber: doc.requestNumber,
        subjectType: doc.subjectType,
        subjectRef: doc.subjectRef,
        amount: doc.amount,
        chain: chainRoles,
        viaAgent: !!agentContext.viaAgent,
        agentCapability: agentContext.agentCapability || '',
      },
    });

    logger.info(
      `Approval request created: ${doc.requestNumber} (chain: ${chainRoles.join(' -> ')}${agentContext.viaAgent ? ', via MITRA' : ''})`,
    );
    return doc;
  }

  /**
   * Approve the current step of a request.
   */
  async approveRequest(requestId, user, comment = '') {
    const doc = await this._load(requestId);

    if (doc.status !== 'pending') {
      throw this._err(409, `Request is already ${doc.status}`);
    }

    this._assertNotSelfApprover(doc, user);

    const step = doc.chain[doc.currentStep];
    if (!step) {
      throw this._err(409, 'Request has no pending step');
    }

    const override = !this._matchesRole(user, step.role);
    if (override && (user.role || '') !== 'admin') {
      throw this._err(
        403,
        `Step ${step.seq + 1} requires role '${step.role}'; your role '${user.role}' may not approve it`,
      );
    }

    step.status = 'approved';
    step.approver = user._id;
    step.approverRole = user.role || '';
    step.comment = comment || '';
    step.override = override;
    step.actedAt = new Date();

    const isLast = doc.currentStep >= doc.chain.length - 1;
    if (isLast) {
      doc.status = 'approved';
      doc.decidedAt = new Date();
    } else {
      doc.currentStep += 1;
    }

    await doc.save();

    await auditService.recordEvent({
      eventType: 'APPROVAL',
      entityType: 'ApprovalRequest',
      entityId: doc._id,
      traceId: randomUUID(),
      userId: user._id,
      details: {
        requestNumber: doc.requestNumber,
        step: step.seq,
        stepRole: step.role,
        override,
        final: isLast,
        status: doc.status,
        viaAgent: !!doc.initiatedBy.viaAgent,
      },
    });

    logger.info(
      `Approval ${doc.requestNumber}: step ${step.seq} (${step.role}) approved by ${user.role}${override ? ' [override]' : ''}${isLast ? ' -> REQUEST APPROVED' : ''}`,
    );
    return doc;
  }

  /**
   * Reject the current step; the whole request terminates as rejected.
   */
  async rejectRequest(requestId, user, reason = '') {
    const doc = await this._load(requestId);

    if (doc.status !== 'pending') {
      throw this._err(409, `Request is already ${doc.status}`);
    }

    this._assertNotSelfApprover(doc, user);

    const step = doc.chain[doc.currentStep];
    if (!step) {
      throw this._err(409, 'Request has no pending step');
    }

    const override = !this._matchesRole(user, step.role);
    if (override && (user.role || '') !== 'admin') {
      throw this._err(
        403,
        `Step ${step.seq + 1} requires role '${step.role}'; your role '${user.role}' may not reject it`,
      );
    }

    step.status = 'rejected';
    step.approver = user._id;
    step.approverRole = user.role || '';
    step.comment = reason || '';
    step.override = override;
    step.actedAt = new Date();

    doc.status = 'rejected';
    doc.decidedAt = new Date();

    await doc.save();

    await auditService.recordEvent({
      eventType: 'REJECTION',
      entityType: 'ApprovalRequest',
      entityId: doc._id,
      traceId: randomUUID(),
      userId: user._id,
      details: {
        requestNumber: doc.requestNumber,
        step: step.seq,
        stepRole: step.role,
        override,
        reason: reason || '',
        status: doc.status,
        viaAgent: !!doc.initiatedBy.viaAgent,
      },
    });

    logger.info(
      `Approval ${doc.requestNumber}: rejected at step ${step.seq} (${step.role}) by ${user.role}`,
    );
    return doc;
  }

  /**
   * Cancel a pending request (initiator or admin only).
   */
  async cancelRequest(requestId, user) {
    const doc = await this._load(requestId);

    if (doc.status !== 'pending') {
      throw this._err(409, `Request is already ${doc.status}`);
    }

    const isInitiator = String(doc.initiatedBy.userId) === String(user._id);
    if (!isInitiator && (user.role || '') !== 'admin') {
      throw this._err(403, 'Only the initiator or an admin may cancel a pending request');
    }

    doc.status = 'cancelled';
    doc.decidedAt = new Date();
    await doc.save();

    await auditService.recordEvent({
      eventType: 'USER_ACTION',
      entityType: 'ApprovalRequest',
      entityId: doc._id,
      traceId: randomUUID(),
      userId: user._id,
      details: {
        action: 'approval.cancelled',
        requestNumber: doc.requestNumber,
        status: doc.status,
        viaAgent: !!doc.initiatedBy.viaAgent,
      },
    });

    return doc;
  }

  async getRequest(requestId) {
    return this._load(requestId);
  }

  /**
   * List requests with optional filters.
   * @param {object} filters - { status, subjectType, subjectRef, pendingForRole }
   */
  async listRequests(filters = {}, pagination = {}) {
    const query = {};
    if (filters.status) query.status = filters.status;
    if (filters.subjectType) query.subjectType = filters.subjectType;
    if (filters.subjectRef) query.subjectRef = filters.subjectRef;
    if (filters.pendingForRole) {
      query.status = 'pending';
      query.chain = {
        $elemMatch: { role: filters.pendingForRole, status: 'pending' },
      };
    }

    const page = Math.max(1, parseInt(pagination.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(pagination.limit, 10) || 20));

    const [items, total] = await Promise.all([
      ApprovalRequest.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ApprovalRequest.countDocuments(query),
    ]);

    return { items, total, page, limit };
  }

  // ── internals ────────────────────────────────────────────────────────

  async _load(requestId) {
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      throw this._err(404, 'Approval request not found');
    }
    const doc = await ApprovalRequest.findById(requestId);
    if (!doc) {
      throw this._err(404, 'Approval request not found');
    }
    return doc;
  }

  /**
   * Segregation of duties + MITRA self-approval guard.
   *  - No one may act on a request they initiated.
   *  - No host user may act on a request MITRA raised under their authority
   *    (viaAgent), even if a chain step happens to match their role.
   */
  _assertNotSelfApprover(doc, user) {
    const initiatorId = String(doc.initiatedBy.userId);
    const actorId = String(user._id);

    if (initiatorId === actorId) {
      if (doc.initiatedBy.viaAgent) {
        throw this._err(
          403,
          'MITRA self-approval blocked: this request was raised by MITRA acting under your authority. A different user must approve it.',
        );
      }
      throw this._err(
        403,
        'Self-approval blocked: you cannot approve or reject a request you initiated',
      );
    }
  }

  _matchesRole(user, stepRole) {
    const roles = user.roles && user.roles.length ? user.roles : [user.role];
    if (roles.includes(stepRole)) return true;
    // A sub-admin is the client company's admin (same expansion as authorize()).
    if (roles.includes('sub_admin') && stepRole === 'admin') return true;
    return user.role === stepRole;
  }

  _normalizeChain(chain) {
    if (chain === undefined || chain === null) return [...DEFAULT_CHAIN];
    if (!Array.isArray(chain) || chain.length === 0) {
      throw this._err(400, 'chain must be a non-empty array of roles');
    }
    const normalized = chain.map((r) => String(r).trim().toLowerCase());
    for (const role of normalized) {
      if (!ALLOWED_CHAIN_ROLES.includes(role)) {
        throw this._err(
          400,
          `Invalid chain role '${role}'. Allowed: ${ALLOWED_CHAIN_ROLES.join(', ')}`,
        );
      }
    }
    if (new Set(normalized).size !== normalized.length) {
      throw this._err(400, 'chain roles must be unique');
    }
    return normalized;
  }

  async _nextRequestNumber() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const { default: Counter } = await import('../models/Counter.js');
    const { getScope } = await import('../utils/companyScope.js');
    const scope = getScope();
    const wsKey = scope && scope.workspace ? String(scope.workspace) : null;
    const seq = wsKey
      ? await Counter.getNextSequence('approval-request', { ws: wsKey, date }, { date })
      : await Counter.getNextSequence('approval-request', { date }, { date });
    return `APR-${date}-${String(seq).padStart(4, '0')}`;
  }

  _err(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
  }
}

export { DEFAULT_CHAIN, ALLOWED_CHAIN_ROLES };
export default new ApprovalService();
