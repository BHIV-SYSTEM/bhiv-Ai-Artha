import logger from '../config/logger.js';
import { customerService, vendorService } from '../services/party.service.js';

/**
 * Thin controllers shared by the customer and vendor masters.
 * Response envelope matches the rest of the codebase: { success, data }.
 */
function makeController(service, kind) {
  const label = `${kind} master`;

  return {
    create: async (req, res) => {
      try {
        const doc = await service.create(req.body, req.user);
        res.status(201).json({ success: true, data: doc });
      } catch (error) {
        logger.error(`Create ${label} error:`, error);
        res.status(400).json({ success: false, message: error.message });
      }
    },

    list: async (req, res) => {
      try {
        const { page, limit, search, status, sort } = req.query;
        const result = await service.list({
          page: parseInt(page, 10) || 1,
          limit: parseInt(limit, 10) || 20,
          search,
          status,
          sort,
        });
        res.json({ success: true, ...result });
      } catch (error) {
        logger.error(`List ${label} error:`, error);
        res.status(500).json({ success: false, message: error.message });
      }
    },

    getById: async (req, res) => {
      try {
        const doc = await service.getById(req.params.id);
        res.json({ success: true, data: doc });
      } catch (error) {
        logger.error(`Get ${label} error:`, error);
        res.status(404).json({ success: false, message: error.message });
      }
    },

    update: async (req, res) => {
      try {
        const doc = await service.update(req.params.id, req.body);
        res.json({ success: true, data: doc });
      } catch (error) {
        logger.error(`Update ${label} error:`, error);
        res.status(400).json({ success: false, message: error.message });
      }
    },

    deactivate: async (req, res) => {
      try {
        const doc = await service.deactivate(req.params.id);
        res.json({ success: true, data: doc, message: `${kind} deactivated` });
      } catch (error) {
        logger.error(`Deactivate ${label} error:`, error);
        res.status(400).json({ success: false, message: error.message });
      }
    },

    summary: async (req, res) => {
      try {
        const summary = await service.getSummary(req.params.id);
        res.json({ success: true, data: summary });
      } catch (error) {
        logger.error(`Summarise ${label} error:`, error);
        res.status(404).json({ success: false, message: error.message });
      }
    },

    totals: async (_req, res) => {
      try {
        const totals = await service.getTotals();
        res.json({ success: true, data: totals });
      } catch (error) {
        logger.error(`Total ${label} error:`, error);
        res.status(500).json({ success: false, message: error.message });
      }
    },
  };
}

export const customerController = makeController(customerService, 'customer');
export const vendorController = makeController(vendorService, 'vendor');

export default { customerController, vendorController };
