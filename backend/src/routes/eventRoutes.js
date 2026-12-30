
import express from "express";

import {
  getEvents,
  getEventById,
  createEvent,
} from "../controllers/eventController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

// View church events
router.get(
  "/",
  authorize("admin", "pastor", "secretary", "worker"),
  getEvents
);

// Create church event
router.post(
  "/",
  authorize("admin", "pastor", "secretary"),
  createEvent
);

// View individual event
router.get(
  "/:id",
  authorize("admin", "pastor", "secretary", "worker"),
  getEventById
);

export default router;
