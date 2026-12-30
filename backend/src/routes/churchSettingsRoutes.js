import express from "express";

import {
  getChurchSettings,
  updateChurchSettings,
} from "../controllers/churchSettingsController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// ==========================================
// PREVENT CACHING OF SETTINGS RESPONSES
// ==========================================

router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");

  next();
});

// ==========================================
// AUTHENTICATION
// ==========================================

router.use(protect);

// ==========================================
// ADMINISTRATOR-ONLY ACCESS
// ==========================================

router.use(authorize("admin"));

// ==========================================
// GET CHURCH SETTINGS
// GET /api/church-settings
// ==========================================

router.get(
  "/",
  getChurchSettings
);

// ==========================================
// UPDATE CHURCH SETTINGS
// PATCH /api/church-settings
// ==========================================

router.patch(
  "/",
  updateChurchSettings
);

export default router;