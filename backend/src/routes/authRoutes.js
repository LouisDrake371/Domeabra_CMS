
import express from "express";

import {
  registerUser,
  loginUser,
  changePassword,
} from "../controllers/authController.js";

import {
  protect,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// ==========================================
// PREVENT AUTHENTICATION RESPONSE CACHING
// ==========================================

router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// ==========================================
// AUTHENTICATION TEST ROUTE
// ==========================================

router.get("/test", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Authentication routes are working.",
  });
});

// ==========================================
// PUBLIC AUTHENTICATION ROUTES
// ==========================================

// Register new user
router.post("/register", registerUser);

// Login existing user
router.post("/login", loginUser);

// ==========================================
// PROTECTED AUTHENTICATION ROUTES
// ==========================================

// Change authenticated user's password
router.patch(
  "/change-password",
  protect,
  changePassword
);

// ==========================================
// EXPORT ROUTER
// ==========================================

export default router;
