import express from "express";

import {
  getAuditLogs,
  getAuditSummary,
  getAuditFilters,
  getAuditLogById,
  exportAuditLogs,
} from "../controllers/auditController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// ==========================================
// AUTHENTICATION AND AUTHORIZATION
// ==========================================

// Require a valid authentication token
router.use(protect);

// Restrict access to administrators
router.use(authorize("admin"));

// Prevent caching of sensitive audit records
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// ==========================================
// AUDIT LOG ROUTES
// ==========================================

// Retrieve paginated audit logs
router.get("/", getAuditLogs);

// Retrieve audit statistics
router.get("/summary", getAuditSummary);

// Retrieve available filter options
router.get("/filters", getAuditFilters);

// Prepare and audit CSV export
router.post("/export", exportAuditLogs);

// Retrieve an individual audit record
router.get("/:id", getAuditLogById);

// ==========================================
// EXPORT ROUTER
// ==========================================

export default router;