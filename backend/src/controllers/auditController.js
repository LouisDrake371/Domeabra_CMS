import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

const MAX_EXPORT_RECORDS = 5000;

// ==========================================
// VALIDATION HELPERS
// ==========================================

const validId = (value) => {
  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    return false;
  }

  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value)
  ) {
    return false;
  }

  const text = String(value);

  return (
    /^[1-9]\d*$/.test(text) &&
    text.length <= 19 &&
    BigInt(text) <= 9223372036854775807n
  );
};

const validDate = (value) => {
  if (typeof value !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value
    .split("-")
    .map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const isAdmin = (req) =>
  req.user?.role === "admin";

const forbidden = (res) => {
  return res.status(403).json({
    success: false,
    message: "Administrator access is required.",
  });
};

const validationError = (message, status = 400) => {
  const error = new Error(message);
  error.statusCode = status;
  return error;
};

const validatePagination = (query) => {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 20);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw validationError(
      "Invalid pagination parameters."
    );
  }

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
};

// ==========================================
// REUSABLE FILTER QUERY BUILDER
// ==========================================

const buildAuditFilters = (query) => {
  const {
    search,
    action,
    table_name,
    user_id,
    start_date,
    end_date,
  } = query;

  const conditions = [];
  const values = [];
  const appliedFilters = {};

  // Search

  if (search !== undefined && search !== "") {
    if (
      typeof search !== "string" ||
      search.length > 150
    ) {
      throw validationError(
        "Invalid search parameter."
      );
    }

    values.push(`%${search.trim()}%`);

    conditions.push(`
      (
        a.action ILIKE $${values.length}
        OR a.table_name ILIKE $${values.length}
        OR u.full_name ILIKE $${values.length}
        OR u.email ILIKE $${values.length}
      )
    `);

    // Do not store raw search text in audit logs.
    appliedFilters.search_used = true;
  }

  // Action

  if (action !== undefined && action !== "") {
    if (
      typeof action !== "string" ||
      action.length > 100
    ) {
      throw validationError(
        "Invalid audit action."
      );
    }

    values.push(action);

    conditions.push(
      `a.action = $${values.length}`
    );

    appliedFilters.action = action;
  }

  // Module

  if (
    table_name !== undefined &&
    table_name !== ""
  ) {
    if (
      typeof table_name !== "string" ||
      table_name.length > 100
    ) {
      throw validationError(
        "Invalid module name."
      );
    }

    values.push(table_name);

    conditions.push(
      `a.table_name = $${values.length}`
    );

    appliedFilters.table_name = table_name;
  }

  // User

  if (user_id !== undefined && user_id !== "") {
    if (!validId(user_id)) {
      throw validationError(
        "Invalid user ID."
      );
    }

    values.push(String(user_id));

    conditions.push(
      `a.user_id = $${values.length}`
    );

    appliedFilters.user_id = String(user_id);
  }

  // Start date

  if (
    start_date !== undefined &&
    start_date !== ""
  ) {
    if (!validDate(start_date)) {
      throw validationError(
        "Invalid start date."
      );
    }

    values.push(start_date);

    conditions.push(
      `a.created_at >= $${values.length}::date`
    );

    appliedFilters.start_date = start_date;
  }

  // End date

  if (
    end_date !== undefined &&
    end_date !== ""
  ) {
    if (!validDate(end_date)) {
      throw validationError(
        "Invalid end date."
      );
    }

    values.push(end_date);

    conditions.push(`
      a.created_at <
      ($${values.length}::date + INTERVAL '1 day')
    `);

    appliedFilters.end_date = end_date;
  }

  if (
    start_date &&
    end_date &&
    start_date > end_date
  ) {
    throw validationError(
      "Start date cannot be after end date."
    );
  }

  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  return {
    where,
    values,
    appliedFilters,
  };
};

// ==========================================
// COMMON AUDIT SELECT QUERY
// ==========================================

const auditSelect = `
  SELECT
    a.id,
    a.user_id,
    a.action,
    a.table_name,
    a.record_id,
    a.details,
    a.created_at,
    u.full_name,
    u.email,
    u.role AS current_role
  FROM public.audit_logs a
  LEFT JOIN public.users u
    ON u.id = a.user_id
`;

// ==========================================
// SAFE EXPORT SELECT QUERY
// ==========================================

const auditExportSelect = `
  SELECT
    a.id,
    a.user_id,
    a.action,
    a.table_name,
    a.record_id,
    a.created_at,
    u.full_name,

    CASE
      WHEN a.details->>'role' IN (
        'admin',
        'pastor',
        'accountant',
        'secretary',
        'worker'
      )
      THEN a.details->>'role'
      ELSE NULL
    END AS role_at_time,

    CASE
      WHEN a.details->>'status' IN (
        'success',
        'failed',
        'denied',
        'blocked',
        'recorded'
      )
      THEN a.details->>'status'

      WHEN a.action LIKE '%DENIED%'
      THEN 'denied'

      WHEN a.action LIKE '%FAILED%'
      THEN 'failed'

      WHEN a.action LIKE '%BLOCKED%'
      THEN 'blocked'

      WHEN a.action LIKE '%SUCCESS%'
      THEN 'success'

      ELSE 'recorded'
    END AS status

  FROM public.audit_logs a
  LEFT JOIN public.users u
    ON u.id = a.user_id
`;

// ==========================================
// GET AUDIT LOGS
// ==========================================

export const getAuditLogs = async (req, res) => {
  try {
    if (!isAdmin(req)) {
      return forbidden(res);
    }

    const { page, limit, offset } =
      validatePagination(req.query);

    const { where, values } =
      buildAuditFilters(req.query);

    const countResult = await pool.query(
      `
        SELECT COUNT(*) AS total
        FROM public.audit_logs a
        LEFT JOIN public.users u
          ON u.id = a.user_id
        ${where}
      `,
      values
    );

    const total = Number(
      countResult.rows[0].total
    );

    const queryValues = [
      ...values,
      limit,
      offset,
    ];

    const result = await pool.query(
      `
        ${auditSelect}
        ${where}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${values.length + 1}
        OFFSET $${values.length + 2}
      `,
      queryValues
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
      logs: result.rows,
    });

  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    console.error(
      "Get audit logs:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve audit logs.",
    });
  }
};

// ==========================================
// GET AUDIT SUMMARY
// ==========================================

export const getAuditSummary = async (req, res) => {
  try {
    if (!isAdmin(req)) {
      return forbidden(res);
    }

    const result = await pool.query(`
      SELECT
        COUNT(*)::int AS total_logs,

        COUNT(*) FILTER (
          WHERE created_at >= CURRENT_DATE
        )::int AS today_logs,

        COUNT(*) FILTER (
          WHERE action = 'LOGIN_SUCCESS'
        )::int AS successful_logins,

        COUNT(*) FILTER (
          WHERE action = 'LOGIN_FAILED'
        )::int AS failed_logins,

        COUNT(*) FILTER (
          WHERE action = 'LOGIN_BLOCKED'
        )::int AS blocked_logins,

        COUNT(*) FILTER (
          WHERE action = 'USER_REGISTERED'
        )::int AS registered_users,

        COUNT(*) FILTER (
          WHERE action IN (
            'ROLE_ACCESS_DENIED',
            'PASTORAL_CARE_ACCESS_DENIED',
            'AUDIT_LOGS_EXPORT_DENIED'
          )
        )::int AS access_denied,

        COUNT(*) FILTER (
          WHERE table_name =
            'pastoral_care_records'
        )::int AS pastoral_care_activity,

        COUNT(*) FILTER (
          WHERE action = 'AUDIT_LOGS_EXPORTED'
        )::int AS successful_exports,

        COUNT(*) FILTER (
          WHERE action =
            'AUDIT_LOGS_EXPORT_FAILED'
        )::int AS failed_exports,

        COUNT(*) FILTER (
          WHERE action =
            'AUDIT_LOGS_EXPORT_DENIED'
        )::int AS denied_exports,

        COUNT(DISTINCT user_id)::int
          AS tracked_users

      FROM public.audit_logs
    `);

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });

  } catch (error) {
    console.error(
      "Get audit summary:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve audit summary.",
    });
  }
};

// ==========================================
// GET AVAILABLE AUDIT FILTERS
// ==========================================

export const getAuditFilters = async (req, res) => {
  try {
    if (!isAdmin(req)) {
      return forbidden(res);
    }

    const [
      actionsResult,
      tablesResult,
      usersResult,
    ] = await Promise.all([

      pool.query(`
        SELECT DISTINCT action
        FROM public.audit_logs
        ORDER BY action
      `),

      pool.query(`
        SELECT DISTINCT table_name
        FROM public.audit_logs
        WHERE table_name IS NOT NULL
        ORDER BY table_name
      `),

      pool.query(`
        SELECT DISTINCT
          u.id,
          u.full_name,
          u.email,
          u.role,
          u.is_active
        FROM public.users u
        INNER JOIN public.audit_logs a
          ON a.user_id = u.id
        ORDER BY u.full_name
      `),

    ]);

    return res.status(200).json({
      success: true,
      filters: {
        actions: actionsResult.rows.map(
          (row) => row.action
        ),

        tables: tablesResult.rows.map(
          (row) => row.table_name
        ),

        users: usersResult.rows,
      },
    });

  } catch (error) {
    console.error(
      "Get audit filters:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve audit filters.",
    });
  }
};

// ==========================================
// GET INDIVIDUAL AUDIT LOG
// ==========================================

export const getAuditLogById = async (req, res) => {
  try {
    if (!isAdmin(req)) {
      return forbidden(res);
    }

    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audit log ID.",
      });
    }

    const result = await pool.query(
      `
        ${auditSelect}
        WHERE a.id = $1
      `,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Audit log not found.",
      });
    }

    return res.status(200).json({
      success: true,
      log: result.rows[0],
    });

  } catch (error) {
    console.error(
      "Get audit log:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve audit log.",
    });
  }
};

// ==========================================
// EXPORT AUDIT LOGS
// ==========================================

export const exportAuditLogs = async (req, res) => {
  let client = null;
  let transactionStarted = false;

  let exportScope = null;
  let exportCount = 0;

  try {
    // Additional authorization safeguard

    if (!isAdmin(req)) {
      if (req.user?.id) {
        try {
          await createAuditLog({
            userId: req.user.id,
            action: "AUDIT_LOGS_EXPORT_DENIED",
            tableName: "audit_logs",
            details: {
              role: req.user.role,
              reason: "insufficient_permissions",
              status: "denied",
            },
          });
        } catch (auditError) {
          console.error(
            "Export denial audit failed:",
            auditError.code || "UNKNOWN_ERROR"
          );
        }
      }

      return forbidden(res);
    }

    const body = req.body || {};

    // Validate export scope

    if (
      body.scope !== "current_page" &&
      body.scope !== "all_filtered"
    ) {
      throw validationError(
        "Invalid export scope."
      );
    }

    exportScope = body.scope;

    const filters = body.filters ?? {};

    if (
      typeof filters !== "object" ||
      filters === null ||
      Array.isArray(filters)
    ) {
      throw validationError(
        "Invalid export filters."
      );
    }

    const {
      where,
      values,
      appliedFilters,
    } = buildAuditFilters(filters);

    let exportLimit;
    let exportOffset;
    let page = null;

    if (exportScope === "current_page") {
      const pagination =
        validatePagination(body);

      page = pagination.page;
      exportLimit = pagination.limit;
      exportOffset = pagination.offset;

      if (
        !Array.isArray(body.expected_ids) ||
        body.expected_ids.length === 0 ||
        body.expected_ids.length > exportLimit ||
        !body.expected_ids.every(validId)
      ) {
        throw validationError(
          "Valid displayed record IDs are required."
        );
      }
    } else {
      // Retrieve one extra record to detect
      // whether the maximum limit is exceeded.

      exportLimit = MAX_EXPORT_RECORDS + 1;
      exportOffset = 0;
    }

    // Start database transaction

    client = await pool.connect();

    await client.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ"
    );

    transactionStarted = true;

    await client.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    // Recheck administrator account

    const userResult = await client.query(
      `
        SELECT id, role, is_active
        FROM public.users
        WHERE id = $1
        FOR SHARE
      `,
      [req.user.id]
    );

    const currentUser = userResult.rows[0];

    if (
      !currentUser ||
      !currentUser.is_active ||
      currentUser.role !== "admin"
    ) {
      throw validationError(
        "Administrator access is required.",
        403
      );
    }

    // Retrieve export records

    const result = await client.query(
      `
        ${auditExportSelect}
        ${where}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${values.length + 1}
        OFFSET $${values.length + 2}
      `,
      [
        ...values,
        exportLimit,
        exportOffset,
      ]
    );

    const records = result.rows;

    exportCount = records.length;

    // Reject empty exports

    if (exportCount === 0) {
      throw validationError(
        "No matching audit records to export.",
        404
      );
    }

    // Enforce server-side export limit

    if (exportCount > MAX_EXPORT_RECORDS) {
      throw validationError(
        `Export is limited to ${MAX_EXPORT_RECORDS} records. Apply additional filters.`,
        422
      );
    }

    // Verify current-page record IDs

    if (exportScope === "current_page") {
      const expectedIds =
        body.expected_ids.map(String);

      const actualIds = records.map(
        (record) => String(record.id)
      );

      if (
        expectedIds.length !== actualIds.length ||
        expectedIds.some(
          (id, index) => id !== actualIds[index]
        )
      ) {
        throw validationError(
          "Audit records have changed. Refresh the page and try again.",
          409
        );
      }
    }

    // Record successful export preparation

    const auditEntry = await createAuditLog({
      userId: req.user.id,
      action: "AUDIT_LOGS_EXPORTED",
      tableName: "audit_logs",

      details: {
        role: currentUser.role,
        export_scope: exportScope,
        export_format: "csv",
        record_count: exportCount,
        filters: {
          search_used:
            appliedFilters.search_used || false,

          action_filter_used:
            Boolean(appliedFilters.action),

          module_filter_used:
            Boolean(appliedFilters.table_name),

          user_id:
            appliedFilters.user_id || null,

          start_date:
            appliedFilters.start_date || null,

          end_date:
            appliedFilters.end_date || null,
        },
        page,
        page_size:
          exportScope === "current_page"
            ? exportLimit
            : null,
        event: "export_prepared",
        status: "success",
      },

      db: client,
    });

    // Commit only when audit logging succeeds

    await client.query("COMMIT");

    transactionStarted = false;

    return res.status(200).json({
      success: true,
      message: "Audit export prepared successfully.",
      export: {
        scope: exportScope,
        format: "csv",
        record_count: exportCount,
        audit_log_id: auditEntry.id,
        prepared_at: auditEntry.created_at,
      },
      logs: records,
    });

  } catch (error) {

    // Roll back failed transactions

    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Export rollback failed:",
          rollbackError.code || "UNKNOWN_ERROR"
        );

        client.release(true);
        client = null;
      }

      transactionStarted = false;
    }

    // Release before writing failure audit

    if (client) {
      client.release();
      client = null;
    }

    const allowedStatusCodes = [
      400,
      403,
      404,
      409,
      422,
    ];

    const statusCode =
      allowedStatusCodes.includes(
        error.statusCode
      )
        ? error.statusCode
        : 500;

    const denied = statusCode === 403;

    // Record unsuccessful export attempt

    if (req.user?.id) {
      try {
        await createAuditLog({
          userId: req.user.id,

          action: denied
            ? "AUDIT_LOGS_EXPORT_DENIED"
            : "AUDIT_LOGS_EXPORT_FAILED",

          tableName: "audit_logs",

          details: {
            role: req.user.role,
            export_scope: exportScope,
            export_format: "csv",
            http_status: statusCode,
            reason: denied
              ? "insufficient_permissions"
              : statusCode === 500
                ? "internal_error"
                : "export_request_rejected",
            status: denied
              ? "denied"
              : "failed",
          },
        });
      } catch (auditError) {
        console.error(
          "Export failure audit logging failed:",
          auditError.code || "UNKNOWN_ERROR"
        );
      }
    }

    if (statusCode === 500) {
      console.error(
        "Audit export error:",
        error.code || "UNKNOWN_ERROR"
      );
    }

    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Unable to export audit logs."
          : error.message,
    });

  } finally {
    if (client) {
      client.release();
    }
  }
};