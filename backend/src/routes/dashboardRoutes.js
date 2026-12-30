
import express from "express";
import {
  getDashboardStats,
} from "../controllers/dashboardController.js";
import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.get(
  "/stats",
  authorize("admin", "pastor", "secretary"),
  getDashboardStats
);

export default router;
