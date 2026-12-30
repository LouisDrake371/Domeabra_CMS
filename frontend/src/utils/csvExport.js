// ==========================================
// DOMEABRA CSV EXPORT UTILITY
// ==========================================

// Protect against spreadsheet formula injection
const escapeCSVValue = (value) => {
  if (value === null || value === undefined) {
    return '""';
  }

  let text =
    typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

  // Prevent spreadsheet applications from
  // interpreting untrusted values as formulas
  if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text)) {
    text = "'" + text;
  }

  // Escape quotation marks
  text = text.replace(/"/g, '""');

  return `"${text}"`;
};

// ==========================================
// GENERATE CSV CONTENT
// ==========================================

export const generateCSV = (headers, rows) => {
  if (!Array.isArray(headers) || headers.length === 0) {
    throw new Error("CSV headers are required.");
  }

  if (!Array.isArray(rows)) {
    throw new Error("Invalid CSV records.");
  }

  const headerRow = headers
    .map(escapeCSVValue)
    .join(",");

  const dataRows = rows.map((row) => {
    if (
      !Array.isArray(row) ||
      row.length !== headers.length
    ) {
      throw new Error("Invalid CSV row structure.");
    }

    return row.map(escapeCSVValue).join(",");
  });

  return [headerRow, ...dataRows].join("\r\n");
};

// ==========================================
// DOWNLOAD CSV FILE
// ==========================================

export const downloadCSV = ({
  headers,
  rows,
  filename = "domeabra_export.csv",
}) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No records available to export.");
  }

  const csvContent = generateCSV(headers, rows);

  // UTF-8 BOM for Microsoft Excel compatibility
  const blob = new Blob(
    ["\uFEFF", csvContent],
    {
      type: "text/csv;charset=utf-8;",
    }
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename.endsWith(".csv")
    ? filename
    : `${filename}.csv`;

  document.body.appendChild(link);

  try {
    link.click();
  } finally {
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
};

// ==========================================
// GENERATE EXPORT FILENAME
// ==========================================

export const generateExportFilename = (
  prefix = "domeabra_export"
) => {
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

  return `${prefix}_${timestamp}.csv`;
};