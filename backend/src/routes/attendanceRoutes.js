
import express from "express";

import {
  getServiceAttendance,
  recordAttendance,
  getAttendanceSummary,
} from "../controllers/attendanceController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.get(
  "/services/:serviceId",
  authorize("admin", "pastor", "secretary"),
  getServiceAttendance
);

router.get(
  "/services/:serviceId/summary",
  authorize("admin", "pastor", "secretary"),
  getAttendanceSummary
);

router.post(
  "/",
  authorize("admin", "pastor", "secretary"),
  recordAttendance
);

export default router;
