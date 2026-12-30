
import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// ==========================================
// CONSTANTS
// ==========================================

const CARE_TYPES = [
  "counselling",
  "prayer_request",
  "pastoral_visit",
  "follow_up",
  "other",
];

const STATUSES = [
  "open",
  "in_progress",
  "completed",
];

const TABLE_NAME = "pastoral_care_records";

// ==========================================
// VALIDATION HELPERS
// ==========================================

const validId = (value) => {
  const text = String(value ?? "");

  return (
    /^\d+$/.test(text) &&
    BigInt(text) > 0n &&
    BigInt(text) <= 9223372036854775807n
  );
};

const validDate = (value) => {
  if (typeof value !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

// ==========================================
// AUDIT LOGGING HELPER
// ==========================================

const logPastoralActivity = async ({
  req,
  action,
  recordId = null,
  details = {},
  db = pool,
}) => {
  return createAuditLog({
    userId: req.user.id,
    action,
    tableName: TABLE_NAME,
    recordId,
    details: {
      role: req.user.role,
      ...details,
    },
    db,
  });
};

// ==========================================
// DATABASE TRANSACTION HELPER
// ==========================================

const withTransaction = async (callback) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await callback(client);

    await client.query("COMMIT");

    return result;

  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      console.error(
        "Pastoral care transaction rollback failed."
      );
    }

    throw error;

  } finally {
    client.release();
  }
};

// ==========================================
// COMMON RECORD SELECT QUERY
// ==========================================

const recordSelect = `
  SELECT
    p.id,
    p.member_id,
    p.assigned_to,
    p.care_type,
    p.description,
    p.care_date,
    p.follow_up_date,
    p.status,
    p.created_at,
    m.membership_number,
    m.first_name,
    m.last_name,
    u.full_name AS assigned_to_name
  FROM pastoral_care_records p
  JOIN members m ON m.id = p.member_id
  LEFT JOIN users u ON u.id = p.assigned_to
`;

// ==========================================
// GET ALL PASTORAL CARE RECORDS
// ==========================================

export const getPastoralCareRecords = async (req, res) => {
  try {
    const isAdmin = req.user.role === "admin";

    const params = [];
    let where = "";

    if (!isAdmin) {
      params.push(req.user.id);
      where = "WHERE p.assigned_to = $1";
    }

    const result = await pool.query(
      `
      ${recordSelect}
      ${where}
      ORDER BY p.created_at DESC, p.id DESC
      `,
      params
    );

    // Audit record list access
    await logPastoralActivity({
      req,
      action: "PASTORAL_CARE_LIST_VIEWED",
      details: {
        scope: isAdmin ? "all_records" : "assigned_records",
        record_count: result.rows.length,
        status: "success",
      },
    });

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      records: result.rows,
    });

  } catch (error) {
    console.error(
      "Get pastoral care records:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve pastoral care records.",
    });
  }
};

// ==========================================
// GET PASTORAL CARE SUMMARY
// ==========================================

export const getPastoralCareSummary = async (req, res) => {
  try {
    const isAdmin = req.user.role === "admin";

    const params = [];
    let where = "";

    if (!isAdmin) {
      params.push(req.user.id);
      where = "WHERE assigned_to = $1";
    }

    const result = await pool.query(
      `
      SELECT
        COUNT(*)::int AS total_records,
        COUNT(*) FILTER (
          WHERE status = 'open'
        )::int AS open,
        COUNT(*) FILTER (
          WHERE status = 'in_progress'
        )::int AS in_progress,
        COUNT(*) FILTER (
          WHERE status = 'completed'
        )::int AS completed,
        COUNT(*) FILTER (
          WHERE follow_up_date < CURRENT_DATE
          AND status <> 'completed'
        )::int AS overdue_follow_ups
      FROM pastoral_care_records
      ${where}
      `,
      params
    );

    // Audit summary access
    await logPastoralActivity({
      req,
      action: "PASTORAL_CARE_SUMMARY_VIEWED",
      details: {
        scope: isAdmin ? "all_records" : "assigned_records",
        status: "success",
      },
    });

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });

  } catch (error) {
    console.error(
      "Pastoral care summary:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve pastoral care summary.",
    });
  }
};

// ==========================================
// GET ONE PASTORAL CARE RECORD
// ==========================================

export const getPastoralCareById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid pastoral care record ID.",
      });
    }

    const isAdmin = req.user.role === "admin";

    const params = [id];
    let where = "WHERE p.id = $1";

    if (!isAdmin) {
      params.push(req.user.id);
      where += " AND p.assigned_to = $2";
    }

    const result = await pool.query(
      `
      ${recordSelect}
      ${where}
      `,
      params
    );

    // Record unavailable or unauthorized
    if (result.rowCount === 0) {
      await logPastoralActivity({
        req,
        action: isAdmin
          ? "PASTORAL_CARE_NOT_FOUND"
          : "PASTORAL_CARE_ACCESS_DENIED",
        recordId: id,
        details: {
          operation: "view",
          reason: "not_found_or_not_authorized",
          status: "denied",
        },
      });

      return res.status(404).json({
        success: false,
        message: "Pastoral care record not found.",
      });
    }

    // Audit successful record access
    await logPastoralActivity({
      req,
      action: "PASTORAL_CARE_VIEWED",
      recordId: result.rows[0].id,
      details: {
        operation: "view",
        status: "success",
      },
    });

    return res.status(200).json({
      success: true,
      record: result.rows[0],
    });

  } catch (error) {
    console.error(
      "Get pastoral care record:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve pastoral care record.",
    });
  }
};

// ==========================================
// CREATE PASTORAL CARE RECORD
// ==========================================

export const createPastoralCareRecord = async (req, res) => {
  try {
    const {
      member_id,
      assigned_to,
      care_type,
      description,
      follow_up_date,
    } = req.body || {};

    // Validate member ID
    if (!validId(member_id)) {
      return res.status(400).json({
        success: false,
        message: "A valid member ID is required.",
      });
    }

    // Validate care type
    if (!CARE_TYPES.includes(care_type)) {
      return res.status(400).json({
        success: false,
        message: "Invalid pastoral care type.",
      });
    }

    // Validate description
    if (
      typeof description !== "string" ||
      !description.trim() ||
      description.length > 10000
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid description is required.",
      });
    }

    // Validate follow-up date
    if (
      follow_up_date != null &&
      follow_up_date !== "" &&
      !validDate(follow_up_date)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid follow-up date.",
      });
    }

    // Pastors can only create records assigned to themselves
    let assignedTo = req.user.id;

    // Administrators can assign records to other users
    if (req.user.role === "admin") {
      if (assigned_to === null || assigned_to === "") {
        assignedTo = null;

      } else if (assigned_to !== undefined) {
        if (!validId(assigned_to)) {
          return res.status(400).json({
            success: false,
            message: "Invalid assigned user ID.",
          });
        }

        assignedTo = assigned_to;
      }
    }

    // Create record and audit entry in one transaction
    const record = await withTransaction(async (client) => {
      const result = await client.query(
        `
        INSERT INTO pastoral_care_records (
          member_id,
          assigned_to,
          care_type,
          description,
          follow_up_date,
          status
        )
        VALUES ($1, $2, $3, $4, $5, 'open')
        RETURNING *
        `,
        [
          member_id,
          assignedTo,
          care_type,
          description.trim(),
          follow_up_date || null,
        ]
      );

      const newRecord = result.rows[0];

      // Audit successful record creation
      await logPastoralActivity({
        req,
        action: "PASTORAL_CARE_CREATED",
        recordId: newRecord.id,
        details: {
          operation: "create",
          status: "success",
        },
        db: client,
      });

      return newRecord;
    });

    return res.status(201).json({
      success: true,
      message: "Pastoral care record created successfully.",
      record,
    });

  } catch (error) {
    console.error(
      "Create pastoral care record:",
      error.code || "UNKNOWN_ERROR"
    );

    if (error.code === "23503") {
      return res.status(404).json({
        success: false,
        message: "Member or assigned user not found.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create pastoral care record.",
    });
  }
};

// ==========================================
// UPDATE PASTORAL CARE RECORD
// ==========================================

export const updatePastoralCareRecord = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      status,
      follow_up_date,
      description,
    } = req.body || {};

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid pastoral care record ID.",
      });
    }

    // Validate status
    if (
      status !== undefined &&
      !STATUSES.includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pastoral care status.",
      });
    }

    // Validate description
    if (
      description !== undefined &&
      (
        typeof description !== "string" ||
        !description.trim() ||
        description.length > 10000
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    // Validate follow-up date
    if (
      follow_up_date !== undefined &&
      follow_up_date !== null &&
      follow_up_date !== "" &&
      !validDate(follow_up_date)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid follow-up date.",
      });
    }

    const updates = [];
    const values = [];
    const updatedFields = [];

    if (status !== undefined) {
      values.push(status);
      updates.push(`status = $${values.length}`);
      updatedFields.push("status");
    }

    if (description !== undefined) {
      values.push(description.trim());
      updates.push(`description = $${values.length}`);
      updatedFields.push("description");
    }

    if (follow_up_date !== undefined) {
      values.push(follow_up_date || null);
      updates.push(`follow_up_date = $${values.length}`);
      updatedFields.push("follow_up_date");
    }

    if (updates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No fields provided for update.",
      });
    }

    const isAdmin = req.user.role === "admin";

    values.push(id);

    let where = `id = $${values.length}`;

    // Restrict pastors to assigned records
    if (!isAdmin) {
      values.push(req.user.id);
      where += ` AND assigned_to = $${values.length}`;
    }

    // Update record and audit entry in one transaction
    const record = await withTransaction(async (client) => {
      const result = await client.query(
        `
        UPDATE pastoral_care_records
        SET ${updates.join(", ")}
        WHERE ${where}
        RETURNING *
        `,
        values
      );

      // Record unavailable or unauthorized
      if (result.rowCount === 0) {
        await logPastoralActivity({
          req,
          action: isAdmin
            ? "PASTORAL_CARE_NOT_FOUND"
            : "PASTORAL_CARE_ACCESS_DENIED",
          recordId: id,
          details: {
            operation: "update",
            reason: "not_found_or_not_authorized",
            status: "denied",
          },
          db: client,
        });

        return null;
      }

      const updatedRecord = result.rows[0];

      // Audit updated field names only
      await logPastoralActivity({
        req,
        action: "PASTORAL_CARE_UPDATED",
        recordId: updatedRecord.id,
        details: {
          operation: "update",
          updated_fields: updatedFields,
          status: "success",
        },
        db: client,
      });

      return updatedRecord;
    });

    if (!record) {
      return res.status(404).json({
        success: false,
        message: "Pastoral care record not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pastoral care record updated successfully.",
      record,
    });

  } catch (error) {
    console.error(
      "Update pastoral care record:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to update pastoral care record.",
    });
  }
};
