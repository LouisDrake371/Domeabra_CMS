import PDFDocument from "pdfkit";
import { generateExcelReport } from "./excelReportExport.js";
/* =====================================================
   DOMEABRA CHURCH MANAGEMENT SYSTEM
   CENTRAL REPORT EXPORT UTILITY
===================================================== */

const DEFAULT_CHURCH_NAME = "DOMEABRA";
const SYSTEM_NAME = "Church Management System";
const TIMEZONE = "Africa/Accra";

const COLORS = {
  primary: "#1E3A8A",
  secondary: "#2563EB",
  text: "#0F172A",
  muted: "#64748B",
  border: "#E2E8F0",
  background: "#F8FAFC",
  white: "#FFFFFF",
  success: "#15803D",
  danger: "#B91C1C",
  warning: "#92400E",
};

const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
const PDF_BODY_TOP = 120;
const PDF_BOTTOM_MARGIN = 100;

const REPORT_TITLES = {
  membership: "Membership Report",
  attendance: "Attendance Report",
  finance: "Financial Report",
  departments: "Departments Report",
  events: "Events Report",
  "pastoral-care": "Pastoral Care Report",
};

// =====================================================
// 1. REPORT SECTION CONFIGURATION
// =====================================================

const REPORT_SECTIONS = {
  membership: [
    {
      key: "monthly_growth",
      title: "Monthly Membership Growth",
    },
    {
      key: "gender_distribution",
      title: "Gender Distribution",
    },
    {
      key: "status_distribution",
      title: "Membership Status Distribution",
    },
  ],

  attendance: [
    {
      key: "monthly_attendance",
      title: "Monthly Attendance Performance",
    },
    {
      key: "service_breakdown",
      title: "Service Attendance Breakdown",
    },
  ],

  finance: [
    {
      key: "monthly_finance",
      title: "Monthly Financial Performance",
    },
    {
      key: "category_breakdown",
      title: "Financial Category Breakdown",
    },
    {
      key: "payment_method_breakdown",
      title: "Payment Method Breakdown",
    },
  ],

  departments: [
    {
      key: "department_distribution",
      title: "Department Membership Distribution",
    },
  ],

  events: [
    {
      key: "monthly_events",
      title: "Monthly Event Performance",
    },
    {
      key: "event_breakdown",
      title: "Event Registration and Attendance",
    },
  ],

  "pastoral-care": [
    {
      key: "care_type_distribution",
      title: "Pastoral Care Type Distribution",
    },
    {
      key: "monthly_care",
      title: "Monthly Pastoral Care Activity",
    },
  ],
};

// =====================================================
// 2. ALLOWED BREAKDOWN COLUMNS
// =====================================================

const SECTION_COLUMNS = {
  monthly_growth: [
    "month",
    "new_members",
  ],

  gender_distribution: [
    "gender",
    "total",
  ],

  status_distribution: [
    "status",
    "total",
  ],

  monthly_attendance: [
    "month",
    "services",
    "present",
    "absent",
    "excused",
    "attendance_rate",
    "average_attendance",
  ],

  service_breakdown: [
    "service_name",
    "service_date",
    "recorded_members",
    "present",
    "absent",
    "excused",
    "attendance_rate",
  ],

  monthly_finance: [
    "month",
    "income",
    "expenditure",
    "net_movement",
    "transactions",
  ],

  category_breakdown: [
    "transaction_type",
    "category",
    "transactions",
    "total_amount",
  ],

  payment_method_breakdown: [
    "payment_method",
    "transaction_type",
    "transactions",
    "total_amount",
  ],

  department_distribution: [
    "department_name",
    "is_active",
    "has_eligible_leader",
    "total_members",
    "active_members",
    "inactive_members",
  ],

  monthly_events: [
    "month",
    "events",
    "registrations",
    "present",
    "attendance_rate",
  ],

  event_breakdown: [
    "event_name",
    "event_date",
    "registrations",
    "present",
    "absent",
    "excused",
    "pending",
    "attendance_rate",
  ],

  care_type_distribution: [
    "care_type",
    "total",
  ],

  monthly_care: [
    "month",
    "total_records",
    "completed_records",
  ],
};

// =====================================================
// 3. ALLOWED SUMMARY FIELDS
// =====================================================

const SUMMARY_FIELDS = {
  membership: [
    "total_members",
    "active_members",
    "inactive_members",
    "transferred_members",
    "unknown_status_members",
    "new_members",
    "missing_joined_dates",
    "active_membership_rate",
  ],

  attendance: [
    "total_services",
    "services_with_attendance",
    "total_attendance_records",
    "present_count",
    "absent_count",
    "excused_count",
    "unknown_count",
    "unique_attendees",
    "valid_attendance_records",
    "attendance_rate",
    "average_attendance",
    "average_recorded_service_attendance",
    "services_without_attendance",
  ],

  finance: [
    "total_transactions",
    "income_transactions",
    "expense_transactions",
    "unknown_type_transactions",
    "total_income",
    "total_expenditure",
    "net_movement",
    "unknown_type_amount",
    "negative_amount_transactions",
    "missing_transaction_dates",
  ],

  departments: [
    "total_departments",
    "active_departments",
    "inactive_departments",
    "departments_with_eligible_leaders",
    "total_enrollments",
    "active_enrolled_members",
    "unassigned_active_members",
    "new_departments",
    "current_enrollments_joined_in_period",
    "active_departments_without_eligible_leaders",
    "leadership_coverage",
  ],

  events: [
    "total_events",
    "total_registrations",
    "unique_registered_members",
    "present_count",
    "absent_count",
    "excused_count",
    "pending_count",
    "unknown_count",
    "attendance_rate",
    "finalized_attendance_rate",
    "attendance_recording_rate",
  ],

  "pastoral-care": [
    "total_records",
    "open_records",
    "in_progress_records",
    "completed_records",
    "unknown_status_records",
    "pending_follow_ups",
    "overdue_follow_ups",
    "completion_rate",
  ],
};

// =====================================================
// 4. FIELD LABELS
// =====================================================

const FIELD_LABELS = {
  month: "Month",
  id: "ID",

  total_members: "Total Members",
  active_members: "Active Members",
  inactive_members: "Inactive Members",
  transferred_members: "Transferred Members",
  new_members: "New Members",
  active_membership_rate: "Active Membership Rate",

  service_name: "Service",
  service_date: "Service Date",
  total_services: "Total Services",
  services: "Services",
  recorded_members: "Recorded Members",

  present: "Present",
  absent: "Absent",
  excused: "Excused",
  pending: "Pending",

  present_count: "Present",
  absent_count: "Absent",
  excused_count: "Excused",
  pending_count: "Pending",

  attendance_rate: "Attendance Rate",
  average_attendance: "Average Attendance",

  total_income: "Total Income",
  total_expenditure: "Total Expenditure",
  net_movement: "Net Financial Movement",
  income: "Income",
  expenditure: "Expenditure",
  total_amount: "Total Amount",
  transaction_type: "Transaction Type",
  payment_method: "Payment Method",
  transactions: "Transactions",

  department_name: "Department",
  is_active: "Active",
  has_eligible_leader: "Eligible Leader",

  event_name: "Event",
  event_date: "Event Date",
  registrations: "Registrations",

  care_type: "Care Type",
  total_records: "Total Records",
  completed_records: "Completed Records",
  open_records: "Open Records",
  in_progress_records: "In Progress",
  pending_follow_ups: "Pending Follow-ups",
  overdue_follow_ups: "Overdue Follow-ups",
  completion_rate: "Completion Rate",

  leadership_coverage: "Leadership Coverage",
};

const MONEY_FIELDS = new Set([
  "total_income",
  "total_expenditure",
  "net_movement",
  "income",
  "expenditure",
  "total_amount",
  "unknown_type_amount",
]);

const PERCENTAGE_FIELDS = new Set([
  "active_membership_rate",
  "attendance_rate",
  "finalized_attendance_rate",
  "attendance_recording_rate",
  "completion_rate",
  "leadership_coverage",
]);

const TEXT_FIELDS = new Set([
  "month",
  "gender",
  "status",
  "service_name",
  "service_date",
  "transaction_type",
  "category",
  "payment_method",
  "department_name",
  "event_name",
  "event_date",
  "care_type",
]);

const BOOLEAN_FIELDS = new Set([
  "is_active",
  "has_eligible_leader",
]);

// =====================================================
// 5. GENERAL FORMATTING AND BRANDING
// =====================================================

const hasOwn = (object, key) =>
  Object.prototype.hasOwnProperty.call(object, key);

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const cleanText = (value) =>
  String(value ?? "")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      ""
    )
    .trim();

// Accept only approved institutional branding fields.
// Never fetch external logo URLs.


const normalizeBranding = (branding) => {
  const source = isObject(branding) ? branding : {};

  const field = (key, max) =>
    typeof source[key] === "string"
      ? cleanText(source[key])
          .replace(/\s+/gu, " ")
          .slice(0, max)
          .trim()
      : "";

  return {
    church_name:
      field("church_name", 150) || DEFAULT_CHURCH_NAME,

    church_motto: field("church_motto", 255),

    address: field("address", 1000),

    phone: field("phone", 30),

    email: field("email", 150),

    website: field("website", 255),

    report_footer: field("report_footer", 300),

    // Accept only a server-read PNG buffer.
    // Never download or fetch an external logo URL.
    logoBuffer:
      Buffer.isBuffer(source.logoBuffer) &&
      source.logoBuffer.length > 0 &&
      source.logoBuffer.length <= 2 * 1024 * 1024
        ? source.logoBuffer
        : null,
  };
};


const brandingDetails = (branding) =>
  [
    ["Church Motto", branding.church_motto],
    ["Church Address", branding.address],
    ["Church Phone", branding.phone],
    ["Church Email", branding.email],
    ["Church Website", branding.website],
  ].filter(([, value]) => Boolean(value));

const humanize = (value) =>
  cleanText(value)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase()
    );

const getFieldLabel = (key) =>
  FIELD_LABELS[key] || humanize(key);

const isNumeric = (value) =>
  typeof value === "number"
    ? Number.isFinite(value)
    : typeof value === "string" &&
      /^-?\d+(?:\.\d+)?$/.test(value.trim());

const formatNumber = (value) => {
  if (!isNumeric(value)) return "N/A";

  return new Intl.NumberFormat("en-GH", {
    maximumFractionDigits: 2,
  }).format(Number(value));
};

// Preserve PostgreSQL decimal strings without
// converting financial amounts to floating-point values.

const formatMoney = (value) => {
  if (!isNumeric(value)) return "N/A";

  const raw = String(value).trim();
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;

  const [whole, fraction = ""] = unsigned.split(".");

  const grouped = whole.replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ","
  );

  const decimals = fraction.padEnd(2, "0");

  return `GHS ${negative ? "-" : ""}${grouped}.${decimals}`;
};

const formatPercentage = (value) =>
  isNumeric(value)
    ? `${formatNumber(value)}%`
    : "N/A";

const isValidDate = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const formatDate = (value) => {
  if (!value) return "N/A";

  const raw = String(value).slice(0, 10);

  if (!isValidDate(raw)) {
    return cleanText(value);
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${raw}T00:00:00Z`));
};

const formatMonth = (value) => {
  const raw = String(value ?? "");

  if (!isValidDate(`${raw}-01`)) {
    return cleanText(value) || "N/A";
  }

  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${raw}-01T00:00:00Z`));
};

const formatDateTime = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "N/A";

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: TIMEZONE,
  }).format(date);
};

const formatValue = (key, value) => {
  if (value === null || value === undefined) {
    return "N/A";
  }

  if (MONEY_FIELDS.has(key)) {
    return formatMoney(value);
  }

  if (PERCENTAGE_FIELDS.has(key)) {
    return formatPercentage(value);
  }

  if (BOOLEAN_FIELDS.has(key)) {
    if (value === true) return "Yes";
    if (value === false) return "No";
    return "N/A";
  }

  if (key === "month") return formatMonth(value);

  if (key.endsWith("_date")) {
    return formatDate(value);
  }

  if (TEXT_FIELDS.has(key)) {
    return cleanText(value) || "N/A";
  }

  if (isNumeric(value)) {
    return formatNumber(value);
  }

  return cleanText(value) || "N/A";
};

// =====================================================
// 6. VALIDATE EXPORT DATA
// =====================================================

const validateExportData = (data) => {
  if (!isObject(data)) {
    throw new Error("Invalid report export data.");
  }

  const { report, period } = data;

  if (!isObject(report)) {
    throw new Error("Report data is required.");
  }

  const reportType = report.report_type;

  if (!hasOwn(REPORT_TITLES, reportType)) {
    throw new Error("Unsupported report type.");
  }

  if (!isObject(report.summary)) {
    throw new Error("Report summary is required.");
  }

  if (!isObject(period)) {
    throw new Error("Reporting period is required.");
  }

  if (
    !isValidDate(period.start_date) ||
    !isValidDate(period.end_date)
  ) {
    throw new Error("Invalid reporting period.");
  }

  if (period.start_date > period.end_date) {
    throw new Error("Invalid report date range.");
  }

  return reportType;
};

// =====================================================
// 7. PREPARE EXPORT CONTENT
// =====================================================

export const prepareExportContent = (data) => {
  const reportType = validateExportData(data);

  const {
    report,
    period,
    generated_at,
    generated_by,
    branding,
  } = data;

  const summary = SUMMARY_FIELDS[reportType]
    .filter((key) => hasOwn(report.summary, key))
    .map((key) => ({
      key,
      label: getFieldLabel(key),
      value: report.summary[key],
    }));

  const sections = REPORT_SECTIONS[reportType].map(
    (section) => ({
      key: section.key,
      title: section.title,
      columns: SECTION_COLUMNS[section.key],

      rows: Array.isArray(report[section.key])
        ? report[section.key].filter(isObject)
        : [],
    })
  );

  const notes = Array.isArray(report.notes)
    ? report.notes
        .filter((note) => typeof note === "string")
        .map(cleanText)
        .filter(Boolean)
    : [];

  const breakdownLimits = {
    service_breakdown_limit: "Service breakdown",
    event_breakdown_limit: "Event breakdown",
    department_distribution_limit:
      "Department breakdown",
    breakdown_limit: "Financial breakdown",
  };

  for (const [key, label] of Object.entries(
    breakdownLimits
  )) {
    if (
      hasOwn(report, key) &&
      isNumeric(report[key])
    ) {
      notes.push(
        `${label} is limited to ${report[key]} rows per applicable table.`
      );
    }
  }

  if (reportType === "pastoral-care") {
    notes.push(
      "Confidential aggregate report. Authorized internal use only."
    );
  }

  const scope =
    report.scope === "assigned_records_only"
      ? "Assigned records only"
      : report.scope === "all_records"
        ? "All authorized records"
        : null;

  return {
    reportType,
    title: REPORT_TITLES[reportType],

    branding: normalizeBranding(branding),

    period,

    generatedAt:
      generated_at || new Date().toISOString(),

    generatedBy:
      typeof generated_by === "string"
        ? cleanText(generated_by)
        : "Authorized User",

    currency:
      reportType === "finance" ? "GHS" : null,

    scope,
    summary,
    sections,
    notes: [...new Set(notes)],
  };
};

// =====================================================
// 8. SAFE EXPORT FILENAMES
// =====================================================

export const createReportFilename = (
  reportType,
  period,
  format
) => {
  if (!hasOwn(REPORT_TITLES, reportType)) {
    throw new Error("Invalid report type.");
  }

  if (!["csv", "pdf", "xlsx"].includes(format)) {
    throw new Error("Invalid export format.");
  }

  if (
    !isObject(period) ||
    !isValidDate(period.start_date) ||
    !isValidDate(period.end_date) ||
    period.start_date > period.end_date
  ) {
    throw new Error("Invalid export period.");
  }

  return `domeabra_${reportType}_${period.start_date}_${period.end_date}.${format}`;
};

// =====================================================
// 9. CSV FORMULA-INJECTION PROTECTION
// =====================================================

const escapeCsvValue = (value) => {
  let text = String(value ?? "");

  if (
    /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(
      text
    ) ||
    /^[\t\r\n]/.test(text)
  ) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
};

const createCsvRow = (values) =>
  values.map(escapeCsvValue).join(",");

const formatCsvValue = (key, value) => {
  if (value === null || value === undefined) {
    return "";
  }

  if (BOOLEAN_FIELDS.has(key)) {
    if (value === true) return "Yes";
    if (value === false) return "No";
    return "";
  }

  if (
    key === "month" ||
    key.endsWith("_date")
  ) {
    return cleanText(value);
  }

  if (
    !TEXT_FIELDS.has(key) &&
    isNumeric(value)
  ) {
    return String(value).trim();
  }

  return cleanText(value);
};

const createTypedCsvCell = (key, value) => {
  const formatted = formatCsvValue(key, value);

  // Only strictly validated numeric fields
  // bypass formula protection.

  if (
    !TEXT_FIELDS.has(key) &&
    !BOOLEAN_FIELDS.has(key) &&
    !key.endsWith("_date") &&
    isNumeric(formatted)
  ) {
    return formatted;
  }

  return escapeCsvValue(formatted);
};

const getCsvFieldLabel = (key) => {
  if (MONEY_FIELDS.has(key)) {
    return `${getFieldLabel(key)} (GHS)`;
  }

  if (PERCENTAGE_FIELDS.has(key)) {
    return `${getFieldLabel(key)} (%)`;
  }

  return getFieldLabel(key);
};

// =====================================================
// 10. GENERATE BRANDED CSV REPORT
// =====================================================

export const generateCSVReport = (data) => {
  const content = prepareExportContent(data);

  const lines = [
    createCsvRow([content.branding.church_name]),
    createCsvRow([SYSTEM_NAME]),
  ];

  // Dynamic church contact information

  for (const [label, value] of brandingDetails(
    content.branding
  )) {
    lines.push(createCsvRow([label, value]));
  }

  lines.push(
    createCsvRow([content.title]),
    "",

    createCsvRow([
      "Start Date",
      content.period.start_date,
    ]),

    createCsvRow([
      "End Date",
      content.period.end_date,
    ]),

    createCsvRow(["Timezone", TIMEZONE]),

    createCsvRow([
      "Generated At",
      formatDateTime(content.generatedAt),
    ]),

    createCsvRow([
      "Generated By",
      content.generatedBy,
    ])
  );

  if (content.currency) {
    lines.push(
      createCsvRow(["Currency", content.currency])
    );
  }

  if (content.scope) {
    lines.push(
      createCsvRow(["Report Scope", content.scope])
    );
  }

  lines.push(
    "",
    createCsvRow(["EXECUTIVE SUMMARY"]),
    createCsvRow(["Metric", "Value"])
  );

  for (const item of content.summary) {
    lines.push(
      [
        escapeCsvValue(
          getCsvFieldLabel(item.key)
        ),

        createTypedCsvCell(
          item.key,
          item.value
        ),
      ].join(",")
    );
  }

  for (const section of content.sections) {
    lines.push(
      "",
      createCsvRow([section.title])
    );

    if (section.rows.length === 0) {
      lines.push(
        createCsvRow(["No records available"])
      );

      continue;
    }

    lines.push(
      createCsvRow(
        section.columns.map(getCsvFieldLabel)
      )
    );

    for (const row of section.rows) {
      lines.push(
        section.columns
          .map((key) =>
            createTypedCsvCell(key, row[key])
          )
          .join(",")
      );
    }
  }

  if (content.notes.length > 0) {
    lines.push(
      "",
      createCsvRow(["REPORTING NOTES"])
    );

    content.notes.forEach((note, index) => {
      lines.push(
        createCsvRow([index + 1, note])
      );
    });
  }

  lines.push(
    "",
    createCsvRow([
      "Confidential - Authorized Internal Use Only",
    ])
  );

  // Dynamic report footer

  if (content.branding.report_footer) {
    lines.push(
      createCsvRow([
        "Report Footer",
        content.branding.report_footer,
      ])
    );
  }

  // UTF-8 BOM improves spreadsheet compatibility.

  const buffer = Buffer.from(
    "\uFEFF" + lines.join("\r\n"),
    "utf8"
  );

  if (buffer.length > MAX_EXPORT_BYTES) {
    throw new Error(
      "CSV report exceeds the maximum export size."
    );
  }

  return buffer;
};

// =====================================================
// 11. PDF TEXT AND DIMENSIONS
// =====================================================

const pdfText = (value) =>
  cleanText(value)
    .replace(/\u20B5/g, "GHS ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');

const getPageWidth = (doc) =>
  doc.page.width -
  doc.page.margins.left -
  doc.page.margins.right;

const getPageBottom = (doc) =>
  doc.page.height -
  doc.page.margins.bottom -
  18;

// =====================================================
// 12. BRANDED PDF PAGE HEADER
// =====================================================

const drawFittedText = (
  doc,
  text,
  x,
  y,
  width,
  height,
  size,
  minimum,
  font,
  color
) => {
  const value = pdfText(text);

  doc.font(font).fontSize(size);

  while (
    size > minimum &&
    doc.heightOfString(value, {
      width,
      lineGap: 0,
    }) > height
  ) {
    size -= 1;
    doc.fontSize(size);
  }

  doc.fillColor(color).text(value, x, y, {
    width,
    height,
    lineGap: 0,
    ellipsis: true,
  });
};


const drawPageHeader = (doc, content) => {
  const left = doc.page.margins.left;
  const width = getPageWidth(doc);

  const logoBuffer = content.branding.logoBuffer;

  // Reserve space for the logo only when one exists.
  const logoSize = 42;

  const textLeft = logoBuffer
    ? left + logoSize + 12
    : left;

  const textWidth = width - (textLeft - left);

  // ==============================================
  // CHURCH LOGO
  // ==============================================

  if (logoBuffer) {
    try {
      doc.image(
        logoBuffer,
        left,
        25,
        {
          fit: [logoSize, logoSize],
          align: "center",
          valign: "center",
        }
      );
    } catch (error) {
      // If an image cannot be rendered, continue
      // generating the report without the logo.
      console.error(
        "PDF church logo rendering failed:",
        error.message
      );
    }
  }

  // ==============================================
  // CHURCH NAME
  // ==============================================

  drawFittedText(
    doc,
    content.branding.church_name,
    textLeft,
    28,
    textWidth,
    42,
    19,
    9,
    "Helvetica-Bold",
    COLORS.primary
  );

  // ==============================================
  // SYSTEM NAME
  // ==============================================

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text(
      SYSTEM_NAME,
      left,
      73,
      {
        width,
        lineBreak: false,
      }
    );

  // ==============================================
  // HEADER DIVIDER
  // ==============================================

  doc
    .moveTo(left, 87)
    .lineTo(left + width, 87)
    .lineWidth(1.5)
    .strokeColor(COLORS.primary)
    .stroke();

  // ==============================================
  // REPORT TITLE
  // ==============================================

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text(
      pdfText(content.title),
      left,
      95,
      {
        width,
        lineBreak: false,
      }
    );

  doc.x = left;
  doc.y = PDF_BODY_TOP;
};


// =====================================================
// 13. PDF PAGINATION
// =====================================================

const ensureSpace = (doc, requiredHeight) => {
  if (
    doc.y + requiredHeight >
    getPageBottom(doc)
  ) {
    doc.addPage();
    return true;
  }

  return false;
};

const drawSectionTitle = (
  doc,
  title,
  minimumContentHeight = 30
) => {
  const left = doc.page.margins.left;
  const width = getPageWidth(doc);

  ensureSpace(
    doc,
    32 + minimumContentHeight
  );

  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(COLORS.primary)
    .text(pdfText(title), left, doc.y, {
      width,
    });

  doc.moveDown(0.5);
};

// =====================================================
// 14. PDF REPORT METADATA
// =====================================================

const drawReportMetadata = (doc, content) => {
  const left = doc.page.margins.left;
  const width = getPageWidth(doc);

  doc
    .font("Helvetica-Bold")
    .fontSize(23)
    .fillColor(COLORS.text)
    .text(pdfText(content.title), left, doc.y, {
      width,
    });

  doc.moveDown(0.5);

  const metadata = [
    ...brandingDetails(content.branding),

    [
      "Reporting Period",
      `${formatDate(
        content.period.start_date
      )} - ${formatDate(
        content.period.end_date
      )}`,
    ],

    [
      "Generated At",
      `${formatDateTime(
        content.generatedAt
      )} (${TIMEZONE})`,
    ],

    [
      "Generated By",
      content.generatedBy,
    ],
  ];

  if (content.currency) {
    metadata.push([
      "Currency",
      "Ghana Cedi (GHS)",
    ]);
  }

  if (content.scope) {
    metadata.push([
      "Report Scope",
      content.scope,
    ]);
  }

  for (const [label, value] of metadata) {
    const line = pdfText(`${label}: ${value}`);

    doc.font("Helvetica").fontSize(10);

    const height = doc.heightOfString(line, {
      width,
    });

    ensureSpace(doc, height + 6);

    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text(line, left, doc.y, {
        width,
      });

    doc.moveDown(0.3);
  }

  doc.moveDown(0.8);
};

// =====================================================
// 15. PDF TABLE DIMENSIONS
// =====================================================

const getColumnWidths = (doc, columns) => {
  const width = getPageWidth(doc);

  const weights = columns.map((key) => {
    if (
      [
        "service_name",
        "event_name",
        "department_name",
        "category",
        "payment_method",
        "metric",
      ].includes(key)
    ) {
      return 1.8;
    }

    if (
      MONEY_FIELDS.has(key) ||
      key === "value"
    ) {
      return 1.5;
    }

    return 1;
  });

  const totalWeight = weights.reduce(
    (sum, value) => sum + value,
    0
  );

  return weights.map(
    (weight) => (width * weight) / totalWeight
  );
};

const TABLE_FONT_SIZE = 8;
const CELL_PADDING = 6;
const MAX_CELL_CHARACTERS = 300;

const prepareCellText = (value) => {
  const text = pdfText(value);

  return text.length <= MAX_CELL_CHARACTERS
    ? text
    : text.slice(
        0,
        MAX_CELL_CHARACTERS - 3
      ) + "...";
};

const calculateRowHeight = (
  doc,
  cells,
  widths,
  header = false
) => {
  doc
    .font(
      header ? "Helvetica-Bold" : "Helvetica"
    )
    .fontSize(TABLE_FONT_SIZE);

  const heights = cells.map((cell, index) =>
    doc.heightOfString(
      prepareCellText(cell),
      {
        width: Math.max(
          1,
          widths[index] - CELL_PADDING * 2
        ),
        lineGap: 1,
      }
    )
  );

  return Math.max(
    26,
    Math.max(...heights) + CELL_PADDING * 2
  );
};

// =====================================================
// 16. DRAW PDF TABLE ROW
// =====================================================

const drawTableRow = (
  doc,
  cells,
  widths,
  options = {}
) => {
  const {
    header = false,
    alternate = false,
    height,
  } = options;

  const left = doc.page.margins.left;
  const top = doc.y;

  const rowHeight =
    height ||
    calculateRowHeight(
      doc,
      cells,
      widths,
      header
    );

  const totalWidth = widths.reduce(
    (sum, value) => sum + value,
    0
  );

  const background = header
    ? COLORS.primary
    : alternate
      ? COLORS.background
      : COLORS.white;

  doc
    .rect(left, top, totalWidth, rowHeight)
    .fill(background);

  let x = left;

  cells.forEach((cell, index) => {
    doc
      .font(
        header ? "Helvetica-Bold" : "Helvetica"
      )
      .fontSize(TABLE_FONT_SIZE)
      .fillColor(
        header ? COLORS.white : COLORS.text
      )
      .text(
        prepareCellText(cell),
        x + CELL_PADDING,
        top + CELL_PADDING,
        {
          width: Math.max(
            1,
            widths[index] - CELL_PADDING * 2
          ),
          height:
            rowHeight - CELL_PADDING * 2,
          lineGap: 1,
          ellipsis: true,
        }
      );

    x += widths[index];
  });

  if (!header) {
    doc
      .moveTo(left, top + rowHeight)
      .lineTo(
        left + totalWidth,
        top + rowHeight
      )
      .lineWidth(0.5)
      .strokeColor(COLORS.border)
      .stroke();
  }

  doc.x = left;
  doc.y = top + rowHeight;
};

// =====================================================
// 17. DRAW COMPLETE PDF TABLE
// =====================================================

const drawTable = (
  doc,
  title,
  columns,
  rows,
  customHeaders = null
) => {
  if (rows.length === 0) {
    drawSectionTitle(doc, title);

    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text("No records available.");

    doc.moveDown(1.2);
    return;
  }

  const widths = getColumnWidths(
    doc,
    columns
  );

  const headers =
    customHeaders ||
    columns.map(getFieldLabel);

  const headerHeight = calculateRowHeight(
    doc,
    headers,
    widths,
    true
  );

  const firstRowHeight = calculateRowHeight(
    doc,
    rows[0],
    widths
  );

  const maxRowHeight = Math.max(
    30,
    getPageBottom(doc) -
      PDF_BODY_TOP -
      headerHeight -
      50
  );

  drawSectionTitle(
    doc,
    title,
    headerHeight +
      Math.min(firstRowHeight, maxRowHeight)
  );

  drawTableRow(doc, headers, widths, {
    header: true,
    height: headerHeight,
  });

  rows.forEach((cells, index) => {
    const measuredHeight = calculateRowHeight(
      doc,
      cells,
      widths
    );

    const rowHeight = Math.min(
      measuredHeight,
      maxRowHeight
    );

    if (
      doc.y + rowHeight >
      getPageBottom(doc)
    ) {
      doc.addPage();

      drawSectionTitle(
        doc,
        `${title} (Continued)`,
        headerHeight + rowHeight
      );

      drawTableRow(doc, headers, widths, {
        header: true,
        height: headerHeight,
      });
    }

    drawTableRow(doc, cells, widths, {
      alternate: index % 2 === 0,
      height: rowHeight,
    });
  });

  doc.moveDown(1.5);
};

// =====================================================
// 18. EXECUTIVE SUMMARY AND BREAKDOWNS
// =====================================================

const drawExecutiveSummary = (doc, content) => {
  const rows = content.summary.map((item) => [
    item.label,
    formatValue(item.key, item.value),
  ]);

  drawTable(
    doc,
    "Executive Summary",
    ["metric", "value"],
    rows,
    ["Metric", "Value"]
  );
};

const drawReportSections = (doc, content) => {
  for (const section of content.sections) {
    const rows = section.rows.map((row) =>
      section.columns.map((key) =>
        formatValue(key, row[key])
      )
    );

    drawTable(
      doc,
      section.title,
      section.columns,
      rows
    );
  }
};

// =====================================================
// 19. REPORTING NOTES AND CONFIDENTIALITY
// =====================================================

const drawReportingNotes = (doc, content) => {
  if (!content.notes.length) return;

  drawSectionTitle(
    doc,
    "Reporting Notes"
  );

  const left = doc.page.margins.left;
  const width = getPageWidth(doc);

  content.notes.forEach((note, index) => {
    const text = pdfText(
      `${index + 1}. ${note}`
    );

    doc.font("Helvetica").fontSize(9);

    const height = doc.heightOfString(
      text,
      {
        width,
        lineGap: 2,
      }
    );

    ensureSpace(
      doc,
      Math.min(height + 10, 80)
    );

    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(COLORS.muted)
      .text(text, left, doc.y, {
        width,
        lineGap: 2,
      });

    doc.moveDown(0.6);
  });
};

const drawConfidentialityNotice = (
  doc,
  content
) => {
  ensureSpace(doc, 45);

  const left = doc.page.margins.left;
  const width = getPageWidth(doc);

  const message =
    content.reportType === "pastoral-care"
      ? "CONFIDENTIAL: Pastoral care information. Authorized internal use only."
      : "CONFIDENTIAL: For authorized church management use only.";

  doc.moveDown(0.5);

  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(COLORS.warning)
    .text(message, left, doc.y, {
      width,
    });
};

// =====================================================
// 20. CUSTOM PDF FOOTER AND PAGE NUMBERS
// =====================================================

const drawPageFooters = (doc, content) => {
  const range = doc.bufferedPageRange();

  for (
    let index = range.start;
    index < range.start + range.count;
    index++
  ) {
    doc.switchToPage(index);

    const left = doc.page.margins.left;
    const width = getPageWidth(doc);

    const footerY = doc.page.height - 88;
    const pageNumberY = doc.page.height - 24;

    const originalBottom =
      doc.page.margins.bottom;

    // Temporarily allow writing into footer space.

    doc.page.margins.bottom = 0;

    try {
      doc
        .moveTo(left, footerY - 6)
        .lineTo(left + width, footerY - 6)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();

      // Dynamic administrator-defined report footer.

      if (content.branding.report_footer) {
        drawFittedText(
          doc,
          content.branding.report_footer,
          left,
          footerY,
          width,
          55,
          8,
          7,
          "Helvetica",
          COLORS.muted
        );
      }

      // Confidentiality notice remains mandatory.

      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(
          "Confidential - Authorized Internal Use",
          left,
          pageNumberY,
          {
            width: width * 0.7,
            lineBreak: false,
          }
        );

      doc.text(
        `Page ${index - range.start + 1} of ${range.count}`,
        left + width * 0.7,
        pageNumberY,
        {
          width: width * 0.3,
          align: "right",
          lineBreak: false,
        }
      );
    } finally {
      doc.page.margins.bottom =
        originalBottom;
    }
  }
};

// =====================================================
// 21. GENERATE BRANDED PDF REPORT
// =====================================================

export const generatePDFReport = async (data) => {
  const content = prepareExportContent(data);

  return new Promise((resolve, reject) => {
    let doc;

    try {
      doc = new PDFDocument({
        size: "A4",
        layout: "portrait",

        margins: {
          top: PDF_BODY_TOP,
          bottom: PDF_BOTTOM_MARGIN,
          left: 40,
          right: 40,
        },

        bufferPages: true,
        autoFirstPage: false,
        compress: true,

        info: {
          Title: content.title,

          Author:
            content.branding.church_name,

          Subject: "Church Management Report",
          Creator:
            "Domeabra Church Management System",

          Keywords:
            "Domeabra, Reports, Analytics",
        },
      });

      const chunks = [];

      let totalBytes = 0;
      let settled = false;

      const fail = (error) => {
        if (settled) return;

        settled = true;

        chunks.length = 0;

        reject(error);

        if (!doc.destroyed) {
          doc.destroy();
        }
      };

      doc.on("data", (chunk) => {
        if (settled) return;

        totalBytes += chunk.length;

        if (totalBytes > MAX_EXPORT_BYTES) {
          fail(
            new Error(
              "PDF report exceeds the maximum export size."
            )
          );

          return;
        }

        chunks.push(chunk);
      });

      doc.on("error", fail);

      doc.on("end", () => {
        if (settled) return;

        settled = true;

        resolve(Buffer.concat(chunks));
      });

      doc.on("pageAdded", () => {
        drawPageHeader(doc, content);
      });

      try {
        doc.addPage();

        drawReportMetadata(doc, content);

        drawExecutiveSummary(doc, content);

        drawReportSections(doc, content);

        drawReportingNotes(doc, content);

        drawConfidentialityNotice(
          doc,
          content
        );

        drawPageFooters(doc, content);

        doc.end();
      } catch (error) {
        fail(error);
      }
    } catch (error) {
      if (doc && !doc.destroyed) {
        doc.destroy();
      }

      reject(error);
    }
  });
};

// =====================================================
// 22. CENTRAL REPORT EXPORT FUNCTION
// =====================================================


export const generateReportExport = async ({
  format,
  report,
  period,
  generated_at,
  generated_by,
  branding,
}) => {
  const normalizedFormat =
    typeof format === "string"
      ? format.trim().toLowerCase()
      : "";

  if (!["csv", "pdf", "xlsx"].includes(normalizedFormat)) {
    throw new Error(
      "Unsupported export format. Use CSV, PDF, or XLSX."
    );
  }

  const data = {
    report,
    period,
    generated_at,
    generated_by,
    branding,
  };

  const reportType = validateExportData(data);

  const filename = createReportFilename(
    reportType,
    period,
    normalizedFormat
  );

  let buffer;
  let contentType;

  if (normalizedFormat === "csv") {
    buffer = generateCSVReport(data);
    contentType = "text/csv; charset=utf-8";
  } else if (normalizedFormat === "pdf") {
    buffer = await generatePDFReport(data);
    contentType = "application/pdf";
  } else {
    const preparedContent = prepareExportContent(data);

    buffer = await generateExcelReport(preparedContent);

    contentType =
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }

  return {
    filename,
    format: normalizedFormat,
    contentType,
    buffer,
    size: buffer.length,
  };
};

// =====================================================
// 23. DEFAULT EXPORT
// =====================================================

export default generateReportExport;

// =====================================================
// END OF REPORT EXPORT UTILITY
// =====================================================