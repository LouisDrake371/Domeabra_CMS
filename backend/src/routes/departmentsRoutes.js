
import express from "express";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import {
  getDepartments,
  getDepartmentsSummary,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  updateDepartmentStatus,
  assignDepartmentLeader,
  getDepartmentMembers,
  getEligibleMembers,
  addDepartmentMember,
  removeDepartmentMember,
  transferDepartmentMember,
} from "../controllers/departmentsController.js";

const router = express.Router();

// =====================================================
// DOMEABRA - DEPARTMENTS MANAGEMENT ROUTES
// =====================================================


// ==================== ROLE GROUPS ====================

const ALL_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

const MANAGEMENT_ROLES = [
  "admin",
  "pastor",
];

const MEMBERSHIP_ROLES = [
  "admin",
  "pastor",
  "secretary",
];


// ==================== CACHE PROTECTION ====================

router.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );

  res.setHeader(
    "Pragma",
    "no-cache"
  );

  res.setHeader(
    "Expires",
    "0"
  );

  next();
});


// ==================== AUTHENTICATION ====================

// All department endpoints require a valid
// authenticated and active user session.

router.use(protect);


// ==================== DEPARTMENT READ ROUTES ====================

// GET /api/departments
// Retrieve departments with search,
// filtering and pagination.

router.get(
  "/",
  authorize(...ALL_ROLES),
  getDepartments
);


// GET /api/departments/summary
// Retrieve department statistics.

router.get(
  "/summary",
  authorize(...ALL_ROLES),
  getDepartmentsSummary
);


// ==================== CREATE DEPARTMENT ====================

// POST /api/departments
// Create a new department.
// Administrator and Pastor only.

router.post(
  "/",
  authorize(...MANAGEMENT_ROLES),
  createDepartment
);


// ==================== DEPARTMENT MEMBERS ====================

// GET /api/departments/:id/members
// Retrieve enrolled department members.

router.get(
  "/:id/members",
  authorize(...ALL_ROLES),
  getDepartmentMembers
);


// GET /api/departments/:id/eligible-members
// Retrieve active members who are not
// already enrolled in the department.

router.get(
  "/:id/eligible-members",
  authorize(...MEMBERSHIP_ROLES),
  getEligibleMembers
);


// POST /api/departments/:id/members
// Enroll a church member in a department.

router.post(
  "/:id/members",
  authorize(...MEMBERSHIP_ROLES),
  addDepartmentMember
);


// DELETE /api/departments/:id/members/:memberId
// Remove a member's department enrollment.
// This does not delete the church member.

router.delete(
  "/:id/members/:memberId",
  authorize(...MEMBERSHIP_ROLES),
  removeDepartmentMember
);


// ==================== MEMBERSHIP TRANSFER ====================

// POST /api/departments/:id/transfer
// Transfer a member from the source
// department to a target department.

router.post(
  "/:id/transfer",
  authorize(...MEMBERSHIP_ROLES),
  transferDepartmentMember
);


// ==================== DEPARTMENT LEADERSHIP ====================

// PATCH /api/departments/:id/leader
// Assign, replace or remove a department leader.

router.patch(
  "/:id/leader",
  authorize(...MANAGEMENT_ROLES),
  assignDepartmentLeader
);


// ==================== DEPARTMENT STATUS ====================

// PATCH /api/departments/:id/status
// Activate or deactivate a department.
// Administrator only.

router.patch(
  "/:id/status",
  authorize("admin"),
  updateDepartmentStatus
);


// ==================== UPDATE DEPARTMENT ====================

// PATCH /api/departments/:id
// Update department name and description.

router.patch(
  "/:id",
  authorize(...MANAGEMENT_ROLES),
  updateDepartment
);


// ==================== INDIVIDUAL DEPARTMENT ====================

// GET /api/departments/:id
// Retrieve a specific department.
//
// Keep this route after /summary to prevent
// "summary" from being interpreted as an ID.

router.get(
  "/:id",
  authorize(...ALL_ROLES),
  getDepartmentById
);


// ==================== EXPORT ROUTER ====================

export default router;
