import auditService from '../services/audit.service.js';

// Audit endpoints are workspace-scoped via the companyScope plugin on
// AuditEvent (entity trail, summary, export return only this tenant's
// events). Only the chain *verification* is platform-global: the hash chain
// spans all workspaces, so it runs workspace-less (audit.service).
// `authorize('admin')` expands sub_admin into 'admin' for route access;
// these handlers therefore also check the RAW role where super-admin
// semantics are required.
function requireSuperAdmin(req, res) {
  if (req.user?.role !== 'admin') {
    res.status(403).json({
      success: false,
      message: 'Only the super admin can access platform-wide audit data',
    });
    return false;
  }
  return true;
}

class AuditController {
  async getEntityAuditTrail(req, res) {
    try {
      const { entityType, entityId } = req.params;
      const result = await auditService.getEntityAuditTrail(entityType, entityId, {
        limit: parseInt(req.query.limit) || 50,
        offset: parseInt(req.query.offset) || 0,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async getAuditSummary(req, res) {
    try {
      if (!requireSuperAdmin(req, res)) return;
      const summary = await auditService.getAuditSummary(req.query);
      res.json({ success: true, data: summary });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async verifyAuditChain(req, res) {
    try {
      const result = await auditService.verifyChain();
      res.json({ success: true, data: result });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async exportAuditTrail(req, res) {
    try {
      if (!requireSuperAdmin(req, res)) return;
      // Whitelist filters: stray query params (cache-busters, format flags)
      // must not leak into the Mongo filter — an unknown field would silently
      // match nothing and empty the export.
      const { startDate, endDate, category, eventType, entityType } = req.query;
      const filters = {};
      if (startDate || endDate) {
        filters.createdAt = {};
        if (startDate) filters.createdAt.$gte = new Date(startDate);
        if (endDate) filters.createdAt.$lte = new Date(endDate);
      }
      if (category) filters.category = category;
      if (eventType) filters.eventType = eventType;
      if (entityType) filters.entityType = entityType;
      const events = await auditService.exportAuditTrail(filters);
      res.json({ success: true, data: events });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}

export default new AuditController();
