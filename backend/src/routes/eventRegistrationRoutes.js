
import express from "express";

import {
  getEventRegistrations,
  registerMemberForEvent,
  updateEventAttendance,
  getEventRegistrationSummary,
} from "../controllers/eventRegistrationController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.get(
  "/events/:eventId/summary",
  authorize("admin", "pastor", "secretary"),
  getEventRegistrationSummary
);

router.get(
  "/events/:eventId",
  authorize("admin", "pastor", "secretary"),
  getEventRegistrations
);

router.post(
  "/",
  authorize("admin", "pastor", "secretary"),
  registerMemberForEvent
);

router.patch(
  "/:id/attendance",
  authorize("admin", "pastor", "secretary"),
  updateEventAttendance
);

export default router;
