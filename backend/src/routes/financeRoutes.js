
import express from "express";

import {
  getTransactions,
  createTransaction,
  getFinanceSummary,
} from "../controllers/financeController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

// Financial summary
router.get(
  "/summary",
  authorize("admin", "accountant"),
  getFinanceSummary
);

// List transactions
router.get(
  "/",
  authorize("admin", "accountant"),
  getTransactions
);

// Record income or expense
router.post(
  "/",
  authorize("admin", "accountant"),
  createTransaction
);

export default router;
