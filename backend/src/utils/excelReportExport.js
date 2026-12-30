
import ExcelJS from "exceljs";

const COLORS = {
  primary: "1E3A8A",
  secondary: "2563EB",
  light: "EFF6FF",
  border: "CBD5E1",
  text: "0F172A",
  muted: "64748B",
  white: "FFFFFF",
};

const MAX_EXPORT_BYTES = 20 * 1024 * 1024;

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

const BOOLEAN_FIELDS = new Set([
  "is_active",
  "has_eligible_leader",
]);

const FIELD_LABELS = {
  month: "Month",
  gender: "Gender",
  status: "Status",
  total: "Total",
  new_members: "New Members",
  total_members: "Total Members",
  active_members: "Active Members",
  inactive_members: "Inactive Members",
  transferred_members: "Transferred Members",
  unknown_status_members: "Unknown Status Members",
  active_membership_rate: "Active Membership Rate",
  missing_joined_dates: "Missing Joined Dates",
  total_services: "Total Services",
  services_with_attendance: "Services With Attendance",
  total_attendance_records: "Attendance Records",
  present_count: "Present",
  absent_count: "Absent",
  excused_count: "Excused",
  unknown_count: "Unknown",
  unique_attendees: "Unique Attendees",
  valid_attendance_records: "Valid Attendance Records",
  attendance_rate: "Attendance Rate",
  average_attendance: "Average Attendance",
  average_recorded_service_attendance: "Average Recorded Attendance",
  services_without_attendance: "Services Without Attendance",
  service_name: "Service",
  service_date: "Service Date",
  services: "Services",
  recorded_members: "Recorded Members",
  present: "Present",
  absent: "Absent",
  excused: "Excused",
  total_transactions: "Total Transactions",
  income_transactions: "Income Transactions",
  expense_transactions: "Expense Transactions",
  unknown_type_transactions: "Unknown Type Transactions",
  total_income: "Total Income",
  total_expenditure: "Total Expenditure",
  net_movement: "Net Financial Movement",
  unknown_type_amount: "Unknown Type Amount",
  negative_amount_transactions: "Negative Amount Transactions",
  missing_transaction_dates: "Missing Transaction Dates",
  income: "Income",
  expenditure: "Expenditure",
  transaction_type: "Transaction Type",
  category: "Category",
  transactions: "Transactions",
  total_amount: "Total Amount",
  payment_method: "Payment Method",
  total_departments: "Total Departments",
  active_departments: "Active Departments",
  inactive_departments: "Inactive Departments",
  departments_with_eligible_leaders: "Departments With Eligible Leaders",
  total_enrollments: "Total Enrollments",
  active_enrolled_members: "Active Enrolled Members",
  unassigned_active_members: "Unassigned Active Members",
  new_departments: "New Departments",
  current_enrollments_joined_in_period: "Current Enrollments Joined in Period",
  active_departments_without_eligible_leaders: "Active Departments Without Eligible Leaders",
  leadership_coverage: "Leadership Coverage",
  department_name: "Department",
  is_active: "Active",
  has_eligible_leader: "Eligible Leader",
  total_events: "Total Events",
  total_registrations: "Total Registrations",
  unique_registered_members: "Unique Registered Members",
  pending_count: "Pending",
  finalized_attendance_rate: "Finalized Attendance Rate",
  attendance_recording_rate: "Attendance Recording Rate",
  event_name: "Event",
  event_date: "Event Date",
  registrations: "Registrations",
  pending: "Pending",
  care_type: "Care Type",
  total_records: "Total Records",
  completed_records: "Completed Records",
  open_records: "Open Records",
  in_progress_records: "In Progress Records",
  unknown_status_records: "Unknown Status Records",
  pending_follow_ups: "Pending Follow-ups",
  overdue_follow_ups: "Overdue Follow-ups",
  completion_rate: "Completion Rate",
};

const cleanText = (value) =>
  String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .slice(0, 32767)
    .trim();

const getFieldLabel = (key) =>
  FIELD_LABELS[key] ||
  cleanText(key)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const isNumeric = (value) =>
  typeof value === "number"
    ? Number.isFinite(value)
    : typeof value === "string" &&
      /^-?\d+(?:\.\d+)?$/.test(value.trim());

const formatDate = (value) => {
  if (!value) return "N/A";

  const raw = String(value).slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return cleanText(value);
  }

  const date = new Date(`${raw}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) {
    return cleanText(value);
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
};

const formatMonth = (value) => {
  const raw = String(value ?? "");

  if (!/^\d{4}-\d{2}$/.test(raw)) {
    return cleanText(value) || "N/A";
  }

  const date = new Date(`${raw}-01T00:00:00Z`);

  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
};

const formatDateTime = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "N/A";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Africa/Accra",
  }).format(date);
};

const getCellValue = (key, value) => {
  if (value === null || value === undefined) {
    return "N/A";
  }

  if (BOOLEAN_FIELDS.has(key)) {
    return value === true
      ? "Yes"
      : value === false
        ? "No"
        : "N/A";
  }

  if (key === "month") {
    return formatMonth(value);
  }

  if (key.endsWith("_date")) {
    return formatDate(value);
  }

  if (MONEY_FIELDS.has(key) || PERCENTAGE_FIELDS.has(key)) {
    return isNumeric(value) ? Number(value) : "N/A";
  }

  if (isNumeric(value)) {
    return Number(value);
  }

  return cleanText(value) || "N/A";
};

const applyTitleStyle = (cell) => {
  cell.font = {
    name: "Arial",
    size: 18,
    bold: true,
    color: { argb: COLORS.white },
  };

  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: COLORS.primary },
  };

  cell.alignment = {
    vertical: "middle",
  };
};

const applySectionStyle = (cell) => {
  cell.font = {
    bold: true,
    size: 12,
    color: { argb: COLORS.white },
  };

  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: COLORS.secondary },
  };
};

const applyHeaderStyle = (row) => {
  row.eachCell((cell) => {
    cell.font = {
      bold: true,
      color: { argb: COLORS.white },
    };

    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: COLORS.primary },
    };

    cell.alignment = {
      vertical: "middle",
      wrapText: true,
    };

    cell.border = {
      bottom: {
        style: "thin",
        color: { argb: COLORS.border },
      },
    };
  });

  row.height = 28;
};

const applyDataStyles = (worksheet, startRow, endRow) => {
  for (let rowNumber = startRow; rowNumber <= endRow; rowNumber++) {
    const row = worksheet.getRow(rowNumber);

    row.eachCell((cell) => {
      cell.font = {
        name: "Arial",
        size: 10,
        color: { argb: COLORS.text },
      };

      cell.alignment = {
        vertical: "middle",
        wrapText: true,
      };

      cell.border = {
        bottom: {
          style: "hair",
          color: { argb: COLORS.border },
        },
      };

      if (rowNumber % 2 === 0) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: COLORS.light },
        };
      }
    });
  }
};

const applyNumberFormat = (cell, key) => {
  if (MONEY_FIELDS.has(key)) {
    cell.numFmt = '"GHS" #,##0.00;[Red]-"GHS" #,##0.00';
  }

  if (PERCENTAGE_FIELDS.has(key)) {
    cell.numFmt = '0.00"%"';
  }
};

const addSummarySheet = (workbook, content) => {
  const worksheet = workbook.addWorksheet("Executive Summary");

  worksheet.columns = [
    { width: 38 },
    { width: 30 },
  ];

  const branding = content.branding || {};

  worksheet.mergeCells("A1:B1");
  worksheet.getCell("A1").value =
    cleanText(branding.church_name) || "DOMEABRA";

  applyTitleStyle(worksheet.getCell("A1"));
  worksheet.getRow(1).height = 34;

  worksheet.mergeCells("A2:B2");
  worksheet.getCell("A2").value = "Church Management System";
  worksheet.getCell("A2").font = {
    italic: true,
    color: { argb: COLORS.muted },
  };

  let row = 4;

  const contactDetails = [
    ["Church Motto", branding.church_motto],
    ["Church Address", branding.address],
    ["Church Phone", branding.phone],
    ["Church Email", branding.email],
    ["Church Website", branding.website],
  ].filter(([, value]) => typeof value === "string" && value.trim());

  for (const [label, value] of contactDetails) {
    worksheet.addRow([label, cleanText(value)]);
    row++;
  }

  row = worksheet.rowCount + 2;

  worksheet.mergeCells(row, 1, row, 2);
  worksheet.getCell(row, 1).value = content.title;
  applySectionStyle(worksheet.getCell(row, 1));

  worksheet.addRow(["Start Date", content.period.start_date]);
  worksheet.addRow(["End Date", content.period.end_date]);
  worksheet.addRow(["Timezone", "Africa/Accra"]);
  worksheet.addRow(["Generated At", formatDateTime(content.generatedAt)]);
  worksheet.addRow(["Generated By", cleanText(content.generatedBy)]);

  if (content.currency) {
    worksheet.addRow(["Currency", "Ghana Cedi (GHS)"]);
  }

  if (content.scope) {
    worksheet.addRow(["Report Scope", cleanText(content.scope)]);
  }

  const summaryTitleRow = worksheet.rowCount + 2;

  worksheet.mergeCells(summaryTitleRow, 1, summaryTitleRow, 2);
  worksheet.getCell(summaryTitleRow, 1).value = "EXECUTIVE SUMMARY";
  applySectionStyle(worksheet.getCell(summaryTitleRow, 1));

  const header = worksheet.addRow(["Metric", "Value"]);
  applyHeaderStyle(header);

  for (const item of content.summary) {
    const added = worksheet.addRow([
      item.label,
      getCellValue(item.key, item.value),
    ]);

    applyNumberFormat(added.getCell(2), item.key);
  }

  applyDataStyles(
    worksheet,
    header.number + 1,
    worksheet.rowCount
  );

  worksheet.views = [
    { state: "frozen", ySplit: header.number },
  ];

  worksheet.pageSetup = {
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  return worksheet;
};

const addBreakdownSheets = (workbook, content) => {
  for (const section of content.sections) {
    const worksheet = workbook.addWorksheet(
      section.title.slice(0, 31)
    );

    // These columns originate from SECTION_COLUMNS
    // in reportExport.js, not from arbitrary database keys.
    const columns = section.columns;

    worksheet.columns = columns.length
      ? columns.map((key) => ({
          header: getFieldLabel(key),
          key,
          width: Math.min(
            Math.max(getFieldLabel(key).length + 8, 16),
            32
          ),
        }))
      : [{ header: "Information", key: "information", width: 35 }];

    const titleEndColumn = Math.max(columns.length, 2);

    worksheet.mergeCells(1, 1, 1, titleEndColumn);
    worksheet.getCell(1, 1).value = section.title;
    applyTitleStyle(worksheet.getCell(1, 1));
    worksheet.getRow(1).height = 30;

    if (!section.rows.length) {
      worksheet.addRow(["No records available"]);
      continue;
    }

    const header = worksheet.addRow(
      columns.map(getFieldLabel)
    );

    applyHeaderStyle(header);

    for (const record of section.rows) {
      const added = worksheet.addRow(
        columns.map((key) => getCellValue(key, record[key]))
      );

      columns.forEach((key, index) => {
        applyNumberFormat(added.getCell(index + 1), key);
      });
    }

    applyDataStyles(
      worksheet,
      header.number + 1,
      worksheet.rowCount
    );

    worksheet.views = [
      { state: "frozen", ySplit: header.number },
    ];

    worksheet.autoFilter = {
      from: { row: header.number, column: 1 },
      to: { row: header.number, column: columns.length },
    };

    worksheet.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
  }
};

const addNotesSheet = (workbook, content) => {
  if (!content.notes.length) return;

  const worksheet = workbook.addWorksheet("Report Notes");

  worksheet.columns = [
    { width: 12 },
    { width: 100 },
  ];

  worksheet.mergeCells("A1:B1");
  worksheet.getCell("A1").value = "REPORTING NOTES";
  applyTitleStyle(worksheet.getCell("A1"));

  const header = worksheet.addRow(["No.", "Note"]);
  applyHeaderStyle(header);

  content.notes.forEach((note, index) => {
    worksheet.addRow([
      index + 1,
      cleanText(note),
    ]);
  });

  if (content.reportType === "pastoral-care") {
    worksheet.addRow([]);
    worksheet.addRow([
      "",
      "CONFIDENTIAL: Pastoral care information. Authorized internal use only.",
    ]);
  }

  applyDataStyles(worksheet, 3, worksheet.rowCount);
};

export const generateExcelReport = async (content) => {
  if (
    !content ||
    !Array.isArray(content.summary) ||
    !Array.isArray(content.sections) ||
    !content.period
  ) {
    throw new Error("Invalid prepared report data for Excel export.");
  }

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Domeabra Church Management System";
  workbook.company = "Domeabra";
  workbook.subject = content.title;
  workbook.title = content.title;
  workbook.created = new Date();
  workbook.modified = new Date();

  addSummarySheet(workbook, content);
  addBreakdownSheets(workbook, content);
  addNotesSheet(workbook, content);

  const buffer = await workbook.xlsx.writeBuffer();

  if (buffer.length > MAX_EXPORT_BYTES) {
    throw new Error("Excel report exceeds the maximum export size.");
  }

  return Buffer.from(buffer);
};

export default generateExcelReport;
