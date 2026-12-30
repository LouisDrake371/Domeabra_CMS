import express from "express";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import {
  getUsers,
  getUsersSummary,
  getUserById,
  createUser,
  updateUser,
  updateUserRole,
  updateUserStatus,
  resetUserPassword,
} from "../controllers/usersController.js";

const router = express.Router();

// ==========================================
// PREVENT CACHING OF SENSITIVE ACCOUNT DATA
// ==========================================

router.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );

  res.setHeader("Pragma", "no-cache");

  res.setHeader("Expires", "0");

  next();
});

// ==========================================
// AUTHENTICATION AND AUTHORIZATION
// ==========================================

// All User Management endpoints require
// a valid authenticated session.

router.use(protect);

// Only Administrators can access
// User Management endpoints.

router.use(authorize("admin"));

// ==========================================
// USER MANAGEMENT READ ROUTES
// ==========================================

// GET /api/users
// Retrieve paginated user accounts.

router.get("/", getUsers);

// GET /api/users/summary
// Retrieve user account statistics.

router.get("/summary", getUsersSummary);

// GET /api/users/:id
// Retrieve an individual user account.

router.get("/:id", getUserById);

// ==========================================
// CREATE USER ACCOUNT
// ==========================================

// POST /api/users
// Create a new system account.

router.post("/", createUser);

// ==========================================
// UPDATE USER INFORMATION
// ==========================================

// PATCH /api/users/:id
// Update full name and email address.

router.patch("/:id", updateUser);

// ==========================================
// UPDATE USER ROLE
// ==========================================

// PATCH /api/users/:id/role
// Change user permissions.

router.patch("/:id/role", updateUserRole);

// ==========================================
// UPDATE ACCOUNT STATUS
// ==========================================

// PATCH /api/users/:id/status
// Activate or deactivate an account.

router.patch("/:id/status", updateUserStatus);

// ==========================================
// ADMINISTRATIVE PASSWORD RESET
// ==========================================

// PATCH /api/users/:id/reset-password
// Reset password and enforce password change.

router.patch(
  "/:id/reset-password",
  resetUserPassword
);

// ==========================================
// EXPORT ROUTER
// ==========================================

export default router;