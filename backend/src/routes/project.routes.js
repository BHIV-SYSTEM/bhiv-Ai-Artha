import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { auditLogger } from '../middleware/security.js';
import {
  createProject,
  getProjects,
  getProjectById,
  updateProject,
  tagProjectDocument,
  untagProjectDocument,
  getProjectCosts,
  getProjectInvestment,
} from '../controllers/project.controller.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .get(authorize('admin', 'accountant', 'viewer'), getProjects)
  .post(authorize('admin', 'accountant'), auditLogger('project_created', 'Project'), createProject);

router.route('/:id')
  .get(authorize('admin', 'accountant', 'viewer'), getProjectById)
  .put(authorize('admin', 'accountant'), auditLogger('project_updated', 'Project'), updateProject);

router.route('/:id/tag')
  .post(authorize('admin', 'accountant'), auditLogger('project_document_tagged', 'Project'), tagProjectDocument);

router.route('/:id/untag')
  .post(authorize('admin', 'accountant'), auditLogger('project_document_untagged', 'Project'), untagProjectDocument);

router.route('/:id/costs')
  .get(authorize('admin', 'accountant', 'viewer'), getProjectCosts);

router.route('/:id/investment')
  .get(authorize('admin', 'accountant', 'viewer'), getProjectInvestment);

export default router;
