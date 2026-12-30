
import express from "express";

import {
  getServices,
  createService,
} from "../controllers/serviceController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.get(
  "/",
  authorize("admin", "pastor", "secretary"),
  getServices
);

router.post(
  "/",
  authorize("admin", "pastor", "secretary"),
  createService
);

export default router;
