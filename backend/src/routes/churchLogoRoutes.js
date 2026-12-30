import express from "express";

import {
  saveChurchLogo,
  removeChurchLogo,
  getPublicChurchBranding,
} from "../controllers/churchLogoController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import {
  uploadChurchLogo,
} from "../middleware/uploadMiddleware.js";

const router = express.Router();

// ======================================================
// PREVENT CACHED RESPONSES
// ======================================================

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

// ======================================================
// PUBLIC CHURCH BRANDING
// GET /api/church-logo/branding
// ======================================================

router.get(
  "/branding",
  getPublicChurchBranding
);

// ======================================================
// ADMINISTRATOR-ONLY LOGO UPLOAD AND REPLACEMENT
// POST /api/church-logo
// ======================================================

router.post(
  "/",

  protect,

  authorize("admin"),

  uploadChurchLogo,

  saveChurchLogo
);

// ======================================================
// ADMINISTRATOR-ONLY LOGO REMOVAL
// DELETE /api/church-logo
// ======================================================

router.delete(
  "/",

  protect,

  authorize("admin"),

  removeChurchLogo
);

export default router;