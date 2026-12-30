
import { randomUUID } from "node:crypto";
import pool from "../config/db.js";

const transactionTypes = ["income", "expense"];

const paymentMethods = [
  "cash",
  "mobile_money",
  "bank_transfer",
  "cheque",
  "other",
];

const isValidDate = (value) => {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const isValidId = (value) => {
  const text = String(value ?? "");

  return (
    /^\d+$/.test(text) &&
    BigInt(text) > 0n &&
    BigInt(text) <= 9223372036854775807n
  );
};

// GET /api/finances
export const getTransactions = async (req, res) => {
  try {
    const { type } = req.query;

    if (type && !transactionTypes.includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction type.",
      });
    }

    const values = [];
    let filter = "";

    if (type) {
      values.push(type);
      filter = "WHERE ft.transaction_type = $1";
    }

    const result = await pool.query(
      `
      SELECT
        ft.id,
        ft.transaction_reference,
        ft.transaction_type,
        ft.category,
        ft.amount,
        ft.payment_method,
        ft.member_id,
        ft.description,
        ft.transaction_date,
        ft.recorded_by,
        ft.created_at,
        m.first_name,
        m.last_name,
        m.membership_number
      FROM financial_transactions ft
      LEFT JOIN members m ON m.id = ft.member_id
      ${filter}
      ORDER BY ft.transaction_date DESC, ft.id DESC
      `,
      values
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      transactions: result.rows,
    });
  } catch (error) {
    console.error("Get transactions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve financial transactions.",
    });
  }
};

// POST /api/finances
export const createTransaction = async (req, res) => {
  try {
    const {
      transaction_type,
      category,
      amount,
      payment_method,
      member_id,
      description,
      transaction_date,
    } = req.body || {};

    if (!transactionTypes.includes(transaction_type)) {
      return res.status(400).json({
        success: false,
        message: "Transaction type must be income or expense.",
      });
    }

    if (
      typeof category !== "string" ||
      !category.trim() ||
      category.trim().length > 80
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid category is required (max 80 characters).",
      });
    }

    if (
      typeof amount !== "string" &&
      typeof amount !== "number"
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid amount is required.",
      });
    }

    const amountText = String(amount);

    if (
      !/^\d{1,10}(\.\d{1,2})?$/.test(amountText) ||
      Number(amountText) <= 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Amount must be positive, with at most two decimal places.",
      });
    }

    if (
      payment_method != null &&
      payment_method !== "" &&
      !paymentMethods.includes(payment_method)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method.",
      });
    }

    if (
      member_id != null &&
      member_id !== "" &&
      !isValidId(member_id)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    if (
      transaction_date &&
      !isValidDate(transaction_date)
    ) {
      return res.status(400).json({
        success: false,
        message: "Transaction date must be a valid YYYY-MM-DD date.",
      });
    }

    if (
      description != null &&
      typeof description !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Description must be text.",
      });
    }

    // Generate a unique transaction reference.
    const reference = `DOM-${randomUUID()}`;

    const result = await pool.query(
      `
      INSERT INTO financial_transactions (
        transaction_reference,
        transaction_type,
        category,
        amount,
        payment_method,
        member_id,
        description,
        transaction_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::date, CURRENT_DATE))
      RETURNING *
      `,
      [
        reference,
        transaction_type,
        category.trim(),
        amountText,
        payment_method || null,
        member_id || null,
        description?.trim() || null,
        transaction_date || null,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Financial transaction recorded successfully.",
      transaction: result.rows[0],
    });
  } catch (error) {
    console.error("Create transaction error:", error);

    if (error.code === "23503") {
      return res.status(400).json({
        success: false,
        message: "The selected member does not exist.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to record financial transaction.",
    });
  }
};

// GET /api/finances/summary
export const getFinanceSummary = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COALESCE(
          SUM(amount) FILTER (
            WHERE transaction_type = 'income'
          ), 0
        ) AS total_income,

        COALESCE(
          SUM(amount) FILTER (
            WHERE transaction_type = 'expense'
          ), 0
        ) AS total_expenses,

        COALESCE(
          SUM(
            CASE
              WHEN transaction_type = 'income' THEN amount
              WHEN transaction_type = 'expense' THEN -amount
              ELSE 0
            END
          ), 0
        ) AS net_balance,

        COUNT(*)::int AS total_transactions

      FROM financial_transactions
    `);

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });
  } catch (error) {
    console.error("Finance summary error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve financial summary.",
    });
  }
};
