import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// ======================================================
// CHURCH SETTINGS FIELD CONFIGURATION
// ======================================================

const EDITABLE_FIELDS = {
  church_name: {
    max: 150,
    required: true,
  },

  address: {
    max: 1000,
    multiline: true,
  },

  phone: { max: 30 },

  email: { max: 150 },

  website: { max: 255 },

  church_motto: { max: 255 },

  report_footer: {
    max: 300,
    multiline: true,
  },

  // logo_url can only be modified through
  // the dedicated church logo endpoints.
};

const SETTINGS_SELECT = `
  SELECT
    cs.id,
    cs.church_name,
    cs.address,
    cs.phone,
    cs.email,
    cs.website,
    cs.church_motto,
    cs.logo_url,
    cs.report_footer,
    cs.currency,
    cs.timezone,
    cs.created_at,
    cs.updated_at,
    cs.updated_by,

    u.full_name AS updated_by_name

  FROM public.church_settings cs

  LEFT JOIN public.users u
    ON u.id = cs.updated_by

  WHERE cs.singleton_key = TRUE
`;

// ======================================================
// CUSTOM ERROR HANDLER
// ======================================================

class SettingsError extends Error {
  constructor(status, message, code) {
    super(message);

    this.status = status;
    this.code = code;
  }
}

const sendError = (res, error) => {
  res.set(
    "Cache-Control",
    "private, no-store"
  );

  if (error instanceof SettingsError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,

      ...(error.code
        ? { code: error.code }
        : {}),
    });
  }

  if (
    ["40001", "55P03", "40P01"].includes(
      error.code
    )
  ) {
    return res.status(409).json({
      success: false,

      message:
        "Settings are temporarily busy. Please try again.",
    });
  }

  console.error(
    "Church settings error:",

    error.code ||
      error.name ||
      "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,

    message:
      "Unable to process church settings. Please try again.",
  });
};

// ======================================================
// VERIFY CURRENT ADMINISTRATOR ACCOUNT
// ======================================================

const validId = (value) => {
  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value)
  ) {
    return false;
  }

  const text = String(value ?? "");

  return (
    /^[1-9]\d{0,18}$/.test(text) &&

    BigInt(text) <=
      9223372036854775807n
  );
};

const getCurrentAdmin = async (
  db,
  req,
  lock = false
) => {
  if (!validId(req.user?.id)) {
    throw new SettingsError(
      401,
      "Authentication required. Please log in."
    );
  }

  const result = await db.query(
    `
    SELECT
      id,
      role,
      is_active,
      must_change_password,
      token_version

    FROM public.users

    WHERE id = $1

    ${lock ? "FOR SHARE" : ""}
    `,

    [req.user.id]
  );

  const user = result.rows[0];

  if (!user) {
    throw new SettingsError(
      401,
      "User account no longer exists."
    );
  }

  if (user.is_active !== true) {
    throw new SettingsError(
      403,
      "Your account has been deactivated.",
      "ACCOUNT_DEACTIVATED"
    );
  }

  if (
    req.user.token_version == null ||

    String(req.user.token_version) !==
      String(user.token_version)
  ) {
    throw new SettingsError(
      401,
      "Your session has expired. Please log in again."
    );
  }

  if (user.must_change_password === true) {
    throw new SettingsError(
      403,
      "You must change your password first.",
      "PASSWORD_CHANGE_REQUIRED"
    );
  }

  if (user.role !== "admin") {
    throw new SettingsError(
      403,
      "Only administrators can access church configuration."
    );
  }

  return user;
};

// ======================================================
// WEBSITE URL VALIDATION
// ======================================================

const normalizeHttpsUrl = (
  value,
  field,
  max
) => {
  if (
    !/^https:\/\//i.test(value) ||

    /\s|\\/.test(value)
  ) {
    throw new SettingsError(
      400,
      `${field} must be a valid HTTPS URL.`
    );
  }

  let url;

  try {
    url = new URL(value);

  } catch {
    throw new SettingsError(
      400,
      `${field} must be a valid HTTPS URL.`
    );
  }

  if (
    url.protocol !== "https:" ||

    !url.hostname ||

    url.username ||

    url.password
  ) {
    throw new SettingsError(
      400,
      `${field} must be a valid HTTPS URL without credentials.`
    );
  }

  const normalized = url.toString();

  if (normalized.length > max) {
    throw new SettingsError(
      400,
      `${field} cannot exceed ${max} characters.`
    );
  }

  return normalized;
};

// ======================================================
// FIELD VALIDATION AND NORMALIZATION
// ======================================================

const normalizeField = (
  field,
  value
) => {
  const rule = EDITABLE_FIELDS[field];

  if (value === null) {
    if (rule.required) {
      throw new SettingsError(
        400,
        "Church name is required."
      );
    }

    return null;
  }

  if (typeof value !== "string") {
    throw new SettingsError(
      400,
      `${field} must be a text value or null.`
    );
  }

  const invalidControls = rule.multiline

    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

    : /[\u0000-\u001F\u007F]/;

  if (invalidControls.test(value)) {
    throw new SettingsError(
      400,
      `${field} contains invalid characters.`
    );
  }

  let normalized = value.trim();

  if (!normalized) {
    if (rule.required) {
      throw new SettingsError(
        400,
        "Church name is required."
      );
    }

    return null;
  }

  if (normalized.length > rule.max) {
    throw new SettingsError(
      400,
      `${field} cannot exceed ${rule.max} characters.`
    );
  }

  // ==============================================
  // EMAIL VALIDATION
  // ==============================================

  if (field === "email") {
    normalized = normalized.toLowerCase();

    const validEmail =
      /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(
        normalized
      );

    if (!validEmail) {
      throw new SettingsError(
        400,
        "Enter a valid church email address."
      );
    }
  }

  // ==============================================
  // PHONE NUMBER VALIDATION
  // ==============================================

  if (field === "phone") {
    const digits =
      normalized.replace(/\D/g, "");

    if (
      !/^\+?[0-9() .-]+$/.test(normalized) ||

      digits.length < 7 ||

      digits.length > 15
    ) {
      throw new SettingsError(
        400,
        "Enter a valid phone number containing 7 to 15 digits."
      );
    }
  }

  // ==============================================
  // WEBSITE VALIDATION
  // ==============================================

  if (field === "website") {
    return normalizeHttpsUrl(
      normalized,
      "Website",
      rule.max
    );
  }

  return normalized;
};

// ======================================================
// VALIDATE CHURCH SETTINGS REQUEST
// ======================================================

const validateSettings = (body) => {
  if (
    !body ||

    typeof body !== "object" ||

    Array.isArray(body)
  ) {
    throw new SettingsError(
      400,
      "Invalid church settings request."
    );
  }

  const fields = Object.keys(body);

  if (fields.length === 0) {
    throw new SettingsError(
      400,
      "No settings fields were provided."
    );
  }

  // ==============================================
  // PREVENT DIRECT LOGO MODIFICATIONS
  // ==============================================

  if (Object.hasOwn(body, "logo_url")) {
    throw new SettingsError(
      400,

      "Use the dedicated church logo upload or removal endpoint.",

      "LOGO_UPLOAD_REQUIRED"
    );
  }

  // Restrict changes to approved editable fields.

  for (const field of fields) {
    if (
      !Object.hasOwn(
        EDITABLE_FIELDS,
        field
      )
    ) {
      throw new SettingsError(
        400,
        "The request contains a read-only or unsupported settings field."
      );
    }
  }

  const normalized = {};

  for (const field of fields) {
    normalized[field] = normalizeField(
      field,
      body[field]
    );
  }

  return normalized;
};

// ======================================================
// RETRIEVE SINGLE CHURCH SETTINGS RECORD
// ======================================================

const getSettingsRecord = async (
  db,
  lock = false
) => {
  const result = await db.query(
    `
    ${SETTINGS_SELECT}

    ${lock ? "FOR UPDATE OF cs" : ""}
    `
  );

  if (result.rows.length !== 1) {
    throw new SettingsError(
      404,
      "Church settings have not been initialized."
    );
  }

  return result.rows[0];
};

// ======================================================
// DATABASE TRANSACTION MANAGEMENT
// ======================================================

const commitTransaction = async (db) => {
  const result = await db.query("COMMIT");

  if (result.command !== "COMMIT") {
    throw new Error(
      "Church settings transaction did not commit."
    );
  }
};

const rollbackTransaction = async (db) => {
  try {
    await db.query("ROLLBACK");

  } catch {
    console.error(
      "Church settings rollback failed."
    );
  }
};

// ======================================================
// GET CHURCH SETTINGS
// GET /api/church-settings
// ======================================================

export const getChurchSettings = async (
  req,
  res
) => {
  let db;

  try {
    db = await pool.connect();

    await db.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );

    await db.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    await getCurrentAdmin(
      db,
      req
    );

    const settings =
      await getSettingsRecord(db);

    await commitTransaction(db);

    res.set(
      "Cache-Control",
      "private, no-store"
    );

    return res.status(200).json({
      success: true,

      settings,
    });

  } catch (error) {
    if (db) {
      await rollbackTransaction(db);
    }

    return sendError(res, error);

  } finally {
    if (db) {
      db.release();
    }
  }
};

// ======================================================
// UPDATE CHURCH SETTINGS
// PATCH /api/church-settings
// ======================================================

export const updateChurchSettings = async (
  req,
  res
) => {
  let db;

  try {
    db = await pool.connect();

    await db.query("BEGIN");

    await db.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    await db.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    // Verify current administrator permissions.

    const user = await getCurrentAdmin(
      db,
      req,
      true
    );

    // Validate approved editable fields.

    const input = validateSettings(
      req.body
    );

    // Lock the singleton church settings row.

    const existing =
      await getSettingsRecord(
        db,
        true
      );

    // Identify changed settings fields.

    const changedFields =
      Object.keys(input).filter(
        (field) =>
          input[field] !== existing[field]
      );

    // ==============================================
    // HANDLE UNCHANGED SETTINGS
    // ==============================================

    if (changedFields.length === 0) {
      await commitTransaction(db);

      res.set(
        "Cache-Control",
        "private, no-store"
      );

      return res.status(200).json({
        success: true,

        message:
          "No church settings changes were necessary.",

        settings: existing,

        changed_fields: [],
      });
    }

    // ==============================================
    // PREPARE PARAMETERIZED DATABASE UPDATE
    // ==============================================

    const values = [];

    const updates = [];

    for (const field of changedFields) {
      values.push(input[field]);

      updates.push(
        `${field} = $${values.length}`
      );
    }

    values.push(user.id);

    updates.push(
      `updated_by = $${values.length}`
    );

    values.push(existing.id);

    const idParam = values.length;

    // ==============================================
    // UPDATE CHURCH SETTINGS
    // ==============================================

    const result = await db.query(
      `
      UPDATE public.church_settings

      SET ${updates.join(", ")}

      WHERE id = $${idParam}

        AND singleton_key = TRUE

      RETURNING id
      `,

      values
    );

    if (result.rowCount !== 1) {
      throw new SettingsError(
        404,
        "Church settings record not found."
      );
    }

    // The database trigger automatically
    // maintains updated_at.

    const settings =
      await getSettingsRecord(db);

    // ==============================================
    // RECORD CHURCH SETTINGS AUDIT LOG
    // ==============================================

    const auditResult =
      await createAuditLog({
        userId: user.id,

        action:
          "CHURCH_SETTINGS_UPDATED",

        tableName:
          "church_settings",

        recordId:
          settings.id,

        details: {
          role: user.role,

          changed_fields:
            changedFields,

          status: "success",
        },

        db,
      });

    if (auditResult === false) {
      throw new Error(
        "Unable to create church settings audit log."
      );
    }

    // Commit settings and audit record together.

    await commitTransaction(db);

    res.set(
      "Cache-Control",
      "private, no-store"
    );

    return res.status(200).json({
      success: true,

      message:
        "Church settings updated successfully.",

      settings,

      changed_fields:
        changedFields,
    });

  } catch (error) {

    if (db) {
      await rollbackTransaction(db);
    }

    return sendError(res, error);

  } finally {
    if (db) {
      db.release();
    }
  }
};

// ======================================================
// END OF CHURCH SETTINGS CONTROLLER
// ======================================================