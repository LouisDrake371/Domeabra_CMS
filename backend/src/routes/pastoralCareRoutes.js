
import express from "express";

import {
  getPastoralCareRecords,
  getPastoralCareSummary,
  getPastoralCareById,
  createPastoralCareRecord,
  updatePastoralCareRecord,
} from "../controllers/pastoralCareController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// Require a valid login token for all routes
router.use(protect);

// Only administrators and pastors can access pastoral care
router.use(authorize("admin", "pastor"));

// Retrieve all authorized pastoral care records
router.get("/", getPastoralCareRecords);

// Retrieve pastoral care statistics
router.get("/summary", getPastoralCareSummary);

// Retrieve a specific pastoral care record
router.get("/:id", getPastoralCareById);

// Create a new pastoral care record
router.post("/", createPastoralCareRecord);

// Update an existing pastoral care record
router.patch("/:id", updatePastoralCareRecord);

export default router;
