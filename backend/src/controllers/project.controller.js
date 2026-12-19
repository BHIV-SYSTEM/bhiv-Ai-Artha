import projectService from '../services/project.service.js';
import logger from '../config/logger.js';

// Projects are costing/analysis records — reads for all roles, writes
// admin/accountant (enforced by `authorize` on the routes).

export const createProject = async (req, res) => {
  try {
    const project = await projectService.createProject(req.body, req.user._id);
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    logger.error('Create project error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getProjects = async (req, res) => {
  try {
    const result = await projectService.getProjects({ status: req.query.status });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('Get projects error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProjectById = async (req, res) => {
  try {
    const project = await projectService.getProjectById(req.params.id);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    res.json({ success: true, data: project });
  } catch (error) {
    logger.error('Get project error:', error);
    res.status(404).json({ success: false, message: error.message });
  }
};

export const updateProject = async (req, res) => {
  try {
    const project = await projectService.updateProject(req.params.id, req.body);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    res.json({ success: true, data: project });
  } catch (error) {
    logger.error('Update project error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

export const tagProjectDocument = async (req, res) => {
  try {
    const { sourceType, sourceId } = req.body;
    if (!sourceType || !sourceId) {
      return res.status(400).json({ success: false, message: 'sourceType and sourceId are required' });
    }
    const result = await projectService.tagDocument(req.params.id, sourceType, sourceId);
    res.json({ success: true, data: result });
  } catch (error) {
    // 'Project not found' / 'Invoice not found' → 404; bad sourceType → 400.
    const notFound = /not found$/i.test(error.message || '');
    logger.error('Tag project document error:', error);
    res.status(notFound ? 404 : 400).json({ success: false, message: error.message });
  }
};

export const untagProjectDocument = async (req, res) => {
  try {
    const { sourceType, sourceId } = req.body;
    if (!sourceType || !sourceId) {
      return res.status(400).json({ success: false, message: 'sourceType and sourceId are required' });
    }
    const result = await projectService.untagDocument(req.params.id, sourceType, sourceId);
    res.json({ success: true, data: result });
  } catch (error) {
    const notFound = /not found$/i.test(error.message || '');
    logger.error('Untag project document error:', error);
    res.status(notFound ? 404 : 400).json({ success: false, message: error.message });
  }
};

export const getProjectCosts = async (req, res) => {
  try {
    const costs = await projectService.getCosts(req.params.id);
    if (!costs) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    res.json({ success: true, data: costs });
  } catch (error) {
    logger.error('Get project costs error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProjectInvestment = async (req, res) => {
  try {
    const analysis = await projectService.getInvestmentAnalysis(req.params.id, {
      discountRate: req.query.discountRate,
      collectionDelayDays: req.query.collectionDelayDays,
    });
    if (!analysis) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    res.json({ success: true, data: analysis });
  } catch (error) {
    logger.error('Get project investment error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
