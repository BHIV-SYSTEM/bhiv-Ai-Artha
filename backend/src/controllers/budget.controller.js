import budgetService from '../services/budget.service.js';
import logger from '../config/logger.js';

// Budgets are planning estimates — reads for all roles, writes admin/accountant
// (enforced by `authorize` on the routes).

export const createBudget = async (req, res) => {
  try {
    const budget = await budgetService.createBudget(req.body, req.user._id);
    res.status(201).json({ success: true, data: budget });
  } catch (error) {
    logger.error('Create budget error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getBudgets = async (req, res) => {
  try {
    const result = await budgetService.getBudgets({ status: req.query.status, scope: req.query.scope });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('Get budgets error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getBudgetById = async (req, res) => {
  try {
    const budget = await budgetService.getBudgetById(req.params.id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }
    res.json({ success: true, data: budget });
  } catch (error) {
    logger.error('Get budget error:', error);
    res.status(404).json({ success: false, message: error.message });
  }
};

export const updateBudget = async (req, res) => {
  try {
    const budget = await budgetService.updateBudget(req.params.id, req.body);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }
    res.json({ success: true, data: budget });
  } catch (error) {
    logger.error('Update budget error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getBudgetVariance = async (req, res) => {
  try {
    const variance = await budgetService.getVariance(req.params.id);
    if (!variance) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }
    res.json({ success: true, data: variance });
  } catch (error) {
    logger.error('Get budget variance error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
