import bcrypt from "bcryptjs";

import pool from "../config/db.js";

import {
  createAuditLog,
} from "../utils/auditLogger.js";

// ==========================================
// CONFIGURATION
// ==========================================

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

const BCRYPT_ROUNDS = 12;

const MIN_PASSWORD_LENGTH = 8;

const MAX_PASSWORD_BYTES = 72;

const MAX_BIGINT = 9223372036854775807n;

const MAX_TOKEN_VERSION = 2147483647;

const MAX_PAGE_SIZE = 100;

// Shared transaction lock for administrative
// user-management mutations.

const USER_MANAGEMENT_LOCK = 73001;

// ==========================================
// SAFE USER FIELDS
// ==========================================

const SAFE_USER_FIELDS = `
  id,
  full_name,
  email,
  role,
  is_active,
  must_change_password,
  password_changed_at,
  last_login_at,
  created_at,
  updated_at
`;

// Never include password_hash or token_version
// in public user-management responses.

// ==========================================
// VALIDATION HELPERS
// ==========================================

const createError = (message, statusCode = 400) => {
  const error = new Error(message);

  error.statusCode = statusCode;

  return error;
};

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

  const id = String(value);

  if (!/^[1-9]\d{0,18}$/.test(id)) {
    return false;
  }

  return BigInt(id) <= MAX_BIGINT;
};

const normalizeEmail = (email) => {
  if (typeof email !== "string") {
    return "";
  }

  return email.trim().toLowerCase();
};

const validEmail = (email) =>
  typeof email === "string" &&
  email.length > 0 &&
  email.length <= 150 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const validFullName = (fullName) =>
  typeof fullName === "string" &&
  fullName.trim().length > 0 &&
  fullName.trim().length <= 150;

const validRole = (role) =>
  ALLOWED_ROLES.includes(role);

const validPassword = (password) =>
  typeof password === "string" &&
  password.length >= MIN_PASSWORD_LENGTH &&
  password.trim().length > 0 &&
  Buffer.byteLength(password, "utf8") <=
    MAX_PASSWORD_BYTES;

const sameId = (first, second) =>
  String(first) === String(second);

const hasOwn = (object, key) =>
  Object.prototype.hasOwnProperty.call(
    object,
    key
  );

const validateBody = (body, allowedFields) => {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw createError("Invalid request body.");
  }

  const unknownFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field)
  );

  if (unknownFields.length > 0) {
    throw createError(
      "Request contains unsupported fields."
    );
  }
};

const validatePassword = (password) => {
  if (!validPassword(password)) {
    throw createError(
      "Password must contain at least 8 characters and must not exceed 72 UTF-8 bytes."
    );
  }
};

const validateTargetId = (id) => {
  if (!validId(id)) {
    throw createError("Invalid user ID.");
  }

  return String(id);
};

// ==========================================
// ADMINISTRATOR AUTHORIZATION
// ==========================================

const requireAdmin = (req) => {
  if (!req.user || !validId(req.user.id)) {
    throw createError(
      "Authentication required.",
      401
    );
  }

  if (
    req.user.role !== "admin" ||
    req.user.is_active !== true
  ) {
    throw createError(
      "Administrator access required.",
      403
    );
  }

  if (req.user.must_change_password) {
    throw createError(
      "Password change required.",
      403
    );
  }
};

// ==========================================
// ERROR RESPONSE HANDLER
// ==========================================

const handleError = (
  res,
  error,
  fallbackMessage
) => {
  if (error.code === "23505") {
    return res.status(409).json({
      success: false,
      message:
        "An account with this email address already exists.",
    });
  }

  if (
    error.statusCode &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return res.status(error.statusCode).json({
      success: false,

      ...(error.responseCode
        ? { code: error.responseCode }
        : {}),

      message: error.message,
    });
  }

  console.error(
    "User management error:",
    error.code || "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,
    message: fallbackMessage,
  });
};

// ==========================================
// TRANSACTION HELPER
// ==========================================

const withTransaction = async (callback) => {
  const client = await pool.connect();

  let discardClient = false;

  try {
    await client.query("BEGIN");

    await client.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    await client.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    const result = await callback(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discardClient = true;
    }

    throw error;
  } finally {
    client.release(discardClient);
  }
};

// ==========================================
// RECHECK ADMINISTRATOR INSIDE TRANSACTION
// ==========================================

const lockAdministrator = async (
  client,
  req
) => {
  requireAdmin(req);

  // Serialize all user-management mutations.

  await client.query(
    "SELECT pg_advisory_xact_lock($1::bigint)",
    [USER_MANAGEMENT_LOCK]
  );

  const result = await client.query(
    `
      SELECT
        id,
        role,
        is_active,
        token_version,
        must_change_password
      FROM public.users
      WHERE id = $1
      FOR UPDATE
    `,
    [req.user.id]
  );

  const administrator = result.rows[0];

  if (!administrator) {
    throw createError(
      "Administrator account unavailable.",
      401
    );
  }

  if (!administrator.is_active) {
    const error = createError(
      "Your account has been deactivated.",
      403
    );

    error.responseCode = "ACCOUNT_DEACTIVATED";

    throw error;
  }

  if (
    administrator.token_version !==
    req.user.token_version
  ) {
    const error = createError(
      "Your session has been revoked.",
      401
    );

    error.responseCode = "SESSION_REVOKED";

    throw error;
  }

  if (administrator.must_change_password) {
    const error = createError(
      "You must change your password.",
      403
    );

    error.responseCode =
      "PASSWORD_CHANGE_REQUIRED";

    throw error;
  }

  if (administrator.role !== "admin") {
    throw createError(
      "Administrator access required.",
      403
    );
  }

  return administrator;
};

// ==========================================
// LOCK TARGET USER
// ==========================================

const lockTargetUser = async (
  client,
  userId
) => {
  const result = await client.query(
    `
      SELECT
        id,
        full_name,
        email,
        role,
        is_active,
        token_version,
        must_change_password
      FROM public.users
      WHERE id = $1
      FOR UPDATE
    `,
    [userId]
  );

  if (result.rows.length === 0) {
    throw createError(
      "User account not found.",
      404
    );
  }

  return result.rows[0];
};

// ==========================================
// TOKEN VERSION PROTECTION
// ==========================================

const ensureTokenVersionAvailable = (user) => {
  if (
    !Number.isInteger(user.token_version) ||
    user.token_version < 0 ||
    user.token_version >= MAX_TOKEN_VERSION
  ) {
    throw createError(
      "Account session version cannot be incremented. Database maintenance is required.",
      409
    );
  }
};

// ==========================================
// LAST ACTIVE ADMINISTRATOR PROTECTION
// ==========================================

const ensureAnotherActiveAdmin = async (
  client,
  targetUser
) => {
  if (
    targetUser.role !== "admin" ||
    targetUser.is_active !== true
  ) {
    return;
  }

  const result = await client.query(
    `
      SELECT COUNT(*)::integer AS total
      FROM public.users
      WHERE role = 'admin'
        AND is_active = true
        AND id <> $1
    `,
    [targetUser.id]
  );

  if (Number(result.rows[0].total) < 1) {
    throw createError(
      "The last active Administrator cannot be deactivated or demoted.",
      409
    );
  }
};

// ==========================================
// EMAIL AVAILABILITY CHECK
// ==========================================

const ensureEmailAvailable = async (
  client,
  email,
  excludedUserId = null
) => {
  const values = [email];

  let query = `
    SELECT id
    FROM public.users
    WHERE LOWER(TRIM(email)) = $1
  `;

  if (excludedUserId !== null) {
    values.push(excludedUserId);

    query += " AND id <> $2";
  }

  query += " LIMIT 1";

  const result = await client.query(
    query,
    values
  );

  if (result.rows.length > 0) {
    throw createError(
      "An account with this email address already exists.",
      409
    );
  }
};

// ==========================================
// AUDIT LOGGING
// ==========================================

const logUserActivity = async ({
  client,
  req,
  action,
  recordId,
  details = {},
}) => {
  return createAuditLog({
    userId: req.user.id,

    action,

    tableName: "users",

    recordId,

    details: {
      role: "admin",
      ...details,
      status: "success",
    },

    db: client,
  });
};

// ==========================================
// USER LIST FILTERS
// ==========================================

const buildUserFilters = (query) => {
  const conditions = [];

  const values = [];

  if (
    query.search !== undefined &&
    query.search !== ""
  ) {
    if (
      typeof query.search !== "string" ||
      query.search.length > 150
    ) {
      throw createError(
        "Invalid search value."
      );
    }

    const search = query.search.trim();

    if (search) {
      values.push(`%${search}%`);

      conditions.push(`
        (
          full_name ILIKE $${values.length}
          OR email ILIKE $${values.length}
        )
      `);
    }
  }

  if (
    query.role !== undefined &&
    query.role !== ""
  ) {
    if (!validRole(query.role)) {
      throw createError(
        "Invalid role filter."
      );
    }

    values.push(query.role);

    conditions.push(
      `role = $${values.length}`
    );
  }

  if (
    query.is_active !== undefined &&
    query.is_active !== ""
  ) {
    if (
      query.is_active !== "true" &&
      query.is_active !== "false"
    ) {
      throw createError(
        "Invalid account status filter."
      );
    }

    values.push(
      query.is_active === "true"
    );

    conditions.push(
      `is_active = $${values.length}`
    );
  }

  if (
    query.must_change_password !== undefined &&
    query.must_change_password !== ""
  ) {
    if (
      query.must_change_password !== "true" &&
      query.must_change_password !== "false"
    ) {
      throw createError(
        "Invalid password change filter."
      );
    }

    values.push(
      query.must_change_password === "true"
    );

    conditions.push(
      `must_change_password = $${values.length}`
    );
  }

  return {
    where:
      conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : "",

    values,
  };
};

// ==========================================
// PAGINATION VALIDATION
// ==========================================

const validatePagination = (query) => {
  const rawPage = query.page ?? "1";

  const rawLimit = query.limit ?? "20";

  if (
    typeof rawPage !== "string" ||
    typeof rawLimit !== "string" ||
    !/^[1-9]\d*$/.test(rawPage) ||
    !/^[1-9]\d*$/.test(rawLimit)
  ) {
    throw createError(
      "Invalid pagination parameters."
    );
  }

  const page = Number(rawPage);

  const limit = Number(rawLimit);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000
  ) {
    throw createError(
      "Invalid page number."
    );
  }

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_PAGE_SIZE
  ) {
    throw createError(
      "Page size must be between 1 and 100."
    );
  }

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
};

// ==========================================
// GET ALL USERS
// GET /api/users
// ==========================================

export const getUsers = async (req, res) => {
  try {
    requireAdmin(req);

    const {
      page,
      limit,
      offset,
    } = validatePagination(req.query);

    const {
      where,
      values,
    } = buildUserFilters(req.query);

    const result = await withTransaction(
      async (client) => {
        await client.query(
          "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const countResult =
          await client.query(
            `
              SELECT COUNT(*) AS total
              FROM public.users
              ${where}
            `,
            values
          );

        const total = Number(
          countResult.rows[0].total
        );

        const usersResult =
          await client.query(
            `
              SELECT ${SAFE_USER_FIELDS}
              FROM public.users
              ${where}
              ORDER BY created_at DESC, id DESC
              LIMIT $${values.length + 1}
              OFFSET $${values.length + 2}
            `,
            [...values, limit, offset]
          );

        return {
          total,
          users: usersResult.rows,
        };
      }
    );

    return res.status(200).json({
      success: true,

      count: result.users.length,

      pagination: {
        page,
        limit,
        total: result.total,

        total_pages: Math.ceil(
          result.total / limit
        ),
      },

      users: result.users,
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to retrieve user accounts."
    );
  }
};

// ==========================================
// GET USER SUMMARY
// GET /api/users/summary
// ==========================================

export const getUsersSummary = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const result = await pool.query(`
      SELECT
        COUNT(*)::integer AS total_users,

        COUNT(*) FILTER (
          WHERE is_active = true
        )::integer AS active_users,

        COUNT(*) FILTER (
          WHERE is_active = false
        )::integer AS inactive_users,

        COUNT(*) FILTER (
          WHERE role = 'admin'
        )::integer AS administrators,

        COUNT(*) FILTER (
          WHERE role = 'admin'
            AND is_active = true
        )::integer AS active_administrators,

        COUNT(*) FILTER (
          WHERE role = 'pastor'
        )::integer AS pastors,

        COUNT(*) FILTER (
          WHERE role = 'accountant'
        )::integer AS accountants,

        COUNT(*) FILTER (
          WHERE role = 'secretary'
        )::integer AS secretaries,

        COUNT(*) FILTER (
          WHERE role = 'worker'
        )::integer AS workers,

        COUNT(*) FILTER (
          WHERE must_change_password = true
        )::integer AS password_change_required

      FROM public.users
    `);

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to retrieve user statistics."
    );
  }
};

// ==========================================
// GET INDIVIDUAL USER
// GET /api/users/:id
// ==========================================

export const getUserById = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const userId = validateTargetId(
      req.params.id
    );

    const result = await pool.query(
      `
        SELECT ${SAFE_USER_FIELDS}
        FROM public.users
        WHERE id = $1
      `,
      [userId]
    );

    if (result.rows.length === 0) {
      throw createError(
        "User account not found.",
        404
      );
    }

    return res.status(200).json({
      success: true,
      user: result.rows[0],
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to retrieve user account."
    );
  }
};

// ==========================================
// CREATE USER
// POST /api/users
// ==========================================

export const createUser = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    validateBody(req.body, [
      "full_name",
      "email",
      "password",
      "role",
    ]);

    const {
      full_name,
      email,
      password,
      role = "worker",
    } = req.body;

    if (!validFullName(full_name)) {
      throw createError(
        "A valid full name is required."
      );
    }

    const normalizedEmail =
      normalizeEmail(email);

    if (!validEmail(normalizedEmail)) {
      throw createError(
        "A valid email address is required."
      );
    }

    if (!validRole(role)) {
      throw createError(
        "Invalid user role."
      );
    }

    validatePassword(password);

    const passwordHash = await bcrypt.hash(
      password,
      BCRYPT_ROUNDS
    );

    const user = await withTransaction(
      async (client) => {
        await lockAdministrator(client, req);

        await ensureEmailAvailable(
          client,
          normalizedEmail
        );

        const result = await client.query(
          `
            INSERT INTO public.users (
              full_name,
              email,
              password_hash,
              role,
              is_active,
              token_version,
              must_change_password,
              password_changed_at
            )
            VALUES (
              $1,
              $2,
              $3,
              $4,
              true,
              0,
              true,
              CURRENT_TIMESTAMP
            )
            RETURNING ${SAFE_USER_FIELDS}
          `,
          [
            full_name.trim(),
            normalizedEmail,
            passwordHash,
            role,
          ]
        );

        const createdUser = result.rows[0];

        await logUserActivity({
          client,
          req,

          action: "USER_CREATED",

          recordId: createdUser.id,

          details: {
            assigned_role: role,
            is_active: true,
            password_change_required: true,
          },
        });

        return createdUser;
      }
    );

    return res.status(201).json({
      success: true,

      message:
        "User account created successfully. The user must change their password on first login.",

      user,
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to create user account."
    );
  }
};

// ==========================================
// UPDATE USER INFORMATION
// PATCH /api/users/:id
// ==========================================

export const updateUser = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const userId = validateTargetId(
      req.params.id
    );

    validateBody(req.body, [
      "full_name",
      "email",
    ]);

    const hasName = hasOwn(
      req.body,
      "full_name"
    );

    const hasEmail = hasOwn(
      req.body,
      "email"
    );

    if (!hasName && !hasEmail) {
      throw createError(
        "No account information was provided."
      );
    }

    if (
      hasName &&
      !validFullName(req.body.full_name)
    ) {
      throw createError(
        "A valid full name is required."
      );
    }

    const normalizedEmail = hasEmail
      ? normalizeEmail(req.body.email)
      : null;

    if (
      hasEmail &&
      !validEmail(normalizedEmail)
    ) {
      throw createError(
        "A valid email address is required."
      );
    }

    const result = await withTransaction(
      async (client) => {
        await lockAdministrator(client, req);

        const targetUser =
          await lockTargetUser(
            client,
            userId
          );

        const nextName = hasName
          ? req.body.full_name.trim()
          : targetUser.full_name;

        const nextEmail = hasEmail
          ? normalizedEmail
          : targetUser.email;

        const changedFields = [];

        if (nextName !== targetUser.full_name) {
          changedFields.push("full_name");
        }

        const emailChanged =
          nextEmail !== targetUser.email;

        if (emailChanged) {
          changedFields.push("email");

          ensureTokenVersionAvailable(
            targetUser
          );

          await ensureEmailAvailable(
            client,
            nextEmail,
            userId
          );
        }

        if (changedFields.length === 0) {
          const existing =
            await client.query(
              `
                SELECT ${SAFE_USER_FIELDS}
                FROM public.users
                WHERE id = $1
              `,
              [userId]
            );

          return {
            user: existing.rows[0],
            changed: false,
            sessionsInvalidated: false,
          };
        }

        const updateResult =
          await client.query(
            `
              UPDATE public.users
              SET
                full_name = $1,
                email = $2,
                token_version =
                  token_version + $3
              WHERE id = $4
              RETURNING ${SAFE_USER_FIELDS}
            `,
            [
              nextName,
              nextEmail,
              emailChanged ? 1 : 0,
              userId,
            ]
          );

        await logUserActivity({
          client,
          req,

          action: "USER_UPDATED",

          recordId: userId,

          details: {
            updated_fields: changedFields,
            sessions_invalidated:
              emailChanged,
          },
        });

        return {
          user: updateResult.rows[0],
          changed: true,
          sessionsInvalidated: emailChanged,
        };
      }
    );

    return res.status(200).json({
      success: true,

      message: result.changed
        ? "User information updated successfully."
        : "No changes were required.",

      user: result.user,

      changed: result.changed,

      sessions_invalidated:
        result.sessionsInvalidated,

      requires_login:
        result.sessionsInvalidated &&
        sameId(userId, req.user.id),
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to update user information."
    );
  }
};

// ==========================================
// CHANGE USER ROLE
// PATCH /api/users/:id/role
// ==========================================

export const updateUserRole = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const userId = validateTargetId(
      req.params.id
    );

    validateBody(req.body, ["role"]);

    const { role } = req.body;

    if (!validRole(role)) {
      throw createError(
        "Invalid user role."
      );
    }

    const result = await withTransaction(
      async (client) => {
        await lockAdministrator(client, req);

        const targetUser =
          await lockTargetUser(
            client,
            userId
          );

        if (
          sameId(userId, req.user.id) &&
          role !== "admin"
        ) {
          throw createError(
            "Administrators cannot demote their own accounts.",
            409
          );
        }

        if (targetUser.role === role) {
          const existing =
            await client.query(
              `
                SELECT ${SAFE_USER_FIELDS}
                FROM public.users
                WHERE id = $1
              `,
              [userId]
            );

          return {
            user: existing.rows[0],
            changed: false,
          };
        }

        if (
          targetUser.role === "admin" &&
          role !== "admin"
        ) {
          await ensureAnotherActiveAdmin(
            client,
            targetUser
          );
        }

        ensureTokenVersionAvailable(
          targetUser
        );

        const updateResult =
          await client.query(
            `
              UPDATE public.users
              SET
                role = $1,
                token_version =
                  token_version + 1
              WHERE id = $2
              RETURNING ${SAFE_USER_FIELDS}
            `,
            [role, userId]
          );

        await logUserActivity({
          client,
          req,

          action: "USER_ROLE_CHANGED",

          recordId: userId,

          details: {
            previous_role: targetUser.role,
            new_role: role,
            sessions_invalidated: true,
          },
        });

        return {
          user: updateResult.rows[0],
          changed: true,
        };
      }
    );

    return res.status(200).json({
      success: true,

      message: result.changed
        ? "User role updated successfully."
        : "The user already has this role.",

      user: result.user,

      changed: result.changed,

      sessions_invalidated:
        result.changed,
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to update user role."
    );
  }
};

// ==========================================
// ACTIVATE OR DEACTIVATE USER
// PATCH /api/users/:id/status
// ==========================================

export const updateUserStatus = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const userId = validateTargetId(
      req.params.id
    );

    validateBody(req.body, ["is_active"]);

    const { is_active } = req.body;

    if (typeof is_active !== "boolean") {
      throw createError(
        "Account status must be true or false."
      );
    }

    const result = await withTransaction(
      async (client) => {
        await lockAdministrator(client, req);

        const targetUser =
          await lockTargetUser(
            client,
            userId
          );

        if (
          sameId(userId, req.user.id) &&
          is_active === false
        ) {
          throw createError(
            "Administrators cannot deactivate their own accounts.",
            409
          );
        }

        if (
          targetUser.is_active === is_active
        ) {
          const existing =
            await client.query(
              `
                SELECT ${SAFE_USER_FIELDS}
                FROM public.users
                WHERE id = $1
              `,
              [userId]
            );

          return {
            user: existing.rows[0],
            changed: false,
          };
        }

        if (is_active === false) {
          await ensureAnotherActiveAdmin(
            client,
            targetUser
          );
        }

        ensureTokenVersionAvailable(
          targetUser
        );

        const updateResult =
          await client.query(
            `
              UPDATE public.users
              SET
                is_active = $1,
                token_version =
                  token_version + 1
              WHERE id = $2
              RETURNING ${SAFE_USER_FIELDS}
            `,
            [is_active, userId]
          );

        await logUserActivity({
          client,
          req,

          action: is_active
            ? "USER_ACTIVATED"
            : "USER_DEACTIVATED",

          recordId: userId,

          details: {
            previous_status:
              targetUser.is_active,

            new_status: is_active,

            target_role: targetUser.role,

            sessions_invalidated: true,
          },
        });

        return {
          user: updateResult.rows[0],
          changed: true,
        };
      }
    );

    return res.status(200).json({
      success: true,

      message: !result.changed
        ? "The account already has this status."
        : is_active
        ? "User account activated successfully."
        : "User account deactivated successfully.",

      user: result.user,

      changed: result.changed,

      sessions_invalidated:
        result.changed,
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to update account status."
    );
  }
};

// ==========================================
// ADMINISTRATIVE PASSWORD RESET
// PATCH /api/users/:id/reset-password
// ==========================================

export const resetUserPassword = async (
  req,
  res
) => {
  try {
    requireAdmin(req);

    const userId = validateTargetId(
      req.params.id
    );

    validateBody(req.body, [
      "new_password",
      "confirm_password",
    ]);

    const {
      new_password,
      confirm_password,
    } = req.body;

    if (sameId(userId, req.user.id)) {
      throw createError(
        "Use the Change Password feature to update your own password.",
        409
      );
    }

    validatePassword(new_password);

    if (new_password !== confirm_password) {
      throw createError(
        "Passwords do not match."
      );
    }

    const passwordHash = await bcrypt.hash(
      new_password,
      BCRYPT_ROUNDS
    );

    const user = await withTransaction(
      async (client) => {
        await lockAdministrator(client, req);

        const targetUser =
          await lockTargetUser(
            client,
            userId
          );

        ensureTokenVersionAvailable(
          targetUser
        );

        const existingPassword =
          await client.query(
            `
              SELECT password_hash
              FROM public.users
              WHERE id = $1
            `,
            [userId]
          );

        const samePassword =
          await bcrypt.compare(
            new_password,
            existingPassword.rows[0]
              .password_hash
          );

        if (samePassword) {
          throw createError(
            "The temporary password must differ from the current password."
          );
        }

        const updateResult =
          await client.query(
            `
              UPDATE public.users
              SET
                password_hash = $1,
                password_changed_at =
                  CURRENT_TIMESTAMP,
                must_change_password = true,
                token_version =
                  token_version + 1
              WHERE id = $2
              RETURNING ${SAFE_USER_FIELDS}
            `,
            [passwordHash, userId]
          );

        await logUserActivity({
          client,
          req,

          action: "USER_PASSWORD_RESET",

          recordId: userId,

          details: {
            target_role: targetUser.role,
            sessions_invalidated: true,
            password_change_required: true,
          },
        });

        return updateResult.rows[0];
      }
    );

    return res.status(200).json({
      success: true,

      message:
        "Password reset successfully. The user must change their password on the next login.",

      user,

      sessions_invalidated: true,

      must_change_password: true,
    });
  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to reset user password."
    );
  }
};