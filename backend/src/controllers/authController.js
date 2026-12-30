
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// ==========================================
// AUTHENTICATION CONFIGURATION
// ==========================================

const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;
const TOKEN_EXPIRATION = "1d";

// ==========================================
// VALIDATION HELPERS
// ==========================================

const normalizeEmail = (email) => {
  if (typeof email !== "string") {
    return "";
  }

  return email.trim().toLowerCase();
};

const isValidEmail = (email) => {
  return (
    typeof email === "string" &&
    email.length > 0 &&
    email.length <= 150 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
};

const validatePassword = (password) => {
  if (typeof password !== "string") {
    return "Password must be a valid string.";
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`;
  }

  if (
    Buffer.byteLength(password, "utf8") >
    MAX_PASSWORD_BYTES
  ) {
    return "Password cannot exceed 72 bytes.";
  }

  if (!password.trim()) {
    return "Password cannot contain only whitespace.";
  }

  return null;
};

// ==========================================
// SAFE USER RESPONSE
// ==========================================

const sanitizeUser = (user) => {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    is_active: user.is_active,
    must_change_password:
      user.must_change_password === true,
    password_changed_at:
      user.password_changed_at ?? null,
    last_login_at:
      user.last_login_at ?? null,
    created_at:
      user.created_at ?? null,
  };
};

// ==========================================
// GENERATE JWT TOKEN
// ==========================================

const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error(
      "JWT_SECRET is not configured."
    );
  }

  if (
    !Number.isInteger(user.token_version) ||
    user.token_version < 0
  ) {
    throw new Error(
      "Invalid user token version."
    );
  }

  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      token_version: user.token_version,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: TOKEN_EXPIRATION,
    }
  );
};

// ==========================================
// DATABASE TRANSACTION HELPER
// ==========================================

const withTransaction = async (callback) => {
  const client = await pool.connect();

  let discardClient = false;

  try {
    await client.query("BEGIN");

    const result = await callback(client);

    await client.query("COMMIT");

    return result;

  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discardClient = true;

      console.error(
        "Authentication transaction rollback failed."
      );
    }

    throw error;

  } finally {
    client.release(discardClient);
  }
};

// ==========================================
// AUDIT FAILED LOGIN
// ==========================================

const auditFailedLogin = async (
  recordId = null
) => {
  await createAuditLog({
    userId: null,
    action: "LOGIN_FAILED",
    tableName: "users",
    recordId,
    details: {
      reason: "invalid_credentials",
      status: "failed",
    },
  });
};

// ==========================================
// REGISTER USER
// ==========================================

export const registerUser = async (req, res) => {
  try {
    const {
      full_name,
      email,
      password,
    } = req.body ?? {};

    // ==========================================
    // VALIDATE FULL NAME
    // ==========================================

    if (
      typeof full_name !== "string" ||
      !full_name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Full name is required.",
      });
    }

    const normalizedName = full_name.trim();

    if (normalizedName.length > 150) {
      return res.status(400).json({
        success: false,
        message:
          "Full name cannot exceed 150 characters.",
      });
    }

    // ==========================================
    // VALIDATE EMAIL
    // ==========================================

    const normalizedEmail = normalizeEmail(email);

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid email address.",
      });
    }

    // ==========================================
    // VALIDATE PASSWORD
    // ==========================================

    const passwordError =
      validatePassword(password);

    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    // ==========================================
    // CHECK EXISTING EMAIL
    // ==========================================

    const existingUser = await pool.query(
      `SELECT id
       FROM public.users
       WHERE LOWER(TRIM(email)) = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists.",
      });
    }

    // ==========================================
    // HASH PASSWORD
    // ==========================================

    const passwordHash = await bcrypt.hash(
      password,
      BCRYPT_ROUNDS
    );

    // ==========================================
    // CREATE USER AND AUDIT RECORD
    // ==========================================

    const registration =
      await withTransaction(async (client) => {

        // Public registration always creates a worker.
        // Never accept a role supplied by the client.

        const result = await client.query(
          `INSERT INTO public.users (
            full_name,
            email,
            password_hash,
            role,
            is_active,
            token_version,
            password_changed_at,
            must_change_password
          )
          VALUES (
            $1,
            $2,
            $3,
            'worker',
            true,
            0,
            CURRENT_TIMESTAMP,
            false
          )
          RETURNING
            id,
            full_name,
            email,
            role,
            is_active,
            token_version,
            password_changed_at,
            last_login_at,
            must_change_password,
            created_at`,
          [
            normalizedName,
            normalizedEmail,
            passwordHash,
          ]
        );

        const user = result.rows[0];

        const token = generateToken(user);

        await createAuditLog({
          userId: user.id,
          action: "USER_REGISTERED",
          tableName: "users",
          recordId: user.id,
          details: {
            role: user.role,
            status: "success",
          },
          db: client,
        });

        return {
          token,
          user: sanitizeUser(user),
        };
      });

    return res.status(201).json({
      success: true,
      message:
        "Account registered successfully.",
      token: registration.token,
      user: registration.user,
    });

  } catch (error) {
    console.error(
      "Registration error:",
      error.code || "UNKNOWN_ERROR"
    );

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists.",
      });
    }

    return res.status(500).json({
      success: false,
      message:
        "Registration failed. Please try again.",
    });
  }
};

// ==========================================
// LOGIN USER
// ==========================================

export const loginUser = async (req, res) => {
  try {
    const {
      email,
      password,
    } = req.body ?? {};

    const normalizedEmail = normalizeEmail(email);

    // ==========================================
    // VALIDATE LOGIN INPUT
    // ==========================================

    if (
      !isValidEmail(normalizedEmail) ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid email and password are required.",
      });
    }

    // ==========================================
    // FIND USER
    // ==========================================

    const result = await pool.query(
      `SELECT
        id,
        full_name,
        email,
        password_hash,
        role,
        is_active,
        token_version,
        password_changed_at,
        last_login_at,
        must_change_password,
        created_at
      FROM public.users
      WHERE LOWER(TRIM(email)) = $1
      LIMIT 1`,
      [normalizedEmail]
    );

    // ==========================================
    // USER NOT FOUND
    // ==========================================

    if (result.rowCount === 0) {
      await auditFailedLogin();

      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const user = result.rows[0];

    // ==========================================
    // VERIFY PASSWORD
    // ==========================================

    const passwordMatch = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatch) {
      await auditFailedLogin(user.id);

      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // ==========================================
    // VERIFY ACCOUNT AND COMPLETE LOGIN
    // ==========================================

    const loginResult =
      await withTransaction(async (client) => {

        // Lock the current account record.
        // Prevent concurrent security changes
        // from issuing an outdated login token.

        const currentResult = await client.query(
          `SELECT
            id,
            full_name,
            email,
            password_hash,
            role,
            is_active,
            token_version,
            password_changed_at,
            last_login_at,
            must_change_password,
            created_at
          FROM public.users
          WHERE id = $1
          FOR UPDATE`,
          [user.id]
        );

        const currentUser =
          currentResult.rows[0];

        if (
          !currentUser ||
          currentUser.password_hash !==
            user.password_hash ||
          currentUser.token_version !==
            user.token_version ||
          normalizeEmail(currentUser.email) !==
            normalizedEmail
        ) {
          await createAuditLog({
            userId: null,
            action: "LOGIN_FAILED",
            tableName: "users",
            recordId: currentUser?.id ?? null,
            details: {
              reason: "credentials_changed",
              status: "failed",
            },
            db: client,
          });

          return {
            statusCode: 401,
            body: {
              success: false,
              message:
                "Invalid email or password. Please try again.",
            },
          };
        }

        // ==========================================
        // INACTIVE ACCOUNT
        // ==========================================

        if (!currentUser.is_active) {
          await createAuditLog({
            userId: currentUser.id,
            action: "LOGIN_BLOCKED",
            tableName: "users",
            recordId: currentUser.id,
            details: {
              role: currentUser.role,
              reason: "inactive_account",
              status: "blocked",
            },
            db: client,
          });

          return {
            statusCode: 403,
            body: {
              success: false,
              message:
                "Your account has been deactivated. Contact the administrator.",
            },
          };
        }

        // ==========================================
        // UPDATE LAST LOGIN
        // ==========================================

        const updatedResult = await client.query(
          `UPDATE public.users
           SET last_login_at = CURRENT_TIMESTAMP
           WHERE id = $1
           RETURNING
             id,
             full_name,
             email,
             role,
             is_active,
             token_version,
             password_changed_at,
             last_login_at,
             must_change_password,
             created_at`,
          [currentUser.id]
        );

        const updatedUser =
          updatedResult.rows[0];

        // ==========================================
        // GENERATE VERSIONED JWT
        // ==========================================

        const token =
          generateToken(updatedUser);

        // ==========================================
        // SUCCESSFUL LOGIN AUDIT
        // ==========================================

        await createAuditLog({
          userId: updatedUser.id,
          action: "LOGIN_SUCCESS",
          tableName: "users",
          recordId: updatedUser.id,
          details: {
            role: updatedUser.role,
            password_change_required:
              updatedUser.must_change_password,
            status: "success",
          },
          db: client,
        });

        return {
          statusCode: 200,
          body: {
            success: true,
            message:
              updatedUser.must_change_password
                ? "Login successful. You must change your password."
                : "Login successful.",
            token,
            user: sanitizeUser(updatedUser),
          },
        };
      });

    return res
      .status(loginResult.statusCode)
      .json(loginResult.body);

  } catch (error) {
    console.error(
      "Login error:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message:
        "Login failed. Please try again.",
    });
  }
};

// ==========================================
// CHANGE CURRENT USER PASSWORD
// ==========================================

export const changePassword = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const {
      current_password,
      new_password,
      confirm_password,
    } = req.body ?? {};

    // ==========================================
    // VALIDATE CURRENT PASSWORD
    // ==========================================

    if (
      typeof current_password !== "string" ||
      !current_password
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Current password is required.",
      });
    }

    // ==========================================
    // VALIDATE NEW PASSWORD
    // ==========================================

    const passwordError =
      validatePassword(new_password);

    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    if (new_password !== confirm_password) {
      return res.status(400).json({
        success: false,
        message:
          "New password and confirmation do not match.",
      });
    }

    // ==========================================
    // FIND CURRENT USER
    // ==========================================

    const result = await pool.query(
      `SELECT
        id,
        password_hash,
        role,
        is_active,
        token_version
      FROM public.users
      WHERE id = $1
      LIMIT 1`,
      [req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message:
          "Your account has been deactivated.",
      });
    }

    // ==========================================
    // VERIFY CURRENT PASSWORD
    // ==========================================

    const passwordMatch = await bcrypt.compare(
      current_password,
      user.password_hash
    );

    if (!passwordMatch) {
      await createAuditLog({
        userId: user.id,
        action: "PASSWORD_CHANGE_FAILED",
        tableName: "users",
        recordId: user.id,
        details: {
          role: user.role,
          reason: "incorrect_current_password",
          status: "failed",
        },
      });

      return res.status(400).json({
        success: false,
        message:
          "Current password is incorrect.",
      });
    }

    // ==========================================
    // PREVENT PASSWORD REUSE
    // ==========================================

    const samePassword = await bcrypt.compare(
      new_password,
      user.password_hash
    );

    if (samePassword) {
      return res.status(400).json({
        success: false,
        message:
          "New password must differ from your current password.",
      });
    }

    // ==========================================
    // HASH NEW PASSWORD
    // ==========================================

    const newPasswordHash = await bcrypt.hash(
      new_password,
      BCRYPT_ROUNDS
    );

    // ==========================================
    // UPDATE PASSWORD AND INVALIDATE SESSIONS
    // ==========================================

    const passwordResult =
      await withTransaction(async (client) => {

        const updatedResult = await client.query(
          `UPDATE public.users
           SET
             password_hash = $1,
             password_changed_at =
               CURRENT_TIMESTAMP,
             must_change_password = false,
             token_version = token_version + 1
           WHERE id = $2
             AND is_active = true
             AND password_hash = $3
             AND token_version = $4
             AND token_version = $5
           RETURNING
             id,
             full_name,
             email,
             role,
             is_active,
             token_version,
             password_changed_at,
             last_login_at,
             must_change_password,
             created_at`,
          [
            newPasswordHash,
            user.id,
            user.password_hash,
            user.token_version,
            req.user.token_version,
          ]
        );

        if (updatedResult.rowCount === 0) {
          return {
            statusCode: 409,
            body: {
              success: false,
              message:
                "Your account or credentials have changed. Please log in again.",
            },
          };
        }

        const updatedUser =
          updatedResult.rows[0];

        // ==========================================
        // AUDIT SUCCESSFUL PASSWORD CHANGE
        // ==========================================

        await createAuditLog({
          userId: updatedUser.id,
          action: "PASSWORD_CHANGED",
          tableName: "users",
          recordId: updatedUser.id,
          details: {
            role: updatedUser.role,
            sessions_invalidated: true,
            password_change_required: false,
            status: "success",
          },
          db: client,
        });

        return {
          statusCode: 200,
          body: {
            success: true,
            message:
              "Password changed successfully. Please log in again.",
            requires_login: true,
          },
        };
      });

    return res
      .status(passwordResult.statusCode)
      .json(passwordResult.body);

  } catch (error) {
    console.error(
      "Password change error:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to change password. Please try again.",
    });
  }
};
