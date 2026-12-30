
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// ==========================================
// VALIDATION HELPERS
// ==========================================

const validId = (value) => {
  const text = String(value ?? "");

  return (
    /^[1-9]\d*$/.test(text) &&
    text.length <= 19 &&
    BigInt(text) <= 9223372036854775807n
  );
};

const validTokenVersion = (value) => {
  return (
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2147483647
  );
};

// ==========================================
// AUDIT RESOURCE CONFIGURATION
// ==========================================

const AUDIT_RESOURCES = {
  "/api/pastoral-care": "pastoral_care_records",
  "/api/members": "members",
  "/api/services": "services",
  "/api/attendance": "attendance",
  "/api/finances": "finances",
  "/api/events": "events",
  "/api/event-registrations": "event_registrations",
  "/api/users": "users",
  "/api/audit-logs": "audit_logs",
};

// ==========================================
// IDENTIFY AUDIT RESOURCE
// ==========================================

const getAuditResource = (req) => {
  const baseUrl = (req.baseUrl || "")
    .replace(/\/+$/, "")
    .toLowerCase();

  const requestPath = (req.path || "")
    .replace(/\/+$/, "")
    .toLowerCase();

  const matchedRoute = Object.keys(AUDIT_RESOURCES)
    .sort((a, b) => b.length - a.length)
    .find(
      (route) =>
        baseUrl === route ||
        baseUrl.startsWith(`${route}/`)
    );

  const isPastoralCare =
    matchedRoute === "/api/pastoral-care";

  const isAuditExport =
    matchedRoute === "/api/audit-logs" &&
    requestPath === "/export" &&
    req.method === "POST";

  return {
    module: matchedRoute || "unmapped_resource",

    tableName: matchedRoute
      ? AUDIT_RESOURCES[matchedRoute]
      : null,

    isPastoralCare,
    isAuditExport,
  };
};

// ==========================================
// PASSWORD CHANGE ROUTE EXEMPTION
// ==========================================

const isPasswordChangeRequest = (req) => {
  const baseUrl = (req.baseUrl || "")
    .replace(/\/+$/, "")
    .toLowerCase();

  const requestPath = (req.path || "")
    .replace(/\/+$/, "")
    .toLowerCase();

  return (
    baseUrl === "/api/auth" &&
    requestPath === "/change-password" &&
    req.method === "PATCH"
  );
};

// ==========================================
// SAFE SECURITY AUDIT HELPER
// ==========================================

const logSecurityEvent = async ({
  userId,
  action,
  tableName = "users",
  recordId = null,
  details = {},
}) => {
  try {
    await createAuditLog({
      userId,
      action,
      tableName,
      recordId,
      details,
    });

  } catch (error) {
    console.error(
      "Security audit logging failed:",
      error.code || "UNKNOWN_ERROR"
    );
  }
};

// ==========================================
// AUTHENTICATION MIDDLEWARE
// ==========================================

export const protect = async (req, res, next) => {
  try {
    // ==========================================
    // VERIFY AUTHORIZATION HEADER
    // ==========================================

    const authHeader = req.headers.authorization;

    if (
      !authHeader ||
      !authHeader.startsWith("Bearer ")
    ) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication required. Please log in.",
      });
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication token is missing.",
      });
    }

    // ==========================================
    // VERIFY JWT CONFIGURATION
    // ==========================================

    if (!process.env.JWT_SECRET) {
      console.error(
        "JWT_SECRET is not configured."
      );

      return res.status(500).json({
        success: false,
        message:
          "Authentication service is unavailable.",
      });
    }

    // ==========================================
    // VERIFY JWT SIGNATURE AND EXPIRATION
    // ==========================================

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ["HS256"],
      }
    );

    // ==========================================
    // VALIDATE JWT PAYLOAD
    // ==========================================

    if (
      !decoded ||
      typeof decoded !== "object" ||
      !validId(decoded.id) ||
      !Number.isInteger(decoded.exp)
    ) {
      return res.status(401).json({
        success: false,
        message:
          "Invalid authentication token.",
      });
    }

    // ==========================================
    // VERIFY TOKEN VERSION CLAIM
    // ==========================================

    if (
      !validTokenVersion(
        decoded.token_version
      )
    ) {
      return res.status(401).json({
        success: false,
        code: "SESSION_INVALID",
        message:
          "Your session is no longer valid. Please log in again.",
      });
    }

    // ==========================================
    // RETRIEVE CURRENT USER FROM DATABASE
    // ==========================================

    const result = await pool.query(
      `SELECT
        id,
        full_name,
        email,
        role,
        is_active,
        token_version,
        must_change_password,
        password_changed_at,
        last_login_at
      FROM public.users
      WHERE id = $1
      LIMIT 1`,
      [decoded.id]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message:
          "User account no longer exists.",
      });
    }

    const user = result.rows[0];

    // ==========================================
    // BLOCK INACTIVE ACCOUNTS
    // ==========================================

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_DEACTIVATED",
        message:
          "Your account has been deactivated.",
      });
    }

    // ==========================================
    // VERIFY CURRENT TOKEN VERSION
    // ==========================================

    if (
      !validTokenVersion(user.token_version) ||
      decoded.token_version !==
        user.token_version
    ) {
      await logSecurityEvent({
        userId: user.id,
        action: "SESSION_REVOKED_ACCESS_DENIED",
        recordId: user.id,
        details: {
          role: user.role,
          reason: "token_version_mismatch",
          status: "denied",
        },
      });

      return res.status(401).json({
        success: false,
        code: "SESSION_REVOKED",
        message:
          "Your session has been revoked. Please log in again.",
      });
    }

    // ==========================================
    // ATTACH CURRENT USER INFORMATION
    // ==========================================

    // Always use the current database role,
    // rather than trusting the role in the JWT.

    req.user = {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      is_active: user.is_active,
      token_version: user.token_version,
      must_change_password:
        user.must_change_password === true,
      password_changed_at:
        user.password_changed_at,
      last_login_at:
        user.last_login_at,
    };

    // ==========================================
    // ENFORCE MANDATORY PASSWORD CHANGE
    // ==========================================

    if (
      req.user.must_change_password &&
      !isPasswordChangeRequest(req)
    ) {
      const resource = getAuditResource(req);

      await logSecurityEvent({
        userId: user.id,
        action: "PASSWORD_CHANGE_REQUIRED",
        tableName: resource.tableName || "users",
        details: {
          role: user.role,
          module: resource.module,
          method: req.method,
          reason: "mandatory_password_change",
          status: "denied",
        },
      });

      return res.status(403).json({
        success: false,
        code: "PASSWORD_CHANGE_REQUIRED",
        message:
          "You must change your password before accessing this resource.",
        must_change_password: true,
      });
    }

    // ==========================================
    // AUTHENTICATION SUCCESSFUL
    // ==========================================

    return next();

  } catch (error) {
    // ==========================================
    // HANDLE JWT ERRORS
    // ==========================================

    if (
      [
        "JsonWebTokenError",
        "TokenExpiredError",
        "NotBeforeError",
      ].includes(error.name)
    ) {
      return res.status(401).json({
        success: false,
        message:
          "Invalid or expired authentication token.",
      });
    }

    console.error(
      "Authentication middleware error:",
      error.code || "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to verify authentication.",
    });
  }
};

// ==========================================
// ROLE-BASED AUTHORIZATION MIDDLEWARE
// ==========================================

export const authorize =
  (...allowedRoles) =>
  async (req, res, next) => {

    // ==========================================
    // VERIFY AUTHENTICATED USER
    // ==========================================

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message:
          "Please authenticate first.",
      });
    }

    // ==========================================
    // VERIFY ALLOWED ROLE
    // ==========================================

    if (
      allowedRoles.includes(req.user.role)
    ) {
      return next();
    }

    // ==========================================
    // RECORD UNAUTHORIZED ACCESS
    // ==========================================

    try {
      const resource = getAuditResource(req);

      let action = "ROLE_ACCESS_DENIED";

      if (resource.isPastoralCare) {
        action = "PASTORAL_CARE_ACCESS_DENIED";
      }

      if (resource.isAuditExport) {
        action = "AUDIT_LOGS_EXPORT_DENIED";
      }

      const details = {
        role: req.user.role,
        allowed_roles: allowedRoles,
        module: resource.module,
        method: req.method,
        reason: "insufficient_permissions",
        denial_level: "role",
        status: "denied",
      };

      // ==========================================
      // AUDIT EXPORT DENIAL METADATA
      // ==========================================

      if (resource.isAuditExport) {
        const requestedScope = req.body?.scope;

        details.operation = "export";
        details.export_format = "csv";
        details.http_status = 403;

        details.export_scope = [
          "current_page",
          "all_filtered",
        ].includes(requestedScope)
          ? requestedScope
          : null;
      }

      await createAuditLog({
        userId: req.user.id,
        action,
        tableName: resource.tableName,
        recordId: null,
        details,
      });

    } catch (error) {
      console.error(
        "Authorization audit logging failed:",
        error.code || "UNKNOWN_ERROR"
      );
    }

    // ==========================================
    // DENY UNAUTHORIZED REQUEST
    // ==========================================

    return res.status(403).json({
      success: false,
      message:
        "You do not have permission to access this resource.",
    });
  };
