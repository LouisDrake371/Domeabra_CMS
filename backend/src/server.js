import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import morgan from "morgan";

import pool from "./config/db.js";

import {
  protect,
  authorize,
} from "./middleware/authMiddleware.js";

// ======================================================
// IMPORT API ROUTES
// ======================================================

import authRoutes from "./routes/authRoutes.js";
import memberRoutes from "./routes/memberRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import serviceRoutes from "./routes/serviceRoutes.js";
import financeRoutes from "./routes/financeRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import eventRegistrationRoutes from "./routes/eventRegistrationRoutes.js";
import pastoralCareRoutes from "./routes/pastoralCareRoutes.js";
import auditRoutes from "./routes/auditRoutes.js";
import usersRoutes from "./routes/usersRoutes.js";
import departmentsRoutes from "./routes/departmentsRoutes.js";
import reportsRoutes from "./routes/reportsRoutes.js";
import churchSettingsRoutes from "./routes/churchSettingsRoutes.js";

// Church Logo Management

import churchLogoRoutes from "./routes/churchLogoRoutes.js";

import {
  serveChurchLogo,
} from "./controllers/churchLogoController.js";

// ======================================================
// ENVIRONMENT AND EXPRESS INITIALIZATION
// ======================================================

dotenv.config();

const app = express();

const PORT = process.env.PORT || 5000;

const ALLOWED_ORIGINS = [
  "http://localhost:5173",
  process.env.CLIENT_URL || "https://louisdrake371.github.io",
];

// ======================================================
// SECURITY MIDDLEWARE
// ======================================================

app.disable("x-powered-by");

app.use(helmet());

// ======================================================
// CORS CONFIGURATION
// ======================================================

app.use(
  cors({
    origin: ALLOWED_ORIGINS,

    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],

    exposedHeaders: [
      "Content-Disposition",
    ],
  })
);

// ======================================================
// GENERAL MIDDLEWARE
// ======================================================

app.use(
  express.json({
    limit: "1mb",
  })
);

app.use(
  express.urlencoded({
    extended: true,

    limit: "1mb",
  })
);

app.use(morgan("dev"));

// ======================================================
// WELCOME ROUTE
// ======================================================

app.get("/", (req, res) => {
  return res.status(200).json({
    success: true,

    message:
      "Welcome to Domeabra Church Management System API",
  });
});

// ======================================================
// BACKEND HEALTH CHECK
// ======================================================

app.get("/api/health", (req, res) => {
  return res.status(200).json({
    success: true,

    message:
      "Domeabra backend is running successfully",

    timestamp:
      new Date().toISOString(),
  });
});

// ======================================================
// POSTGRESQL HEALTH CHECK
// ======================================================

app.get("/api/db-health", async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT
        current_database() AS database,

        NOW() AS server_time
      `
    );

    return res.status(200).json({
      success: true,

      message:
        "PostgreSQL connection successful",

      database:
        result.rows[0].database,

      serverTime:
        result.rows[0].server_time,
    });

  } catch (error) {
    console.error(
      "Database connection error:",

      error.code ||
        error.name ||
        "UNKNOWN_ERROR"
    );

    return res.status(500).json({
      success: false,

      message:
        "Unable to connect to PostgreSQL",
    });
  }
});

// ======================================================
// AUTHENTICATION API
// ======================================================

app.use(
  "/api/auth",
  authRoutes
);

// ======================================================
// MEMBERS MANAGEMENT API
// ======================================================

app.use(
  "/api/members",
  memberRoutes
);

// ======================================================
// DASHBOARD API
// ======================================================

app.use(
  "/api/dashboard",
  dashboardRoutes
);

// ======================================================
// ATTENDANCE MANAGEMENT API
// ======================================================

app.use(
  "/api/attendance",
  attendanceRoutes
);

// ======================================================
// CHURCH SERVICES API
// ======================================================

app.use(
  "/api/services",
  serviceRoutes
);

// ======================================================
// FINANCIAL MANAGEMENT API
// ======================================================

app.use(
  "/api/finances",
  financeRoutes
);

// ======================================================
// EVENTS MANAGEMENT API
// ======================================================

app.use(
  "/api/events",
  eventRoutes
);

// ======================================================
// EVENT REGISTRATION API
// ======================================================

app.use(
  "/api/event-registrations",
  eventRegistrationRoutes
);

// ======================================================
// PASTORAL CARE API
// ======================================================

app.use(
  "/api/pastoral-care",
  pastoralCareRoutes
);

// ======================================================
// AUDIT LOGS API
// ======================================================

app.use(
  "/api/audit-logs",
  auditRoutes
);

// ======================================================
// USER MANAGEMENT API
// ======================================================

app.use(
  "/api/users",
  usersRoutes
);

// ======================================================
// DEPARTMENTS MANAGEMENT API
// ======================================================

app.use(
  "/api/departments",
  departmentsRoutes
);

// ======================================================
// REPORTS AND ANALYTICS API
// ======================================================

app.use(
  "/api/reports",
  reportsRoutes
);

// ======================================================
// CHURCH SETTINGS API
// ======================================================

app.use(
  "/api/church-settings",
  churchSettingsRoutes
);

// ======================================================
// CHURCH LOGO MANAGEMENT API
// ======================================================

// GET    /api/church-logo/branding
// POST   /api/church-logo
// DELETE /api/church-logo

app.use(
  "/api/church-logo",
  churchLogoRoutes
);

// ======================================================
// SECURE PUBLIC CHURCH LOGO DELIVERY
// ======================================================

// Serve only the currently configured church logo.
//
// The controller validates the filename and confirms
// that it matches the current database record.
//
// Do not expose the entire uploads directory
// through express.static().

app.get(
  "/uploads/church-logos/:filename",

  serveChurchLogo
);

// ======================================================
// AUTHENTICATED USER PROFILE
// ======================================================

app.get(
  "/api/profile",

  protect,

  (req, res) => {
    res.set(
      "Cache-Control",
      "private, no-store"
    );

    return res.status(200).json({
      success: true,

      message:
        "Authenticated user profile",

      user: req.user,
    });
  }
);

// ======================================================
// ADMINISTRATOR-ONLY ROUTE
// ======================================================

app.get(
  "/api/admin",

  protect,

  authorize("admin"),

  (req, res) => {
    res.set(
      "Cache-Control",
      "private, no-store"
    );

    return res.status(200).json({
      success: true,

      message:
        "Welcome to the Domeabra administration area",

      user: req.user,
    });
  }
);

// ======================================================
// UNKNOWN API ROUTES
// ======================================================

// This must remain after all registered routes.

app.use((req, res) => {
  return res.status(404).json({
    success: false,

    message:
      "API route not found",

    requestedUrl:
      req.originalUrl,
  });
});

// ======================================================
// GLOBAL ERROR HANDLER
// ======================================================

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Invalid JSON request.

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,

      message:
        "Invalid JSON request body.",
    });
  }

  // Request body size exceeded.

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      success: false,

      message:
        "Request body exceeds the permitted size.",
    });
  }

  // Other unexpected server errors.

  console.error(
    "Server error:",

    err.code ||
      err.name ||
      "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,

    message:
      "Internal server error",
  });
});

// ======================================================
// START DOMEABRA SERVER
// ======================================================

app.listen(PORT, () => {
  console.log(
    "------------------------------------"
  );

  console.log(
    "DOMEABRA CHURCH MANAGEMENT SYSTEM"
  );

  console.log(
    "------------------------------------"
  );

  console.log(
    `Server running on port ${PORT}`
  );

  console.log(
    `API URL: http://localhost:${PORT}`
  );

  console.log(
    `Authentication: http://localhost:${PORT}/api/auth`
  );

  console.log(
    `Reports: http://localhost:${PORT}/api/reports`
  );

  console.log(
    `Church Settings: http://localhost:${PORT}/api/church-settings`
  );

  console.log(
    `Church Logo: http://localhost:${PORT}/api/church-logo/branding`
  );

  console.log(
    "------------------------------------"
  );
});