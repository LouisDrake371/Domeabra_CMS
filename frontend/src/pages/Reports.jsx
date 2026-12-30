import { useEffect, useRef, useState } from "react";

import {
  BarChart3,
  Users,
  ClipboardCheck,
  Wallet,
  Building2,
  CalendarDays,
  HeartHandshake,
  RefreshCw,
  FileSpreadsheet,
  FileText,
  AlertCircle,
  Loader2,
} from "lucide-react";

import {
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import apiClient, {
  getApiErrorMessage,
} from "../api/apiClient";

import "./Reports.css";

// ======================================================
// REPORT CONFIGURATION
// ======================================================

const COLORS = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#64748b",
];

const MAX_REPORT_DAYS = 3660;

const REPORTS = {
  // MEMBERSHIP
  membership: {
    label: "Membership",
    icon: Users,

    metrics: [
      ["total_members", "Total members"],
      ["active_members", "Active members"],
      ["inactive_members", "Inactive members"],
      ["transferred_members", "Transferred members"],
      ["new_members", "New members"],
      [
        "active_membership_rate",
        "Active membership rate",
        "percent",
      ],
      ["unknown_status_members", "Other / unknown status"],
      ["missing_joined_dates", "Missing joined dates"],
    ],

    charts: [
      {
        title: "Monthly membership growth",
        key: "monthly_growth",
        x: "month",
        series: [["new_members", "New members"]],
        kind: "line",
      },
      {
        title: "Gender distribution",
        key: "gender_distribution",
        x: "gender",
        kind: "pie",
      },
      {
        title: "Membership status",
        key: "status_distribution",
        x: "status",
        kind: "pie",
      },
    ],

    tables: [
      {
        title: "Monthly membership growth",
        key: "monthly_growth",
        columns: [
          ["month", "Month"],
          ["new_members", "New members", "number"],
        ],
      },
    ],
  },

  // ATTENDANCE
  attendance: {
    label: "Attendance",
    icon: ClipboardCheck,

    metrics: [
      ["total_services", "Total services"],
      ["services_with_attendance", "Services with attendance"],
      ["services_without_attendance", "Services without attendance"],
      ["total_attendance_records", "Attendance records"],
      ["present_count", "Present"],
      ["absent_count", "Absent"],
      ["excused_count", "Excused"],
      ["unknown_count", "Unknown status"],
      ["valid_attendance_records", "Valid attendance records"],
      ["unique_attendees", "Unique attendees"],
      ["attendance_rate", "Attendance rate", "percent"],
      ["average_attendance", "Average per service", "decimal"],
      [
        "average_recorded_service_attendance",
        "Average per recorded service",
        "decimal",
      ],
    ],

    charts: [
      {
        title: "Monthly attendance",
        key: "monthly_attendance",
        x: "month",
        series: [
          ["present", "Present"],
          ["absent", "Absent"],
          ["excused", "Excused"],
        ],
      },
      {
        title: "Monthly attendance rate",
        key: "monthly_attendance",
        x: "month",
        kind: "line",
        series: [
          ["attendance_rate", "Attendance rate"],
        ],
        format: "percent",
      },
    ],

    tables: [
      {
        title: "Service attendance breakdown",
        key: "service_breakdown",
        limitKey: "service_breakdown_limit",

        columns: [
          ["service_name", "Service"],
          ["service_date", "Date"],
          ["recorded_members", "Recorded", "number"],
          ["present", "Present", "number"],
          ["absent", "Absent", "number"],
          ["excused", "Excused", "number"],
          ["attendance_rate", "Rate", "percent"],
        ],
      },
    ],
  },

  // FINANCE
  finance: {
    label: "Finance",
    icon: Wallet,

    metrics: [
      ["total_income", "Total income", "money"],
      ["total_expenditure", "Total expenditure", "money"],
      ["net_movement", "Net movement", "money"],
      ["total_transactions", "Total transactions"],
      ["income_transactions", "Income transactions"],
      ["expense_transactions", "Expense transactions"],
      ["unknown_type_transactions", "Unknown transaction types"],
      ["unknown_type_amount", "Unknown type amount", "money"],
      ["negative_amount_transactions", "Negative amount transactions"],
      ["missing_transaction_dates", "Missing transaction dates"],
    ],

    charts: [
      {
        title: "Monthly income and expenditure",
        key: "monthly_finance",
        x: "month",
        format: "money",

        series: [
          ["income", "Income"],
          ["expenditure", "Expenditure"],
        ],
      },
      {
        title: "Monthly net movement",
        key: "monthly_finance",
        x: "month",
        format: "money",
        kind: "line",

        series: [
          ["net_movement", "Net movement"],
        ],
      },
    ],

    tables: [
      {
        title: "Category breakdown",
        key: "category_breakdown",
        limitKey: "breakdown_limit",

        columns: [
          ["transaction_type", "Type", "label"],
          ["category", "Category"],
          ["transactions", "Transactions", "number"],
          ["total_amount", "Total amount", "money"],
        ],
      },
      {
        title: "Payment method breakdown",
        key: "payment_method_breakdown",
        limitKey: "breakdown_limit",

        columns: [
          ["payment_method", "Payment method", "label"],
          ["transaction_type", "Type", "label"],
          ["transactions", "Transactions", "number"],
          ["total_amount", "Total amount", "money"],
        ],
      },
    ],
  },

  // DEPARTMENTS
  departments: {
    label: "Departments",
    icon: Building2,

    metrics: [
      ["total_departments", "Total departments"],
      ["active_departments", "Active departments"],
      ["inactive_departments", "Inactive departments"],
      ["total_enrollments", "Total enrollments"],
      ["active_enrolled_members", "Active enrolled members"],
      ["unassigned_active_members", "Unassigned active members"],
      [
        "departments_with_eligible_leaders",
        "Departments with eligible leaders",
      ],
      [
        "active_departments_without_eligible_leaders",
        "Active departments without eligible leaders",
      ],
      ["leadership_coverage", "Leadership coverage", "percent"],
      ["new_departments", "New departments"],
      [
        "current_enrollments_joined_in_period",
        "Current enrollments joined in period",
      ],
    ],

    charts: [
      {
        title: "Department enrollment (first 10)",
        key: "department_distribution",
        x: "department_name",
        slice: 10,

        series: [
          ["active_members", "Active members"],
          ["inactive_members", "Non-active members"],
        ],
      },
    ],

    tables: [
      {
        title: "Department distribution",
        key: "department_distribution",
        limitKey: "department_distribution_limit",

        columns: [
          ["department_name", "Department"],
          ["is_active", "Status", "status"],
          ["has_eligible_leader", "Eligible leader", "boolean"],
          ["total_members", "Members", "number"],
          ["active_members", "Active", "number"],
          ["inactive_members", "Non-active", "number"],
        ],
      },
    ],
  },

  // EVENTS
  events: {
    label: "Events",
    icon: CalendarDays,

    metrics: [
      ["total_events", "Total events"],
      ["total_registrations", "Registrations"],
      ["unique_registered_members", "Unique registered members"],
      ["present_count", "Present"],
      ["absent_count", "Absent"],
      ["excused_count", "Excused"],
      ["pending_count", "Pending"],
      ["unknown_count", "Unknown status"],
      ["attendance_rate", "Attendance rate", "percent"],
      [
        "finalized_attendance_rate",
        "Finalized attendance rate",
        "percent",
      ],
      [
        "attendance_recording_rate",
        "Attendance recording rate",
        "percent",
      ],
    ],

    charts: [
      {
        title: "Monthly event registrations",
        key: "monthly_events",
        x: "month",

        series: [
          ["registrations", "Registrations"],
          ["present", "Present"],
        ],
      },
      {
        title: "Monthly events",
        key: "monthly_events",
        x: "month",
        kind: "line",

        series: [
          ["events", "Events"],
        ],
      },
    ],

    tables: [
      {
        title: "Event attendance breakdown",
        key: "event_breakdown",
        limitKey: "event_breakdown_limit",

        columns: [
          ["event_name", "Event"],
          ["event_date", "Date"],
          ["registrations", "Registrations", "number"],
          ["present", "Present", "number"],
          ["absent", "Absent", "number"],
          ["excused", "Excused", "number"],
          ["pending", "Pending", "number"],
          ["attendance_rate", "Rate", "percent"],
        ],
      },
    ],
  },

  // PASTORAL CARE
  "pastoral-care": {
    label: "Pastoral Care",
    icon: HeartHandshake,

    metrics: [
      ["total_records", "Total records"],
      ["open_records", "Open"],
      ["in_progress_records", "In progress"],
      ["completed_records", "Completed"],
      ["unknown_status_records", "Unknown status"],
      ["pending_follow_ups", "Pending follow-ups"],
      ["overdue_follow_ups", "Overdue follow-ups"],
      ["completion_rate", "Completion rate", "percent"],
    ],

    charts: [
      {
        title: "Monthly pastoral care",
        key: "monthly_care",
        x: "month",

        series: [
          ["total_records", "Records"],
          ["completed_records", "Completed"],
        ],
      },
      {
        title: "Care type distribution",
        key: "care_type_distribution",
        x: "care_type",
        kind: "pie",
      },
    ],

    tables: [
      {
        title: "Care type distribution",
        key: "care_type_distribution",

        columns: [
          ["care_type", "Care type", "label"],
          ["total", "Records", "number"],
        ],
      },
    ],
  },
};

// ======================================================
// DATE HELPERS
// ======================================================

const todayInGhana = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((part) => part.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
};

const initialPeriod = () => {
  const today = todayInGhana();

  return {
    start_date: `${today.slice(0, 4)}-01-01`,
    end_date: today,
  };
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

const validatePeriod = (period) => {
  if (
    !validDate(period.start_date) ||
    !validDate(period.end_date)
  ) {
    return "Please enter valid start and end dates.";
  }

  if (period.start_date > period.end_date) {
    return "Start date cannot be after end date.";
  }

  if (period.end_date > todayInGhana()) {
    return "End date cannot be in the future.";
  }

  const days =
    (Date.parse(period.end_date) -
      Date.parse(period.start_date)) /
      86400000 +
    1;

  if (days > MAX_REPORT_DAYS) {
    return "The report period cannot exceed 3660 days.";
  }

  return "";
};

// ======================================================
// DATA FORMATTERS
// ======================================================

const humanize = (value) =>
  String(value ?? "Unknown")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatValue = (value, type = "text") => {
  if (value == null || value === "") {
    return "—";
  }

  if (type === "boolean") {
    return value === true ? "Yes" : "No";
  }

  if (type === "status") {
    return value === true ? "Active" : "Inactive";
  }

  if (type === "label") {
    return humanize(value);
  }

  if (
    !["money", "number", "decimal", "percent"].includes(type)
  ) {
    return String(value);
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  if (type === "money") {
    return new Intl.NumberFormat("en-GH", {
      style: "currency",
      currency: "GHS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(number);
  }

  if (type === "percent") {
    return `${number.toLocaleString("en-GH", {
      maximumFractionDigits: 2,
    })}%`;
  }

  return number.toLocaleString("en-GH", {
    maximumFractionDigits: type === "decimal" ? 2 : 0,
  });
};

const knownReport = (type) =>
  Object.hasOwn(REPORTS, type);

const periodMatches = (one, two) =>
  one?.start_date === two?.start_date &&
  one?.end_date === two?.end_date;

const errorMessage = (error, fallback) =>
  getApiErrorMessage(error, fallback) || fallback;

// ======================================================
// SECURE DOWNLOAD HELPERS
// ======================================================

// Keep JSON errors readable by the centralized API client.

const decodeExportResponse = (
  data,
  headers,
  status
) => {
  const contentType = String(
    headers?.get?.("content-type") ||
    headers?.["content-type"] ||
    ""
  ).toLowerCase();

  if (
    contentType.includes("json") ||
    status >= 400
  ) {
    try {
      const text =
        typeof data === "string"
          ? data
          : new TextDecoder().decode(data);

      return JSON.parse(text);
    } catch {
      return data;
    }
  }

  return data;
};

// Retrieve and validate the server-generated filename.

const downloadFilename = (
  header,
  type,
  period,
  format
) => {
  const match = String(header || "").match(
    /(?:^|;)\s*filename\s*=\s*"?([a-zA-Z0-9_.-]+)"?(?:\s*;|\s*$)/i
  );

  if (
    match &&
    match[1].length <= 180 &&
    match[1].endsWith(`.${format}`) &&
    !match[1].startsWith(".")
  ) {
    return match[1];
  }

  return `domeabra_${type}_${period.start_date}_${period.end_date}.${format}`;
};

// Trigger browser file download.

const saveDownload = (
  data,
  contentType,
  filename
) => {
  const blob = new Blob([data], {
    type: contentType,
  });

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  try {
    document.body.appendChild(link);

    link.click();
  } finally {
    link.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
};

// ======================================================
// REUSABLE STATISTICS CARDS
// ======================================================

function StatCards({ metrics, summary }) {
  return (
    <div
      className="reports-summary-grid reports-stats-grid"
      style={{
        display: "grid",
        gridTemplateColumns:
          "repeat(auto-fit, minmax(min(100%, 190px), 1fr))",
        gap: 16,
      }}
    >
      {metrics.map(
        ([key, label, type = "number"]) => (
          <article
            className="reports-stat-card reports-summary-card"
            key={key}
          >
            <p className="reports-stat-label">
              {label}
            </p>

            <h3 className="reports-stat-value">
              {formatValue(summary?.[key], type)}
            </h3>
          </article>
        )
      )}
    </div>
  );
}

// ======================================================
// REUSABLE REPORT CHART
// ======================================================

function ReportChart({ chart, report }) {
  const rawData = Array.isArray(report[chart.key])
    ? report[chart.key]
    : [];

  const series =
    chart.series || [["total", "Total"]];

  const selected = chart.slice
    ? rawData.slice(0, chart.slice)
    : rawData;

  const data = selected.map((row) => {
    const item = { ...row };

    if (chart.kind === "pie") {
      item[chart.x] = humanize(row[chart.x]);
    }

    for (const [key] of series) {
      item[key] =
        row[key] == null || row[key] === ""
          ? null
          : Number(row[key]);

      if (!Number.isFinite(item[key])) {
        item[key] = null;
      }
    }

    return item;
  });

  const isPie = chart.kind === "pie";

  const pieData = isPie
    ? data.filter((item) => item.total > 0)
    : [];

  const hasData = isPie
    ? pieData.length > 0
    : data.some((item) =>
        series.some(([key]) => item[key] !== null)
      );

  const Chart =
    chart.kind === "line" ? LineChart : BarChart;

  return (
    <section
      className="reports-chart-card"
      style={{ minWidth: 0 }}
    >
      <h3>{chart.title}</h3>

      {!hasData ? (
        <p className="reports-empty">
          No data available for this chart.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          {isPie ? (
            <PieChart>
              <Pie
                data={pieData}
                dataKey="total"
                nameKey={chart.x}
                innerRadius={48}
                outerRadius={90}
                paddingAngle={2}
                isAnimationActive={false}
              >
                {pieData.map((entry, index) => (
                  <Cell
                    key={entry[chart.x]}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Pie>

              <Legend />

              <Tooltip
                formatter={(value) =>
                  formatValue(value, "number")
                }
              />
            </PieChart>
          ) : (
            <Chart
              data={data}
              margin={{
                top: 12,
                right: 12,
                bottom: 12,
                left: 8,
              }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
              />

              <XAxis
                dataKey={chart.x}
                tick={{ fontSize: 11 }}
                minTickGap={18}
              />

              <YAxis
                width={chart.format === "money" ? 90 : 55}
                tick={{ fontSize: 11 }}
                tickFormatter={(value) =>
                  formatValue(
                    value,
                    chart.format || "number"
                  )
                }
                domain={
                  chart.format === "percent"
                    ? [0, 100]
                    : ["auto", "auto"]
                }
              />

              <Tooltip
                formatter={(value) =>
                  formatValue(
                    value,
                    chart.format || "number"
                  )
                }
              />

              <Legend />

              {series.map(([key, label], index) =>
                chart.kind === "line" ? (
                  <Line
                    key={key}
                    dataKey={key}
                    name={label}
                    type="monotone"
                    stroke={COLORS[index % COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : (
                  <Bar
                    key={key}
                    dataKey={key}
                    name={label}
                    fill={COLORS[index % COLORS.length]}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                )
              )}
            </Chart>
          )}
        </ResponsiveContainer>
      )}
    </section>
  );
}

// ======================================================
// REUSABLE REPORT TABLE
// ======================================================

function ReportTable({ table, report }) {
  const data = Array.isArray(report[table.key])
    ? report[table.key]
    : [];

  return (
    <section className="reports-table-card">
      <h3>{table.title}</h3>

      {report[table.limitKey] != null && (
        <p>
          Showing up to {report[table.limitKey]} records.
        </p>
      )}

      <div
        className="reports-table-wrapper"
        style={{ overflowX: "auto" }}
      >
        <table className="reports-table">
          <thead>
            <tr>
              {table.columns.map(([key, label]) => (
                <th key={key} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {data.length ? (
              data.map((row, index) => (
                <tr key={row.id ?? index}>
                  {table.columns.map(([key, , type]) => (
                    <td key={key}>
                      {formatValue(row[key], type)}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={table.columns.length}>
                  No records available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ======================================================
// MAIN REPORTS COMPONENT
// ======================================================

export default function Reports() {
  // Date filters

  const [draftPeriod, setDraftPeriod] =
    useState(initialPeriod);

  const [period, setPeriod] =
    useState(initialPeriod);

  // Navigation

  const [selectedType, setSelectedType] =
    useState("overview");

  const [refreshKey, setRefreshKey] = useState(0);

  // Report data

  const [overview, setOverview] = useState(null);
  const [detail, setDetail] = useState(null);

  // Loading states

  const [loadingOverview, setLoadingOverview] =
    useState(true);

  const [loadingReport, setLoadingReport] =
    useState(false);

  // Error and success messages

  const [overviewError, setOverviewError] =
    useState("");

  const [reportError, setReportError] =
    useState("");

  const [filterError, setFilterError] =
    useState("");

  const [exportError, setExportError] =
    useState("");

  const [message, setMessage] = useState("");

  // Export state

  const [exporting, setExporting] = useState(null);

  const exportRequest = useRef(null);

  // ======================================================
  // ROLE-BASED REPORT ACCESS
  // ======================================================

  const allowed = Array.isArray(
    overview?.allowed_reports
  )
    ? overview.allowed_reports.filter(knownReport)
    : [];

  const filtersChanged = !periodMatches(
    draftPeriod,
    period
  );

  const overviewReady =
    !loadingOverview &&
    periodMatches(overview?.period, period);

  const activeDetail =
    overviewReady &&
    detail?.report?.report_type === selectedType &&
    periodMatches(detail?.period, period)
      ? detail
      : null;

  const canExport = Boolean(
    !loadingOverview &&
    !loadingReport &&
    activeDetail &&
    !reportError &&
    allowed.includes(selectedType) &&
    !filtersChanged &&
    !filterError &&
    !exporting
  );

  // ======================================================
  // LOAD REPORTS SUMMARY
  // ======================================================

  useEffect(() => {
    const controller = new AbortController();

    setLoadingOverview(true);
    setOverview(null);
    setDetail(null);
    setOverviewError("");

    const load = async () => {
      try {
        const { data } = await apiClient.get(
          "/reports/summary",
          {
            params: period,
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) {
          return;
        }

        if (
          !data?.success ||
          !Array.isArray(data.allowed_reports) ||
          !data.summary ||
          !periodMatches(data.period, period)
        ) {
          throw new Error(
            "Invalid reports summary response."
          );
        }

        const permitted =
          data.allowed_reports.filter(knownReport);

        setOverview(data);

        setSelectedType((previous) =>
          previous === "overview" ||
          permitted.includes(previous)
            ? previous
            : "overview"
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setOverviewError(
            errorMessage(
              error,
              "Unable to load reports."
            )
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingOverview(false);
        }
      }
    };

    load();

    return () => controller.abort();
  }, [period, refreshKey]);

  // ======================================================
  // LOAD INDIVIDUAL REPORT
  // ======================================================

  useEffect(() => {
    setDetail(null);
    setReportError("");

    if (
      !overview ||
      !periodMatches(overview.period, period) ||
      selectedType === "overview" ||
      !overview.allowed_reports.includes(selectedType)
    ) {
      setLoadingReport(false);
      return;
    }

    const controller = new AbortController();

    setLoadingReport(true);

    const load = async () => {
      try {
        const { data } = await apiClient.get(
          `/reports/${selectedType}`,
          {
            params: period,
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) {
          return;
        }

        if (
          !data?.success ||
          data.report?.report_type !== selectedType ||
          !data.report.summary ||
          !periodMatches(data.period, period)
        ) {
          throw new Error(
            "Invalid individual report response."
          );
        }

        setDetail(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          setReportError(
            errorMessage(
              error,
              "Unable to load this report."
            )
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingReport(false);
        }
      }
    };

    load();

    return () => controller.abort();
  }, [overview, selectedType, period]);

  // Cancel pending export when leaving the page.

  useEffect(
    () => () => exportRequest.current?.abort(),
    []
  );

  // ======================================================
  // CLEAR EXPORT MESSAGES
  // ======================================================

  const clearMessages = () => {
    setExportError("");
    setMessage("");
  };

  // ======================================================
  // SELECT REPORT
  // ======================================================

  const selectReport = (type) => {
    if (
      exportRequest.current ||
      (type !== "overview" && !allowed.includes(type))
    ) {
      return;
    }

    if (type !== selectedType) {
      setDetail(null);
      setReportError("");

      clearMessages();

      setSelectedType(type);
    }
  };

  // ======================================================
  // APPLY DATE FILTERS
  // ======================================================

  const applyPeriod = (event) => {
    event.preventDefault();

    if (exportRequest.current) {
      return;
    }

    clearMessages();

    const validation = validatePeriod(draftPeriod);

    setFilterError(validation);

    if (validation) {
      return;
    }

    setOverview(null);
    setDetail(null);
    setLoadingOverview(true);

    setPeriod({ ...draftPeriod });
  };

  // ======================================================
  // RESET DATE FILTERS
  // ======================================================

  const resetPeriod = () => {
    if (exportRequest.current) {
      return;
    }

    const next = initialPeriod();

    setDraftPeriod(next);
    setFilterError("");

    clearMessages();

    setOverview(null);
    setDetail(null);
    setLoadingOverview(true);

    setPeriod(next);
  };

  // ======================================================
  // REFRESH REPORTS
  // ======================================================

  const refreshReports = () => {
    if (exportRequest.current) {
      return;
    }

    clearMessages();

    setOverview(null);
    setDetail(null);
    setLoadingOverview(true);

    setRefreshKey((previous) => previous + 1);
  };

  // ======================================================
  // CSV AND PDF REPORT EXPORT
  // ======================================================

  const handleExport = async (format) => {
    if (
      !canExport ||
      exportRequest.current ||
      !["csv", "pdf"].includes(format)
    ) {
      return;
    }

    const controller = new AbortController();

    exportRequest.current = controller;

    setExporting(format);

    clearMessages();

    const reportType = selectedType;

    const exportPeriod = activeDetail.period;

    try {
      const response = await apiClient.post(
        "/reports/export",

        {
          report_type: reportType,
          format,
          start_date: exportPeriod.start_date,
          end_date: exportPeriod.end_date,
        },

        {
          responseType: "arraybuffer",
          transformResponse: [decodeExportResponse],
          signal: controller.signal,
          timeout: 60000,
        }
      );

      if (controller.signal.aborted) {
        return;
      }

      const contentType = String(
        response.headers?.get?.("content-type") ||
        response.headers?.["content-type"] ||
        ""
      ).toLowerCase();

      const expected =
        format === "pdf"
          ? "application/pdf"
          : "text/csv";

      // Validate the downloaded response.

      if (
        !(response.data instanceof ArrayBuffer) ||
        response.data.byteLength === 0 ||
        contentType.split(";")[0].trim() !== expected
      ) {
        throw new Error(
          "The server did not return a valid report file."
        );
      }

      // Get the backend-generated filename.

      const filename = downloadFilename(
        response.headers?.get?.("content-disposition") ||
          response.headers?.["content-disposition"],
        reportType,
        exportPeriod,
        format
      );

      // Download the report.

      saveDownload(
        response.data,
        contentType,
        filename
      );

      setMessage(
        `${format.toUpperCase()} download started.`
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        setExportError(
          errorMessage(
            error,
            "Report export failed. Please try again."
          )
        );
      }
    } finally {
      if (exportRequest.current === controller) {
        exportRequest.current = null;

        if (!controller.signal.aborted) {
          setExporting(null);
        }
      }
    }
  };

  // ======================================================
  // SELECTED REPORT
  // ======================================================

  const selected = REPORTS[selectedType];

  const busy =
    loadingOverview || loadingReport;

  // ======================================================
  // REPORTS USER INTERFACE
  // ======================================================

  return (
    <div className="reports-page">

      {/* PAGE HEADER */}

      <header className="reports-page-header">
        <div>
          <h1>
            <BarChart3 size={28} />
            Reports &amp; Analytics
          </h1>

          <p>
            Review church statistics and download
            authorized reports.
          </p>
        </div>

        <button
          type="button"
          className="reports-btn-refresh reports-refresh-button"
          onClick={refreshReports}
          disabled={busy || Boolean(exporting)}
        >
          <RefreshCw size={18} />
          Refresh
        </button>
      </header>

      {/* REPORT DATE FILTERS */}

      <form
        className="reports-filter-card"
        onSubmit={applyPeriod}
      >
        <div
          className="reports-toolbar"
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            alignItems: "end",
          }}
        >
          <div className="reports-filter-group">
            <label htmlFor="report-start-date">
              Start date
            </label>

            <input
              id="report-start-date"
              type="date"
              required
              max={todayInGhana()}
              value={draftPeriod.start_date}
              disabled={Boolean(exporting)}
              onChange={(e) => {
                setDraftPeriod((previous) => ({
                  ...previous,
                  start_date: e.target.value,
                }));

                setFilterError("");

                clearMessages();
              }}
            />
          </div>

          <div className="reports-filter-group">
            <label htmlFor="report-end-date">
              End date
            </label>

            <input
              id="report-end-date"
              type="date"
              required
              max={todayInGhana()}
              value={draftPeriod.end_date}
              disabled={Boolean(exporting)}
              onChange={(e) => {
                setDraftPeriod((previous) => ({
                  ...previous,
                  end_date: e.target.value,
                }));

                setFilterError("");

                clearMessages();
              }}
            />
          </div>

          <button
            className="reports-btn-primary reports-btn-apply"
            type="submit"
            disabled={busy || Boolean(exporting)}
          >
            Apply filters
          </button>

          <button
            className="reports-btn-secondary reports-btn-reset"
            type="button"
            onClick={resetPeriod}
            disabled={busy || Boolean(exporting)}
          >
            Reset
          </button>
        </div>

        {filterError && (
          <p className="reports-error" role="alert">
            {filterError}
          </p>
        )}
      </form>

      {/* ROLE-BASED REPORT TABS */}

      {overviewReady && (
        <>
          <nav
            className="reports-tabs"
            aria-label="Report categories"
          >
            {["overview", ...allowed].map((type) => {
              const Icon =
                type === "overview"
                  ? BarChart3
                  : REPORTS[type].icon;

              return (
                <button
                  type="button"
                  key={type}
                  className={`reports-tab ${
                    selectedType === type
                      ? "active reports-tab-active"
                      : ""
                  }`}
                  aria-pressed={selectedType === type}
                  disabled={Boolean(exporting)}
                  onClick={() => selectReport(type)}
                >
                  <Icon size={18} />

                  {type === "overview"
                    ? "Overview"
                    : REPORTS[type].label}
                </button>
              );
            })}
          </nav>

          {/* REPORT TOOLBAR */}

          <div
            className="reports-toolbar"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div className="reports-period">
              <strong>
                {selectedType === "overview"
                  ? "Reports overview"
                  : selected?.label + " report"}
              </strong>

              <p>
                {period.start_date} to {period.end_date}
              </p>
            </div>

            {/* CSV AND PDF EXPORT BUTTONS */}

            {selectedType !== "overview" && (
              <div
                className="reports-export-actions"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <button
                  type="button"
                  className="reports-btn-export reports-btn-csv"
                  onClick={() => handleExport("csv")}
                  disabled={!canExport}
                >
                  {exporting === "csv" ? (
                    <Loader2
                      size={18}
                      className="reports-spinner"
                    />
                  ) : (
                    <FileSpreadsheet size={18} />
                  )}

                  {exporting === "csv"
                    ? "Preparing CSV..."
                    : "Export CSV"}
                </button>

                <button
                  type="button"
                  className="reports-btn-export reports-btn-pdf"
                  onClick={() => handleExport("pdf")}
                  disabled={!canExport}
                >
                  {exporting === "pdf" ? (
                    <Loader2
                      size={18}
                      className="reports-spinner"
                    />
                  ) : (
                    <FileText size={18} />
                  )}

                  {exporting === "pdf"
                    ? "Preparing PDF..."
                    : "Export PDF"}
                </button>
              </div>
            )}
          </div>

          {filtersChanged && (
            <p className="reports-info">
              Apply the changed dates before exporting.
            </p>
          )}
        </>
      )}

      {/* ERROR MESSAGES */}

      {overviewError && (
        <div
          role="alert"
          className="reports-error reports-alert"
        >
          <AlertCircle size={18} />
          {overviewError}
        </div>
      )}

      {reportError && (
        <div
          role="alert"
          className="reports-error reports-alert"
        >
          <AlertCircle size={18} />
          {reportError}
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="reports-error reports-alert"
        >
          <AlertCircle size={18} />
          {exportError}
        </div>
      )}

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          role="status"
          className="reports-success reports-alert"
        >
          {message}
        </div>
      )}

      {/* REPORT CONTENT */}

      <div className="reports-content">

        {/* LOADING STATE */}

        {busy && (
          <div
            className="reports-loading"
            role="status"
          >
            <Loader2 size={24} />
            Loading reports...
          </div>
        )}

        {/* REPORTS OVERVIEW */}

        {!loadingOverview &&
          overviewReady &&
          selectedType === "overview" && (
            <div
              className="reports-overview-grid"
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
                gap: 16,
              }}
            >
              {allowed.length === 0 && (
                <p>
                  No reports are available for your account.
                </p>
              )}

              {allowed.map((type) => {
                const config = REPORTS[type];
                const Icon = config.icon;

                return (
                  <section
                    key={type}
                    className="reports-overview-card reports-summary-card"
                  >
                    <h3>
                      <Icon size={20} />
                      {config.label}
                    </h3>

                    <dl className="reports-overview-stats">
                      {config.metrics
                        .slice(0, 3)
                        .map(
                          ([
                            key,
                            label,
                            fieldType = "number",
                          ]) => (
                            <div key={key}>
                              <dt>{label}</dt>

                              <dd>
                                {formatValue(
                                  overview.summary?.[type]?.[key],
                                  fieldType
                                )}
                              </dd>
                            </div>
                          )
                        )}
                    </dl>

                    <button
                      type="button"
                      className="reports-btn-primary"
                      onClick={() => selectReport(type)}
                    >
                      View report
                    </button>
                  </section>
                );
              })}
            </div>
          )}

        {/* INDIVIDUAL REPORT */}

        {!busy && activeDetail && selected && (
          <>
            {/* PASTORAL CARE CONFIDENTIALITY */}

            {selectedType === "pastoral-care" && (
              <p className="reports-info">
                Scope:{" "}
                {activeDetail.report.scope === "all_records"
                  ? "All records"
                  : "Assigned records only"}
                . Confidential descriptions and member
                identities are excluded.
              </p>
            )}

            {/* REPORT STATISTICS */}

            <StatCards
              metrics={selected.metrics}
              summary={activeDetail.report.summary}
            />

            {/* REPORT CHARTS */}

            <div
              className="reports-charts-grid reports-chart-grid"
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
                gap: 16,
                marginTop: 20,
              }}
            >
              {selected.charts.map((chart) => (
                <ReportChart
                  key={chart.title}
                  chart={chart}
                  report={activeDetail.report}
                />
              ))}
            </div>

            {/* REPORT TABLES */}

            <div
              className="reports-tables"
              style={{
                display: "grid",
                gap: 16,
                marginTop: 20,
              }}
            >
              {selected.tables.map((table) => (
                <ReportTable
                  key={table.key}
                  table={table}
                  report={activeDetail.report}
                />
              ))}
            </div>

            {/* REPORT NOTES */}

            {Array.isArray(activeDetail.report.notes) &&
              activeDetail.report.notes.length > 0 && (
                <section className="reports-notes">
                  <h3>Report notes</h3>

                  <ul>
                    {activeDetail.report.notes.map(
                      (note, index) => (
                        <li key={index}>{note}</li>
                      )
                    )}
                  </ul>
                </section>
              )}
          </>
        )}
      </div>
    </div>
  );
}