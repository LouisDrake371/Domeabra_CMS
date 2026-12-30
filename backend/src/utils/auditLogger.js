
import pool from "../config/db.js";

// ==========================================
// REUSABLE AUDIT LOGGER
// ==========================================

export const createAuditLog = async ({
  userId = null,
  action,
  tableName = null,
  recordId = null,
  details = null,
  db = pool,
}) => {
  if (
    typeof action !== "string" ||
    !action.trim() ||
    action.length > 100
  ) {
    throw new Error("Invalid audit action.");
  }

  if (
    tableName !== null &&
    (
      typeof tableName !== "string" ||
      tableName.length > 100
    )
  ) {
    throw new Error("Invalid audit table name.");
  }

  try {
    const result = await db.query(
      `INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        details
      )
      VALUES ($1, $2, $3, $4, $5::jsonb)
      RETURNING id, created_at`,
      [
        userId,
        action.trim(),
        tableName,
        recordId,
        details === null
          ? null
          : JSON.stringify(details),
      ]
    );

    return result.rows[0];

  } catch (error) {
    console.error(
      "Audit logging failed:",
      error.code || "UNKNOWN_ERROR"
    );

    throw error;
  }
};
