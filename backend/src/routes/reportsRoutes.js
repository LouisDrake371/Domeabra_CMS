
import express from "express";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

import {
  getReportsSummary,
  getMembershipReport,
  getAttendanceReport,
  getFinanceReport,
  getDepartmentsReport,
  getEventsReport,
  getPastoralCareReport,
  exportReport,
} from "../controllers/reportsController.js";

const router = express.Router();

/* =====================================================
   DOMEABRA CHURCH MANAGEMENT SYSTEM
   REPORTS AND ANALYTICS API ROUTES
===================================================== */


/* =====================================================
   ROLE-BASED ACCESS PERMISSIONS
===================================================== */

const REPORT_ACCESS_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
];

const MEMBERSHIP_REPORT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const ATTENDANCE_REPORT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const FINANCE_REPORT_ROLES = [
  "admin",
  "accountant",
];

const DEPARTMENT_REPORT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const EVENT_REPORT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const PASTORAL_REPORT_ROLES = [
  "admin",
  "pastor",
];


/* =====================================================
   PREVENT CACHING OF CONFIDENTIAL REPORTS
===================================================== */

router.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );

  res.setHeader("Pragma", "no-cache");

  res.setHeader("Expires", "0");

  next();
});


/* =====================================================
   AUTHENTICATION

   Every reports endpoint requires:
   - Valid JWT token
   - Active user account
   - Valid token version
   - Completed mandatory password change
===================================================== */

router.use(protect);


/* =====================================================
   1. CONSOLIDATED REPORTS SUMMARY

   GET /api/reports/summary

   Access:
   Administrator, Pastor, Accountant, Secretary

   The controller returns only reports authorized
   for the authenticated user's role.
===================================================== */

router.get(
  "/summary",
  authorize(...REPORT_ACCESS_ROLES),
  getReportsSummary
);


/* =====================================================
   2. MEMBERSHIP REPORT

   GET /api/reports/membership

   Access:
   Administrator, Pastor, Secretary

   Supported query parameters:
   - start_date
   - end_date
===================================================== */

router.get(
  "/membership",
  authorize(...MEMBERSHIP_REPORT_ROLES),
  getMembershipReport
);


/* =====================================================
   3. ATTENDANCE REPORT

   GET /api/reports/attendance

   Access:
   Administrator, Pastor, Secretary
===================================================== */

router.get(
  "/attendance",
  authorize(...ATTENDANCE_REPORT_ROLES),
  getAttendanceReport
);


/* =====================================================
   4. FINANCIAL REPORT

   GET /api/reports/finance

   Access:
   Administrator, Accountant
===================================================== */

router.get(
  "/finance",
  authorize(...FINANCE_REPORT_ROLES),
  getFinanceReport
);


/* =====================================================
   5. DEPARTMENTS REPORT

   GET /api/reports/departments

   Access:
   Administrator, Pastor, Secretary
===================================================== */

router.get(
  "/departments",
  authorize(...DEPARTMENT_REPORT_ROLES),
  getDepartmentsReport
);


/* =====================================================
   6. EVENTS REPORT

   GET /api/reports/events

   Access:
   Administrator, Pastor, Secretary
===================================================== */

router.get(
  "/events",
  authorize(...EVENT_REPORT_ROLES),
  getEventsReport
);


/* =====================================================
   7. PASTORAL CARE REPORT

   GET /api/reports/pastoral-care

   Access:
   Administrator, Pastor

   Administrator:
   Can access aggregate statistics for all records.

   Pastor:
   Can access aggregate statistics for assigned
   pastoral care records only.

   Record-level restrictions are enforced by
   the reports controller.
===================================================== */

router.get(
  "/pastoral-care",
  authorize(...PASTORAL_REPORT_ROLES),
  getPastoralCareReport
);


/* =====================================================
   8. REPORT EXPORT

   POST /api/reports/export

   Access:
   Administrator, Pastor, Accountant, Secretary

   Supported request body:
   {
     "report_type": "membership",
     "format": "csv",
     "start_date": "2026-01-01",
     "end_date": "2026-12-17"
   }

   Supported formats:
   - csv
   - pdf

   The controller independently validates the
   requested report type and role permissions.

   Export preparation is recorded in audit_logs.
===================================================== */

router.post(
  "/export",
  authorize(...REPORT_ACCESS_ROLES),
  exportReport
);


/* =====================================================
   EXPORT ROUTER
===================================================== */

export default router;
