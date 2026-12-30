
import express from "express";

import {
  getMembers,
  createMember,
  updateMember,
} from "../controllers/memberController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

// Retrieve all church members
router.get(
  "/",
  authorize("admin", "pastor", "secretary"),
  getMembers
);

// Register a church member
router.post(
  "/",
  authorize("admin", "secretary"),
  createMember
);

// Update an existing church member
router.put(
  "/:id",
  authorize("admin", "secretary"),
  updateMember
);

export default router;
