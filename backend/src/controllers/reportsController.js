import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";
import { generateReportExport } from "../utils/reportExport.js";
import { readManagedChurchLogo } from "./churchLogoController.js";

const TIMEZONE = "Africa/Accra";
const MAX_REPORT_DAYS = 3660;
const BREAKDOWN_LIMIT = 100;

// ======================================================
// REPORT PERMISSIONS
// ======================================================

const REPORT_PERMISSIONS = {
  membership: ["admin", "pastor", "secretary"],
  attendance: ["admin", "pastor", "secretary"],
  finance: ["admin", "accountant"],
  departments: ["admin", "pastor", "secretary"],
  events: ["admin", "pastor", "secretary"],
  "pastoral-care": ["admin", "pastor"],
};

const REPORT_TITLES = {
  membership: "Membership Report",
  attendance: "Attendance Report",
  finance: "Financial Report",
  departments: "Departments Report",
  events: "Events Report",
  "pastoral-care": "Pastoral Care Report",
};

// ======================================================
// VALIDATION AND SECURITY
// ======================================================

class ReportError extends Error {
  constructor(status, message, code) {
    super(message);

    this.status = status;
    this.code = code;
  }
}

const todayInGhana = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((p) => p.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
};

const validDate = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000-")
  ) {
    return false;
  }

  const date = new Date(value + "T00:00:00Z");

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const getPeriod = (input = {}) => {
  const today = todayInGhana();

  const start_date =
    input.start_date === undefined
      ? `${today.slice(0, 4)}-01-01`
      : input.start_date;

  const end_date =
    input.end_date === undefined
      ? today
      : input.end_date;

  if (!validDate(start_date) || !validDate(end_date)) {
    throw new ReportError(
      400,
      "Dates must be valid YYYY-MM-DD values."
    );
  }

  if (start_date > end_date) {
    throw new ReportError(
      400,
      "Start date cannot be after end date."
    );
  }

  if (end_date > today) {
    throw new ReportError(
      400,
      "End date cannot be in the future."
    );
  }

  const days =
    (Date.parse(end_date) - Date.parse(start_date)) /
      86400000 +
    1;

  if (days > MAX_REPORT_DAYS) {
    throw new ReportError(
      400,
      "Report period cannot exceed 3660 days."
    );
  }

  return {
    start_date,
    end_date,
    days,
    timezone: TIMEZONE,
  };
};

const isReportType = (type) =>
  typeof type === "string" &&
  Object.hasOwn(REPORT_PERMISSIONS, type);

const allowedReports = (role) =>
  Object.keys(REPORT_PERMISSIONS).filter((type) =>
    REPORT_PERMISSIONS[type].includes(role)
  );

const authorizeReport = (user, type) => {
  if (!isReportType(type)) {
    throw new ReportError(
      400,
      "Invalid report type."
    );
  }

  if (!REPORT_PERMISSIONS[type].includes(user.role)) {
    throw new ReportError(
      403,
      "You do not have permission to access this report."
    );
  }
};

const validateUser = (user) => {
  if (!user?.id) {
    throw new ReportError(
      401,
      "Authentication required."
    );
  }

  if (user.is_active !== true) {
    throw new ReportError(
      403,
      "Your account has been deactivated.",
      "ACCOUNT_DEACTIVATED"
    );
  }

  if (user.must_change_password === true) {
    throw new ReportError(
      403,
      "You must change your password first.",
      "PASSWORD_CHANGE_REQUIRED"
    );
  }
};

// ======================================================
// VERIFY CURRENT USER ACCOUNT
// ======================================================

const getCurrentReportUser = async (
  db,
  req,
  lock = false
) => {
  if (!req.user?.id) {
    throw new ReportError(
      401,
      "Authentication required."
    );
  }

  const { rows } = await db.query(
    `
    SELECT
      id,
      full_name,
      role,
      is_active,
      must_change_password,
      token_version
    FROM users
    WHERE id = $1
    ${lock ? "FOR SHARE" : ""}
    `,
    [req.user.id]
  );

  const user = rows[0];

  if (!user) {
    throw new ReportError(
      401,
      "User account not found."
    );
  }

  validateUser(user);

  if (
    req.user.token_version == null ||
    String(user.token_version) !==
      String(req.user.token_version)
  ) {
    throw new ReportError(
      401,
      "Session expired. Please log in again."
    );
  }

  return user;
};

// ======================================================
// DATABASE TRANSACTION MANAGEMENT
// ======================================================

const withTransaction = async (
  callback,
  readOnly = false
) => {
  const db = await pool.connect();

  try {
    await db.query(
      `BEGIN ISOLATION LEVEL REPEATABLE READ ${
        readOnly ? "READ ONLY" : "READ WRITE"
      }`
    );

    await db.query(
      "SET LOCAL statement_timeout = '30s'"
    );

    await db.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    const result = await callback(db);

    const commit = await db.query("COMMIT");

    if (commit.command !== "COMMIT") {
      throw new Error(
        "Report transaction did not commit."
      );
    }

    return result;

  } catch (error) {
    try {
      await db.query("ROLLBACK");
    } catch {
      console.error(
        "Report transaction rollback failed."
      );
    }

    throw error;

  } finally {
    db.release();
  }
};

// ======================================================
// ERROR HANDLING
// ======================================================

const sendError = (res, error) => {
  if (res.headersSent) {
    return res.destroy();
  }

  if (error instanceof ReportError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
      ...(error.code
        ? { code: error.code }
        : {}),
    });
  }

  console.error(
    "Reports error:",
    error.code ||
      error.name ||
      "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,
    message:
      "Unable to process the report. Please try again.",
  });
};

// ======================================================
// REPORT AUDIT LOGGING
// ======================================================

const auditReport = (
  db,
  user,
  action,
  type,
  period,
  extra = {}
) =>
  createAuditLog({
    userId: user.id,
    action,
    tableName: "reports",
    recordId: null,

    details: {
      role: user.role,
      report_type: type,
      start_date: period.start_date,
      end_date: period.end_date,

      ...extra,

      status: "success",
    },

    db,
  });

// ======================================================
// COMMON ANALYTICS HELPERS
// ======================================================

const percent = (numerator, denominator) =>
  denominator > 0
    ? Math.round(
        (numerator * 10000) / denominator
      ) / 100
    : null;

const average = (numerator, denominator) =>
  denominator > 0
    ? Math.round(
        (numerator * 100) / denominator
      ) / 100
    : null;

const dates = (period) => [
  period.start_date,
  period.end_date,
];

const rows = async (
  db,
  sql,
  params = []
) => {
  const result = await db.query(sql, params);

  return result.rows;
};

const one = async (
  db,
  sql,
  params = []
) => {
  const result = await rows(db, sql, params);

  return result[0];
};

const MONTHS = `
  months AS (
    SELECT generate_series(
      date_trunc(
        'month',
        $1::date::timestamp
      ),
      date_trunc(
        'month',
        $2::date::timestamp
      ),
      interval '1 month'
    )::date AS month
  )
`;

const buildReport = (
  type,
  summary,
  extra
) => ({
  report_type: type,
  title: REPORT_TITLES[type],
  summary,
  ...extra,
});

// ======================================================
// MEMBERSHIP REPORT
// ======================================================

const membershipReport = async (
  db,
  period
) => {
  const params = dates(period);

  const summary = await one(
    db,
    `
    SELECT
      COUNT(*)::int AS total_members,

      COUNT(*) FILTER (
        WHERE membership_status = 'active'
      )::int AS active_members,

      COUNT(*) FILTER (
        WHERE membership_status = 'inactive'
      )::int AS inactive_members,

      COUNT(*) FILTER (
        WHERE membership_status = 'transferred'
      )::int AS transferred_members,

      COUNT(*) FILTER (
        WHERE COALESCE(membership_status, '') NOT IN
        ('active', 'inactive', 'transferred')
      )::int AS unknown_status_members,

      COUNT(*) FILTER (
        WHERE joined_date BETWEEN $1::date AND $2::date
      )::int AS new_members,

      COUNT(*) FILTER (
        WHERE joined_date IS NULL
      )::int AS missing_joined_dates

    FROM members
    `,
    params
  );

  summary.active_membership_rate = percent(
    summary.active_members,
    summary.total_members
  );

  const monthly_growth = await rows(
    db,
    `
    WITH ${MONTHS}

    SELECT
      to_char(m.month, 'YYYY-MM') AS month,
      COUNT(a.id)::int AS new_members

    FROM months m

    LEFT JOIN members a
      ON a.joined_date >= m.month

      AND a.joined_date <
        m.month + interval '1 month'

      AND a.joined_date BETWEEN
        $1::date AND $2::date

    GROUP BY m.month

    ORDER BY m.month
    `,
    params
  );

  const gender_distribution = await rows(
    db,
    `
    SELECT
      COALESCE(
        NULLIF(lower(trim(gender)), ''),
        'unknown'
      ) AS gender,

      COUNT(*)::int AS total

    FROM members

    GROUP BY 1

    ORDER BY 2 DESC, 1
    `
  );

  const status_distribution = await rows(
    db,
    `
    SELECT
      COALESCE(
        NULLIF(
          lower(trim(membership_status)),
          ''
        ),
        'unknown'
      ) AS status,

      COUNT(*)::int AS total

    FROM members

    GROUP BY 1

    ORDER BY 2 DESC, 1
    `
  );

  return buildReport(
    "membership",
    summary,
    {
      monthly_growth,
      gender_distribution,
      status_distribution,

      notes: [
        "Membership totals and distributions reflect current records.",
        "New members are filtered by joined date; missing dates are excluded from growth.",
        "Unknown status includes statuses other than active, inactive and transferred.",
      ],
    }
  );
};

// ======================================================
// ATTENDANCE REPORT
// ======================================================

const attendanceReport = async (
  db,
  period
) => {
  const params = dates(period);

  const from = `
    FROM services s

    LEFT JOIN attendance a
      ON a.service_id = s.id

    WHERE s.service_date BETWEEN
      $1::date AND $2::date
  `;

  const counts = `
    COUNT(a.id) FILTER (
      WHERE a.attendance_status = 'present'
    )::int AS present,

    COUNT(a.id) FILTER (
      WHERE a.attendance_status = 'absent'
    )::int AS absent,

    COUNT(a.id) FILTER (
      WHERE a.attendance_status = 'excused'
    )::int AS excused
  `;

  const data = await one(
    db,
    `
    SELECT
      COUNT(DISTINCT s.id)::int
        AS total_services,

      COUNT(DISTINCT s.id) FILTER (
        WHERE a.id IS NOT NULL
      )::int AS services_with_attendance,

      COUNT(a.id)::int
        AS total_attendance_records,

      COUNT(DISTINCT a.member_id) FILTER (
        WHERE a.attendance_status = 'present'
      )::int AS unique_attendees,

      ${counts}

    ${from}
    `,
    params
  );

  const {
    present,
    absent,
    excused,
    ...base
  } = data;

  const valid =
    present + absent + excused;

  const summary = {
    ...base,

    present_count: present,
    absent_count: absent,
    excused_count: excused,

    unknown_count:
      data.total_attendance_records - valid,

    valid_attendance_records: valid,

    attendance_rate: percent(
      present,
      valid
    ),

    average_attendance: average(
      present,
      data.total_services
    ),

    average_recorded_service_attendance:
      average(
        present,
        data.services_with_attendance
      ),

    services_without_attendance:
      data.total_services -
      data.services_with_attendance,
  };

  const monthly = await rows(
    db,
    `
    WITH ${MONTHS},

    totals AS (
      SELECT
        date_trunc(
          'month',
          s.service_date::timestamp
        )::date AS month,

        COUNT(DISTINCT s.id)::int AS services,

        ${counts}

      ${from}

      GROUP BY 1
    )

    SELECT
      to_char(m.month, 'YYYY-MM') AS month,

      COALESCE(t.services, 0) AS services,
      COALESCE(t.present, 0) AS present,
      COALESCE(t.absent, 0) AS absent,
      COALESCE(t.excused, 0) AS excused

    FROM months m

    LEFT JOIN totals t USING (month)

    ORDER BY m.month
    `,
    params
  );

  const monthly_attendance = monthly.map(
    (record) => ({
      ...record,

      attendance_rate: percent(
        record.present,
        record.present +
          record.absent +
          record.excused
      ),

      average_attendance: average(
        record.present,
        record.services
      ),
    })
  );

  const services = await rows(
    db,
    `
    SELECT
      s.id,
      s.service_name,

      to_char(
        s.service_date,
        'YYYY-MM-DD'
      ) AS service_date,

      COUNT(a.id)::int AS recorded_members,

      ${counts}

    ${from}

    GROUP BY
      s.id,
      s.service_name,
      s.service_date

    ORDER BY
      s.service_date DESC,
      s.id DESC

    LIMIT ${BREAKDOWN_LIMIT}
    `,
    params
  );

  const service_breakdown = services.map(
    (record) => ({
      ...record,

      attendance_rate: percent(
        record.present,
        record.present +
          record.absent +
          record.excused
      ),
    })
  );

  return buildReport(
    "attendance",
    summary,
    {
      monthly_attendance,
      service_breakdown,

      service_breakdown_limit:
        BREAKDOWN_LIMIT,

      notes: [
        "Attendance is based on service dates and recorded attendance statuses.",
        "Missing attendance records are not counted as absences.",
        "Scheduled services are not necessarily confirmed to have occurred.",
      ],
    }
  );
};

// ======================================================
// FINANCIAL REPORT
// ======================================================

const financeReport = async (
  db,
  period
) => {
  const params = dates(period);

  const cte = `
    transactions AS (
      SELECT
        transaction_date,
        amount,

        CASE lower(trim(transaction_type))
          WHEN 'income' THEN 'income'
          WHEN 'expense' THEN 'expense'
          WHEN 'expenditure' THEN 'expense'
          ELSE 'unknown'
        END AS transaction_type,

        COALESCE(
          NULLIF(trim(category), ''),
          'unknown'
        ) AS category,

        COALESCE(
          NULLIF(trim(payment_method), ''),
          'unknown'
        ) AS payment_method

      FROM financial_transactions

      WHERE transaction_date BETWEEN
        $1::date AND $2::date
    )
  `;

  const income = `
    COALESCE(
      SUM(amount) FILTER (
        WHERE transaction_type = 'income'
      ),
      0
    )
  `;

  const expense = `
    COALESCE(
      SUM(amount) FILTER (
        WHERE transaction_type = 'expense'
      ),
      0
    )
  `;

  const summary = await one(
    db,
    `
    WITH ${cte}

    SELECT
      COUNT(*)::int AS total_transactions,

      COUNT(*) FILTER (
        WHERE transaction_type = 'income'
      )::int AS income_transactions,

      COUNT(*) FILTER (
        WHERE transaction_type = 'expense'
      )::int AS expense_transactions,

      COUNT(*) FILTER (
        WHERE transaction_type = 'unknown'
      )::int AS unknown_type_transactions,

      ${income}::text AS total_income,

      ${expense}::text AS total_expenditure,

      (
        ${income} - ${expense}
      )::text AS net_movement,

      COALESCE(
        SUM(amount) FILTER (
          WHERE transaction_type = 'unknown'
        ),
        0
      )::text AS unknown_type_amount,

      COUNT(*) FILTER (
        WHERE amount < 0
      )::int AS negative_amount_transactions,

      (
        SELECT COUNT(*)::int
        FROM financial_transactions
        WHERE transaction_date IS NULL
      ) AS missing_transaction_dates

    FROM transactions
    `,
    params
  );

  const monthly_finance = await rows(
    db,
    `
    WITH ${MONTHS}, ${cte}

    SELECT
      to_char(m.month, 'YYYY-MM') AS month,

      ${income}::text AS income,

      ${expense}::text AS expenditure,

      (
        ${income} - ${expense}
      )::text AS net_movement,

      COUNT(t.transaction_date)::int
        AS transactions

    FROM months m

    LEFT JOIN transactions t
      ON t.transaction_date >= m.month

      AND t.transaction_date <
        m.month + interval '1 month'

    GROUP BY m.month

    ORDER BY m.month
    `,
    params
  );

  const category_breakdown = await rows(
    db,
    `
    WITH ${cte}

    SELECT
      transaction_type,
      category,

      COUNT(*)::int AS transactions,

      SUM(amount)::text AS total_amount

    FROM transactions

    GROUP BY
      transaction_type,
      category

    ORDER BY
      SUM(amount) DESC,
      transaction_type,
      category

    LIMIT ${BREAKDOWN_LIMIT}
    `,
    params
  );

  const payment_method_breakdown =
    await rows(
      db,
      `
      WITH ${cte}

      SELECT
        payment_method,
        transaction_type,

        COUNT(*)::int AS transactions,

        SUM(amount)::text AS total_amount

      FROM transactions

      GROUP BY
        payment_method,
        transaction_type

      ORDER BY
        SUM(amount) DESC,
        payment_method,
        transaction_type

      LIMIT ${BREAKDOWN_LIMIT}
      `,
      params
    );

  return buildReport(
    "finance",
    summary,
    {
      currency: "GHS",

      monthly_finance,
      category_breakdown,
      payment_method_breakdown,

      breakdown_limit: BREAKDOWN_LIMIT,

      notes: [
        "Amounts are in Ghana cedis (GHS).",
        "Net movement equals income minus expenditure; it is not an opening or closing balance.",
        "Unknown transaction types are excluded from income and expenditure totals.",
        "Transactions without dates are excluded from period totals.",
      ],
    }
  );
};

// ======================================================
// DEPARTMENTS REPORT
// ======================================================

const departmentsReport = async (
  db,
  period
) => {
  const params = dates(period);

  const eligibleLeader = `
    EXISTS (
      SELECT 1

      FROM member_departments md

      JOIN members m
        ON m.id = md.member_id

      WHERE md.department_id = d.id

        AND md.member_id = d.leader_id

        AND m.membership_status = 'active'
    )
  `;

  const start = `
    ($1::date::timestamp AT TIME ZONE 'Africa/Accra')
  `;

  const end = `
    (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Accra')
  `;

  const summary = await one(
    db,
    `
    SELECT
      COUNT(*)::int AS total_departments,

      COUNT(*) FILTER (
        WHERE d.is_active
      )::int AS active_departments,

      COUNT(*) FILTER (
        WHERE NOT d.is_active
      )::int AS inactive_departments,

      COUNT(*) FILTER (
        WHERE d.is_active
          AND ${eligibleLeader}
      )::int AS departments_with_eligible_leaders,

      COUNT(*) FILTER (
        WHERE d.created_at >= ${start}

          AND d.created_at < ${end}
      )::int AS new_departments,

      (
        SELECT COUNT(*)::int
        FROM member_departments
      ) AS total_enrollments,

      (
        SELECT COUNT(
          DISTINCT md.member_id
        )::int

        FROM member_departments md

        JOIN members m
          ON m.id = md.member_id

        JOIN departments dept
          ON dept.id = md.department_id

        WHERE dept.is_active

          AND m.membership_status = 'active'
      ) AS active_enrolled_members,

      (
        SELECT COUNT(*)::int

        FROM members m

        WHERE m.membership_status = 'active'

          AND NOT EXISTS (
            SELECT 1

            FROM member_departments md

            JOIN departments dept
              ON dept.id = md.department_id

            WHERE md.member_id = m.id

              AND dept.is_active
          )
      ) AS unassigned_active_members,

      (
        SELECT COUNT(*)::int

        FROM member_departments

        WHERE joined_at >= ${start}

          AND joined_at < ${end}
      ) AS current_enrollments_joined_in_period

    FROM departments d
    `,
    params
  );

  summary.active_departments_without_eligible_leaders =
    summary.active_departments -
    summary.departments_with_eligible_leaders;

  summary.leadership_coverage = percent(
    summary.departments_with_eligible_leaders,
    summary.active_departments
  );

  const department_distribution =
    await rows(
      db,
      `
      SELECT
        d.id,
        d.department_name,
        d.is_active,

        ${eligibleLeader}
          AS has_eligible_leader,

        COUNT(m.id)::int AS total_members,

        COUNT(m.id) FILTER (
          WHERE m.membership_status = 'active'
        )::int AS active_members,

        COUNT(m.id) FILTER (
          WHERE COALESCE(
            m.membership_status,
            ''
          ) <> 'active'
        )::int AS inactive_members

      FROM departments d

      LEFT JOIN member_departments md
        ON md.department_id = d.id

      LEFT JOIN members m
        ON m.id = md.member_id

      GROUP BY
        d.id,
        d.department_name,
        d.is_active,
        d.leader_id

      ORDER BY
        total_members DESC,
        d.department_name,
        d.id

      LIMIT ${BREAKDOWN_LIMIT}
      `
    );

  return buildReport(
    "departments",
    summary,
    {
      department_distribution,

      department_distribution_limit:
        BREAKDOWN_LIMIT,

      notes: [
        "Department membership and leadership reflect current records.",
        "An eligible leader is an active member enrolled in the department.",
        "Only current enrollments are counted; removed enrollments are not historical records.",
      ],
    }
  );
};

// ======================================================
// EVENTS REPORT
// ======================================================

const eventsReport = async (
  db,
  period
) => {
  const params = dates(period);

  const from = `
    FROM events e

    LEFT JOIN event_registrations r
      ON r.event_id = e.id

    WHERE e.event_date BETWEEN
      $1::date AND $2::date
  `;

  const counts = `
    COUNT(r.id)::int AS registrations,

    COUNT(r.id) FILTER (
      WHERE r.attendance_status = 'present'
    )::int AS present,

    COUNT(r.id) FILTER (
      WHERE r.attendance_status = 'absent'
    )::int AS absent,

    COUNT(r.id) FILTER (
      WHERE r.attendance_status = 'excused'
    )::int AS excused,

    COUNT(r.id) FILTER (
      WHERE r.attendance_status = 'pending'
    )::int AS pending
  `;

  const data = await one(
    db,
    `
    SELECT
      COUNT(DISTINCT e.id)::int AS total_events,

      COUNT(DISTINCT r.member_id)::int
        AS unique_registered_members,

      ${counts}

    ${from}
    `,
    params
  );

  const finalized =
    data.present +
    data.absent +
    data.excused;

  const summary = {
    total_events: data.total_events,

    total_registrations:
      data.registrations,

    unique_registered_members:
      data.unique_registered_members,

    present_count: data.present,
    absent_count: data.absent,
    excused_count: data.excused,
    pending_count: data.pending,

    unknown_count:
      data.registrations -
      finalized -
      data.pending,

    attendance_rate: percent(
      data.present,
      data.registrations
    ),

    finalized_attendance_rate: percent(
      data.present,
      finalized
    ),

    attendance_recording_rate: percent(
      finalized,
      data.registrations
    ),
  };

  const monthly = await rows(
    db,
    `
    WITH ${MONTHS},

    totals AS (
      SELECT
        date_trunc(
          'month',
          e.event_date::timestamp
        )::date AS month,

        COUNT(DISTINCT e.id)::int AS events,

        ${counts}

      ${from}

      GROUP BY 1
    )

    SELECT
      to_char(m.month, 'YYYY-MM') AS month,

      COALESCE(t.events, 0) AS events,

      COALESCE(t.registrations, 0)
        AS registrations,

      COALESCE(t.present, 0) AS present

    FROM months m

    LEFT JOIN totals t USING (month)

    ORDER BY m.month
    `,
    params
  );

  const monthly_events = monthly.map(
    (record) => ({
      ...record,

      attendance_rate: percent(
        record.present,
        record.registrations
      ),
    })
  );

  const events = await rows(
    db,
    `
    SELECT
      e.id,
      e.event_name,

      to_char(
        e.event_date,
        'YYYY-MM-DD'
      ) AS event_date,

      ${counts}

    ${from}

    GROUP BY
      e.id,
      e.event_name,
      e.event_date

    ORDER BY
      e.event_date DESC,
      e.id DESC

    LIMIT ${BREAKDOWN_LIMIT}
    `,
    params
  );

  const event_breakdown = events.map(
    (record) => ({
      ...record,

      attendance_rate: percent(
        record.present,
        record.registrations
      ),
    })
  );

  return buildReport(
    "events",
    summary,
    {
      monthly_events,
      event_breakdown,

      event_breakdown_limit:
        BREAKDOWN_LIMIT,

      notes: [
        "Registrations are filtered using the event date, not registration date.",
        "Pending attendance is not counted as absence.",
        "Finalized attendance rate excludes pending and unknown statuses.",
      ],
    }
  );
};

// ======================================================
// CONFIDENTIAL PASTORAL CARE REPORT
// AGGREGATE STATISTICS ONLY
// ======================================================

const pastoralCareReport = async (
  db,
  period,
  user
) => {
  const params = [
    ...dates(period),

    user.role === "admin"
      ? null
      : user.id,
  ];

  const from = `
    FROM pastoral_care_records

    WHERE care_date >= (
      $1::date::timestamp
      AT TIME ZONE 'Africa/Accra'
    )

      AND care_date < (
        ($2::date + 1)::timestamp
        AT TIME ZONE 'Africa/Accra'
      )

      AND (
        $3::bigint IS NULL
        OR assigned_to = $3::bigint
      )
  `;

  const summary = await one(
    db,
    `
    SELECT
      COUNT(*)::int AS total_records,

      COUNT(*) FILTER (
        WHERE status = 'open'
      )::int AS open_records,

      COUNT(*) FILTER (
        WHERE status = 'in_progress'
      )::int AS in_progress_records,

      COUNT(*) FILTER (
        WHERE status = 'completed'
      )::int AS completed_records,

      COUNT(*) FILTER (
        WHERE COALESCE(status, '') NOT IN
          ('open', 'in_progress', 'completed')
      )::int AS unknown_status_records,

      COUNT(*) FILTER (
        WHERE follow_up_date IS NOT NULL

          AND status IN (
            'open',
            'in_progress'
          )
      )::int AS pending_follow_ups,

      COUNT(*) FILTER (
        WHERE follow_up_date < (
          CURRENT_TIMESTAMP
          AT TIME ZONE 'Africa/Accra'
        )::date

          AND status IN (
            'open',
            'in_progress'
          )
      )::int AS overdue_follow_ups

    ${from}
    `,
    params
  );

  summary.completion_rate = percent(
    summary.completed_records,
    summary.total_records
  );

  const care_type_distribution =
    await rows(
      db,
      `
      SELECT
        care_type,

        COUNT(*)::int AS total

      ${from}

      GROUP BY care_type

      ORDER BY
        total DESC,
        care_type
      `,
      params
    );

  const monthly_care = await rows(
    db,
    `
    WITH ${MONTHS},

    totals AS (
      SELECT
        date_trunc(
          'month',
          care_date AT TIME ZONE 'Africa/Accra'
        )::date AS month,

        COUNT(*)::int AS total_records,

        COUNT(*) FILTER (
          WHERE status = 'completed'
        )::int AS completed_records

      ${from}

      GROUP BY 1
    )

    SELECT
      to_char(m.month, 'YYYY-MM') AS month,

      COALESCE(t.total_records, 0)
        AS total_records,

      COALESCE(t.completed_records, 0)
        AS completed_records

    FROM months m

    LEFT JOIN totals t USING (month)

    ORDER BY m.month
    `,
    params
  );

  return buildReport(
    "pastoral-care",
    summary,
    {
      scope:
        user.role === "admin"
          ? "all_records"
          : "assigned_records_only",

      care_type_distribution,
      monthly_care,

      notes: [
        "This report contains aggregate statistics only, not confidential notes or member identities.",
        "Pastors can only access records assigned to their own account.",
        "Completion statistics reflect current status, not historical completion dates.",
      ],
    }
  );
};

// ======================================================
// CENTRAL REPORT GENERATION
// ======================================================

const REPORT_BUILDERS = {
  membership: membershipReport,
  attendance: attendanceReport,
  finance: financeReport,
  departments: departmentsReport,
  events: eventsReport,
  "pastoral-care": pastoralCareReport,
};

const generateReport = async (
  db,
  user,
  type,
  period
) => {
  authorizeReport(user, type);

  return REPORT_BUILDERS[type](
    db,
    period,
    user
  );
};

// ======================================================
// GET REPORTS SUMMARY
// ======================================================

export const getReportsSummary = async (
  req,
  res
) => {
  try {
    const period = getPeriod(req.query);

    const result = await withTransaction(
      async (db) => {
        const user =
          await getCurrentReportUser(
            db,
            req,
            true
          );

        const allowed_reports =
          allowedReports(user.role);

        if (allowed_reports.length === 0) {
          throw new ReportError(
            403,
            "You do not have permission to access reports."
          );
        }

        const summary = {};

        for (const type of allowed_reports) {
          const report = await generateReport(
            db,
            user,
            type,
            period
          );

          summary[type] = report.summary;

          if (type === "pastoral-care") {
            await auditReport(
              db,
              user,
              "PASTORAL_REPORT_VIEWED",
              type,
              period
            );
          }
        }

        return {
          allowed_reports,
          summary,
          generated_at:
            new Date().toISOString(),
        };
      }
    );

    return res.status(200).json({
      success: true,
      period,
      ...result,
    });

  } catch (error) {
    return sendError(res, error);
  }
};

// ======================================================
// INDIVIDUAL REPORT HANDLER
// ======================================================

const reportHandler =
  (type) => async (req, res) => {
    try {
      const period = getPeriod(req.query);

      const pastoral =
        type === "pastoral-care";

      const result = await withTransaction(
        async (db) => {
          const user =
            await getCurrentReportUser(
              db,
              req,
              pastoral
            );

          const report = await generateReport(
            db,
            user,
            type,
            period
          );

          if (pastoral) {
            await auditReport(
              db,
              user,
              "PASTORAL_REPORT_VIEWED",
              type,
              period
            );
          }

          return {
            generated_at:
              new Date().toISOString(),

            report,
          };
        },

        !pastoral
      );

      return res.status(200).json({
        success: true,
        period,
        ...result,
      });

    } catch (error) {
      return sendError(res, error);
    }
  };

// ======================================================
// INDIVIDUAL REPORT ENDPOINTS
// ======================================================

export const getMembershipReport =
  reportHandler("membership");

export const getAttendanceReport =
  reportHandler("attendance");

export const getFinanceReport =
  reportHandler("finance");

export const getDepartmentsReport =
  reportHandler("departments");

export const getEventsReport =
  reportHandler("events");

export const getPastoralCareReport =
  reportHandler("pastoral-care");


// ======================================================
// CSV AND PDF REPORT EXPORT
// WITH DYNAMIC CHURCH SETTINGS AND LOGO INTEGRATION
//
// POST /api/reports/export
// ======================================================

export const exportReport = async (
  req,
  res
) => {
  try {
    const input = req.body ?? {};

    if (
      typeof input !== "object" ||
      Array.isArray(input)
    ) {
      throw new ReportError(
        400,
        "Invalid export request."
      );
    }

    // Only accept approved export request fields.

    const allowedFields = [
      "report_type",
      "format",
      "start_date",
      "end_date",
    ];

    if (
      Object.keys(input).some(
        (key) => !allowedFields.includes(key)
      )
    ) {
      throw new ReportError(
        400,
        "Unsupported export request field."
      );
    }

   const {
  report_type,
} = input;

const format =
  typeof input.format === "string"
    ? input.format.trim().toLowerCase()
    : input.format === undefined
      ? "csv"
      : "";

if (!isReportType(report_type)) {
  throw new ReportError(
    400,
    "Invalid report type."
  );
}

if (!["csv", "pdf", "xlsx"].includes(format)) {
  throw new ReportError(
    400,
    "Export format must be csv, pdf, or xlsx."
  );
}

    const period = getPeriod(input);

    const file = await withTransaction(
      async (db) => {

        // ==============================================
        // VERIFY AUTHENTICATED USER
        // ==============================================

        const user =
          await getCurrentReportUser(
            db,
            req,
            true
          );

        // ==============================================
        // GENERATE AUTHORIZED REPORT
        // ==============================================

        const report = await generateReport(
          db,
          user,
          report_type,
          period
        );

        // ==============================================
        // FETCH CURRENT CHURCH SETTINGS
        // ==============================================

        const branding = await one(
          db,
          `
          SELECT
            church_name,
            church_motto,
            address,
            phone,
            email,
            website,
            report_footer,
            logo_url

          FROM public.church_settings

          WHERE singleton_key = TRUE
          `
        );

        // Branding is loaded exclusively from the
        // database after report authorization.
        // Client-supplied branding is not accepted.

        // ==============================================
        // READ THE MANAGED CHURCH LOGO
        // ==============================================

        const logoBuffer = branding?.logo_url
          ? await readManagedChurchLogo(
              branding.logo_url
            )
          : null;

        const generated_at =
          new Date().toISOString();

        // ==============================================
        // GENERATE BRANDED CSV OR PDF
        // ==============================================

        const exportedFile =
          await generateReportExport({
            format,

            report,

            period,

            generated_at,

            generated_by: user.full_name,

            branding: {
              ...branding,
              logoBuffer,
            },
          });

        const {
          filename,
          contentType,
          buffer,
        } = exportedFile;

        const EXPECTED_CONTENT_TYPES = {
  csv: "text/csv; charset=utf-8",
  pdf: "application/pdf",
  xlsx:
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const expectedContentType =
  EXPECTED_CONTENT_TYPES[format];

        // ==============================================
        // VALIDATE GENERATED FILE
        // ==============================================

        if (
          typeof filename !== "string" ||

          !/^[a-zA-Z0-9_.-]+$/.test(filename) ||

          !filename.endsWith(`.${format}`) ||

          contentType !== expectedContentType ||

          !Buffer.isBuffer(buffer) ||

          buffer.length === 0 ||

          buffer.length > 20 * 1024 * 1024
        ) {
          throw new Error(
            "Invalid generated report file."
          );
        }

        // ==============================================
        // AUDIT SUCCESSFUL REPORT PREPARATION
        // ==============================================

        await auditReport(
          db,
          user,
          "REPORT_EXPORT_PREPARED",
          report_type,
          period,
          {
            format,

            file_size_bytes: buffer.length,
          }
        );

        return exportedFile;
      }
    );

    // ==============================================
    // SECURE DOWNLOAD RESPONSE HEADERS
    // ==============================================

    res.set({
      "Cache-Control":
        "private, no-store",

      "Content-Type":
        file.contentType,

      "Content-Disposition":
        `attachment; filename="${file.filename}"`,

      "Content-Length":
        String(file.buffer.length),

      "Access-Control-Expose-Headers":
        "Content-Disposition",

      "X-Content-Type-Options":
        "nosniff",
    });

    // Send file only after successful transaction.

    return res
      .status(200)
      .send(file.buffer);

  } catch (error) {
    return sendError(res, error);
  }
};

// ======================================================
// END OF REPORTS CONTROLLER
// ======================================================

// ======================================================
// END OF REPORTS CONTROLLER
// ======================================================