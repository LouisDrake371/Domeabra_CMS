import {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";

import apiClient, {
  getStoredUser,
  getAuthToken,
  getApiErrorMessage,
} from "../api/apiClient";

import {
  downloadCSV,
  generateExportFilename,
} from "../utils/csvExport";

import "./AuditLogs.css";

// ==========================================
// CONFIGURATION
// ==========================================

const MAX_EXPORT_RECORDS = 5000;

const INITIAL_FILTERS = {
  search: "",
  action: "",
  table_name: "",
  user_id: "",
  start_date: "",
  end_date: "",
};

const EMPTY_FILTER_OPTIONS = {
  actions: [],
  tables: [],
  users: [],
};

const EMPTY_PAGINATION = {
  total: 0,
  total_pages: 0,
};

const CSV_HEADERS = [
  "Audit ID",
  "User ID",
  "User Name",
  "Role at Time of Action",
  "Action",
  "Module",
  "Record ID",
  "Status",
  "Date and Time (UTC)",
];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const isCancelled = (error, signal) =>
  signal?.aborted ||
  error?.code === "ERR_CANCELED";

const formatAction = (action) =>
  String(action || "Unknown")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );

const formatDate = (date) => {
  if (!date) return "—";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "—";
  }

  return parsedDate.toLocaleString("en-GB", {
    timeZone: "Africa/Accra",
  });
};

const formatExportDate = (date) => {
  if (!date) return "";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "";
  }

  return parsedDate.toISOString();
};

const getStatus = (log) => {
  const status =
    log.status || log.details?.status;

  if (
    [
      "success",
      "failed",
      "denied",
      "blocked",
      "recorded",
    ].includes(status)
  ) {
    return status;
  }

  const action = String(log.action || "");

  if (action.includes("DENIED")) {
    return "denied";
  }

  if (action.includes("FAILED")) {
    return "failed";
  }

  if (action.includes("BLOCKED")) {
    return "blocked";
  }

  if (
    action.includes("SUCCESS") ||
    action === "AUDIT_LOGS_EXPORTED"
  ) {
    return "success";
  }

  return "recorded";
};

const buildFilterParams = (filters) => {
  const params = {};

  Object.entries(filters).forEach(
    ([key, value]) => {
      if (
        value !== "" &&
        value !== null &&
        value !== undefined
      ) {
        params[key] = value;
      }
    }
  );

  return params;
};

const prepareExportRows = (records) =>
  records.map((log) => [
    log.id ?? "",
    log.user_id ?? "",
    log.full_name || "Unknown / System",
    log.role_at_time || "Not recorded",
    log.action || "",
    log.table_name || "",
    log.record_id ?? "",
    getStatus(log),
    formatExportDate(log.created_at),
  ]);

const validRecordId = (id) =>
  /^[1-9]\d*$/.test(String(id));

// ==========================================
// MAIN AUDIT LOGS COMPONENT
// ==========================================

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);

  const [summary, setSummary] = useState({});

  const [filterOptions, setFilterOptions] =
    useState({
      ...EMPTY_FILTER_OPTIONS,
    });

  const [filters, setFilters] = useState({
    ...INITIAL_FILTERS,
  });

  const [appliedFilters, setAppliedFilters] =
    useState({
      ...INITIAL_FILTERS,
    });

  const [page, setPage] = useState(1);

  const [limit, setLimit] = useState(20);

  const [pagination, setPagination] =
    useState({
      ...EMPTY_PAGINATION,
    });

  const [loading, setLoading] =
    useState(true);

  const [metadataLoading, setMetadataLoading] =
    useState(true);

  const [recordsReady, setRecordsReady] =
    useState(false);

  const [error, setError] = useState("");

  const [metadataError, setMetadataError] =
    useState("");

  const [detailError, setDetailError] =
    useState("");

  const [selectedLog, setSelectedLog] =
    useState(null);

  const [detailLoading, setDetailLoading] =
    useState(false);

  const [showDetails, setShowDetails] =
    useState(false);

  // ==========================================
  // CSV EXPORT STATES
  // ==========================================

  const [exporting, setExporting] =
    useState(false);

  const [exportScope, setExportScope] =
    useState("");

  const [exportProgress, setExportProgress] =
    useState(0);

  const [exportError, setExportError] =
    useState("");

  const [exportSuccess, setExportSuccess] =
    useState("");

  const [refreshKey, setRefreshKey] =
    useState(0);

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);

  const exportLock = useRef(false);

  const exportController = useRef(null);

  const detailController = useRef(null);

  const logsController = useRef(null);

  const metadataController = useRef(null);

  const logsLoadingRef = useRef(true);

  const metadataLoadingRef = useRef(true);

  // ==========================================
  // ADMINISTRATOR ACCESS CONTROL
  // ==========================================

  const currentUser = getStoredUser();

  const canAccessAuditLogs =
    currentUser?.role === "admin";

  // ==========================================
  // CLEAR AUDIT DETAILS
  // ==========================================

  const clearAuditDetails = useCallback(() => {
    detailController.current?.abort();

    detailController.current = null;

    setShowDetails(false);
    setSelectedLog(null);
    setDetailError("");
    setDetailLoading(false);
  }, []);

  // ==========================================
  // CLEAR DISPLAYED AUDIT DATA
  // ==========================================

  const clearAuditData = useCallback(() => {
    setLogs([]);
    setSummary({});

    setFilterOptions({
      ...EMPTY_FILTER_OPTIONS,
    });

    setPagination({
      ...EMPTY_PAGINATION,
    });

    setRecordsReady(false);

    clearAuditDetails();
  }, [clearAuditDetails]);

  // ==========================================
  // CANCEL REQUESTS ON UNMOUNT
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      exportController.current?.abort();

      detailController.current?.abort();

      logsController.current?.abort();

      metadataController.current?.abort();

      exportController.current = null;

      detailController.current = null;

      logsController.current = null;

      metadataController.current = null;

      exportLock.current = false;
    };
  }, []);

  // ==========================================
  // RETRIEVE STATISTICS AND FILTERS
  // ==========================================

  const fetchMetadata = useCallback(
    async (controller) => {
      if (
        !mountedRef.current ||
        !canAccessAuditLogs
      ) {
        return;
      }

      const signal = controller.signal;

      const requestToken = getAuthToken();

      metadataLoadingRef.current = true;

      setMetadataLoading(true);

      setMetadataError("");

      setSummary({});

      setFilterOptions({
        ...EMPTY_FILTER_OPTIONS,
      });

      try {
        const [
          summaryResponse,
          filtersResponse,
        ] = await Promise.all([
          apiClient.get("/audit-logs/summary", {
            signal,
          }),

          apiClient.get("/audit-logs/filters", {
            signal,
          }),
        ]);

        if (
          !mountedRef.current ||
          signal.aborted ||
          metadataController.current !==
            controller ||
          getAuthToken() !== requestToken
        ) {
          return;
        }

        const nextSummary =
          summaryResponse.data.summary;

        const nextFilters =
          filtersResponse.data.filters;

        if (
          !nextSummary ||
          typeof nextSummary !== "object" ||
          Array.isArray(nextSummary)
        ) {
          throw new Error(
            "Invalid audit summary response."
          );
        }

        if (
          !nextFilters ||
          !Array.isArray(nextFilters.actions) ||
          !Array.isArray(nextFilters.tables) ||
          !Array.isArray(nextFilters.users)
        ) {
          throw new Error(
            "Invalid audit filter response."
          );
        }

        setSummary(nextSummary);

        setFilterOptions(nextFilters);
      } catch (err) {
        if (
          !mountedRef.current ||
          isCancelled(err, signal) ||
          metadataController.current !==
            controller ||
          getAuthToken() !== requestToken
        ) {
          return;
        }

        setSummary({});

        setFilterOptions({
          ...EMPTY_FILTER_OPTIONS,
        });

        clearAuditDetails();

        if (err.response?.status === 403) {
          logsController.current?.abort();

          clearAuditData();

          setError("Audit log access denied.");
        }

        setMetadataError(
          getApiErrorMessage(
            err,
            "Unable to load audit statistics and filters."
          )
        );

        // Cancel the remaining metadata request
        // if one of the parallel requests fails.

        controller.abort();
      } finally {
        if (
          mountedRef.current &&
          metadataController.current ===
            controller
        ) {
          metadataLoadingRef.current = false;

          setMetadataLoading(false);

          metadataController.current = null;
        }
      }
    },
    [
      canAccessAuditLogs,
      clearAuditDetails,
      clearAuditData,
    ]
  );

  // ==========================================
  // RETRIEVE PAGINATED AUDIT LOGS
  // ==========================================

  const fetchLogs = useCallback(
    async (controller) => {
      if (
        !mountedRef.current ||
        !canAccessAuditLogs
      ) {
        return;
      }

      const signal = controller.signal;

      const requestToken = getAuthToken();

      logsLoadingRef.current = true;

      setLoading(true);

      setRecordsReady(false);

      setError("");

      setLogs([]);

      setPagination({
        ...EMPTY_PAGINATION,
      });

      clearAuditDetails();

      try {
        const params = {
          page,
          limit,
          ...buildFilterParams(appliedFilters),
        };

        const response = await apiClient.get(
          "/audit-logs",
          {
            params,
            signal,
          }
        );

        if (
          !mountedRef.current ||
          signal.aborted ||
          logsController.current !== controller ||
          getAuthToken() !== requestToken
        ) {
          return;
        }

        const nextLogs = response.data.logs;

        const nextPagination =
          response.data.pagination;

        if (!Array.isArray(nextLogs)) {
          throw new Error(
            "Invalid audit records response."
          );
        }

        if (
          nextLogs.some(
            (log) =>
              !log ||
              !validRecordId(log.id)
          )
        ) {
          throw new Error(
            "Invalid audit record IDs received."
          );
        }

        if (
          !nextPagination ||
          nextPagination.total == null ||
          nextPagination.total_pages == null ||
          !Number.isSafeInteger(
            Number(nextPagination.total)
          ) ||
          !Number.isSafeInteger(
            Number(nextPagination.total_pages)
          ) ||
          Number(nextPagination.total) < 0 ||
          Number(nextPagination.total_pages) < 0
        ) {
          throw new Error(
            "Invalid audit pagination response."
          );
        }

        const totalPages = Number(
          nextPagination.total_pages
        );

        // Return to a valid page if the
        // available page count has changed.

        if (
          page > Math.max(totalPages, 1)
        ) {
          setPage(Math.max(totalPages, 1));

          return;
        }

        setLogs(nextLogs);

        setPagination({
          ...nextPagination,

          total: Number(
            nextPagination.total
          ),

          total_pages: totalPages,
        });

        setRecordsReady(true);
      } catch (err) {
        if (
          !mountedRef.current ||
          isCancelled(err, signal) ||
          logsController.current !== controller ||
          getAuthToken() !== requestToken
        ) {
          return;
        }

        setLogs([]);

        setPagination({
          ...EMPTY_PAGINATION,
        });

        setRecordsReady(false);

        clearAuditDetails();

        if (err.response?.status === 403) {
          metadataController.current?.abort();

          clearAuditData();
        }

        setError(
          getApiErrorMessage(
            err,
            "Unable to retrieve audit logs."
          )
        );
      } finally {
        if (
          mountedRef.current &&
          logsController.current === controller
        ) {
          logsLoadingRef.current = false;

          setLoading(false);

          logsController.current = null;
        }
      }
    },
    [
      page,
      limit,
      appliedFilters,
      canAccessAuditLogs,
      clearAuditDetails,
      clearAuditData,
    ]
  );

  // ==========================================
  // LOAD AUDIT METADATA
  // ==========================================

  useEffect(() => {
    if (!canAccessAuditLogs) {
      metadataLoadingRef.current = false;

      setMetadataLoading(false);

      return;
    }

    metadataController.current?.abort();

    const controller = new AbortController();

    metadataController.current = controller;

    fetchMetadata(controller);

    return () => {
      controller.abort();

      if (
        metadataController.current === controller
      ) {
        metadataController.current = null;
      }
    };
  }, [
    fetchMetadata,
    refreshKey,
    canAccessAuditLogs,
  ]);

  // ==========================================
  // LOAD AUDIT RECORDS
  // ==========================================

  useEffect(() => {
    if (!canAccessAuditLogs) {
      logsLoadingRef.current = false;

      setLoading(false);

      clearAuditData();

      return;
    }

    logsController.current?.abort();

    const controller = new AbortController();

    logsController.current = controller;

    fetchLogs(controller);

    return () => {
      controller.abort();

      if (
        logsController.current === controller
      ) {
        logsController.current = null;
      }
    };
  }, [
    fetchLogs,
    refreshKey,
    canAccessAuditLogs,
    clearAuditData,
  ]);

  // ==========================================
  // PREPARE NEW RECORD REQUEST
  // ==========================================

  const prepareRecordRequest = () => {
    logsController.current?.abort();

    logsLoadingRef.current = true;

    setLoading(true);

    setRecordsReady(false);

    setLogs([]);

    setPagination({
      ...EMPTY_PAGINATION,
    });

    clearAuditDetails();
  };

  // ==========================================
  // FILTER HANDLERS
  // ==========================================

  const handleFilterChange = (event) => {
    if (exportLock.current) return;

    const { name, value } = event.target;

    setFilters((previous) => ({
      ...previous,

      [name]: value,
    }));
  };

  const handleApplyFilters = (event) => {
    event.preventDefault();

    if (
      exportLock.current ||
      !canAccessAuditLogs
    ) {
      return;
    }

    if (
      filters.start_date &&
      filters.end_date &&
      filters.start_date > filters.end_date
    ) {
      setError(
        "Start date cannot be after end date."
      );

      return;
    }

    setError("");
    setExportError("");
    setExportSuccess("");

    prepareRecordRequest();

    setPage(1);

    setAppliedFilters({
      ...filters,
      search: filters.search.trim(),
    });
  };

  const handleResetFilters = () => {
    if (
      exportLock.current ||
      !canAccessAuditLogs
    ) {
      return;
    }

    prepareRecordRequest();

    setFilters({
      ...INITIAL_FILTERS,
    });

    setAppliedFilters({
      ...INITIAL_FILTERS,
    });

    setPage(1);

    setError("");
    setExportError("");
    setExportSuccess("");
  };

  // ==========================================
  // REFRESH AUDIT LOGS
  // ==========================================

  const handleRefresh = () => {
    if (
      exportLock.current ||
      logsLoadingRef.current ||
      metadataLoadingRef.current ||
      !canAccessAuditLogs
    ) {
      return;
    }

    setExportError("");
    setExportSuccess("");
    setError("");
    setMetadataError("");

    prepareRecordRequest();

    setSummary({});

    setRefreshKey(
      (previous) => previous + 1
    );
  };

  // ==========================================
  // PAGINATION HANDLERS
  // ==========================================

  const handlePageChange = (nextPage) => {
    if (
      exportLock.current ||
      logsLoadingRef.current ||
      !recordsReady ||
      !canAccessAuditLogs
    ) {
      return;
    }

    if (
      !Number.isSafeInteger(nextPage) ||
      nextPage < 1 ||
      nextPage > pagination.total_pages ||
      nextPage === page
    ) {
      return;
    }

    prepareRecordRequest();

    setPage(nextPage);
  };

  const handleLimitChange = (event) => {
    if (
      exportLock.current ||
      !canAccessAuditLogs
    ) {
      return;
    }

    const nextLimit = Number(
      event.target.value
    );

    if (
      ![10, 20, 50, 100].includes(nextLimit) ||
      nextLimit === limit
    ) {
      return;
    }

    prepareRecordRequest();

    setLimit(nextLimit);

    setPage(1);
  };

  // ==========================================
  // SECURE BACKEND CSV EXPORT
  // ==========================================

  const handleSecureExport = async (scope) => {
    if (
      !mountedRef.current ||
      !canAccessAuditLogs ||
      exportLock.current ||
      logsLoadingRef.current ||
      loading ||
      !recordsReady ||
      error
    ) {
      return;
    }

    setExportError("");
    setExportSuccess("");

    if (
      scope !== "current_page" &&
      scope !== "all_filtered"
    ) {
      setExportError("Invalid export scope.");

      return;
    }

    if (
      scope === "current_page" &&
      logs.length === 0
    ) {
      setExportError(
        "No records available on this page."
      );

      return;
    }

    if (
      scope === "all_filtered" &&
      Number(pagination.total) === 0
    ) {
      setExportError(
        "No matching audit records to export."
      );

      return;
    }

    if (
      scope === "all_filtered" &&
      Number(pagination.total) >
        MAX_EXPORT_RECORDS
    ) {
      setExportError(
        `Export is limited to ${MAX_EXPORT_RECORDS.toLocaleString()} records. Apply additional filters.`
      );

      return;
    }

    const requestToken = getAuthToken();

    if (!requestToken) {
      setExportError(
        "Your session is unavailable. Please log in again."
      );

      return;
    }

    exportLock.current = true;

    clearAuditDetails();

    const controller = new AbortController();

    exportController.current = controller;

    let exportPrepared = false;

    try {
      setExporting(true);

      setExportScope(scope);

      setExportProgress(0);

      const payload = {
        scope,

        filters: buildFilterParams(
          appliedFilters
        ),
      };

      // Include the exact displayed record IDs
      // when exporting the current page.

      if (scope === "current_page") {
        payload.page = page;

        payload.limit = limit;

        payload.expected_ids = logs.map(
          (log) => String(log.id)
        );
      }

      const response = await apiClient.post(
        "/audit-logs/export",
        payload,
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        exportController.current !== controller ||
        getAuthToken() !== requestToken
      ) {
        return;
      }

      const data = response.data;

      exportPrepared =
        data?.success === true;

      // ======================================
      // VALIDATE EXPORT RESPONSE
      // ======================================

      if (
        !data?.success ||
        !data.export ||
        !Array.isArray(data.logs)
      ) {
        throw new Error(
          "Invalid export response received."
        );
      }

      const records = data.logs;

      const recordCount = Number(
        data.export.record_count
      );

      if (
        !Number.isSafeInteger(recordCount) ||
        recordCount < 1 ||
        recordCount > MAX_EXPORT_RECORDS ||
        recordCount !== records.length
      ) {
        throw new Error(
          "Export record count verification failed."
        );
      }

      if (
        data.export.scope !== scope ||
        data.export.format !== "csv" ||
        !validRecordId(
          data.export.audit_log_id
        )
      ) {
        throw new Error(
          "Export audit verification failed."
        );
      }

      if (
        records.some(
          (record) =>
            !record ||
            !validRecordId(record.id)
        )
      ) {
        throw new Error(
          "Invalid audit record IDs detected."
        );
      }

      const recordIds = records.map(
        (record) => String(record.id)
      );

      if (
        new Set(recordIds).size !==
        records.length
      ) {
        throw new Error(
          "Duplicate audit records detected."
        );
      }

      // ======================================
      // VERIFY CURRENT PAGE EXPORT
      // ======================================

      if (scope === "current_page") {
        const expectedIds =
          payload.expected_ids;

        if (
          expectedIds.length !==
            recordIds.length ||
          expectedIds.some(
            (id, index) =>
              id !== recordIds[index]
          )
        ) {
          throw new Error(
            "Export records do not match the displayed page."
          );
        }
      }

      setExportProgress(75);

      const filenamePrefix =
        scope === "current_page"
          ? "domeabra_audit_current_page"
          : "domeabra_audit_all_filtered";

      // Ensure that the session has not
      // changed before initiating download.

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        exportController.current !== controller ||
        getAuthToken() !== requestToken
      ) {
        return;
      }

      // ======================================
      // GENERATE SECURE CSV
      // ======================================

      downloadCSV({
        headers: CSV_HEADERS,

        rows: prepareExportRows(records),

        filename: generateExportFilename(
          filenamePrefix
        ),
      });

      setExportProgress(100);

      setExportSuccess(
        `CSV download initiated for ${recordCount.toLocaleString()} audit records. Export activity recorded as Audit #${data.export.audit_log_id}.`
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(
          err,
          controller.signal
        ) ||
        exportController.current !== controller ||
        getAuthToken() !== requestToken
      ) {
        return;
      }

      const status = err.response?.status;

      if (status === 401) {
        setExportError(
          "Your session is invalid or has expired. Please log in again."
        );
      } else if (status === 403) {
        logsController.current?.abort();

        metadataController.current?.abort();

        clearAuditData();

        setExportError(
          "You do not have permission to export audit logs."
        );
      } else if (status === 409) {
        setExportError(
          "Audit records have changed. Refresh the page and try again."
        );
      } else if (status === 422) {
        setExportError(
          getApiErrorMessage(
            err,
            "The maximum export limit was exceeded."
          )
        );
      } else {
        const message = getApiErrorMessage(
          err,
          err.message ||
            "Unable to export audit records."
        );

        if (exportPrepared) {
          setExportError(
            `The server prepared and audited the export, but the CSV could not be generated. ${message}`
          );
        } else if (
          !err.response ||
          status >= 500
        ) {
          setExportError(
            "Unable to confirm export preparation. Check the audit history before attempting another export."
          );
        } else {
          setExportError(message);
        }
      }
    } finally {
      if (
        exportController.current === controller
      ) {
        exportController.current = null;

        exportLock.current = false;

        if (
          mountedRef.current &&
          !controller.signal.aborted
        ) {
          setExporting(false);

          setExportScope("");

          prepareRecordRequest();

          // Refresh audit records and statistics
          // while preserving export notifications.

          setRefreshKey(
            (previous) => previous + 1
          );
        }
      }
    }
  };

  const handleExportCurrentPage = () => {
    return handleSecureExport("current_page");
  };

  const handleExportAllFiltered = () => {
    return handleSecureExport("all_filtered");
  };

  // ==========================================
  // VIEW INDIVIDUAL AUDIT RECORD
  // ==========================================

  const handleViewDetails = async (id) => {
    if (
      !mountedRef.current ||
      !canAccessAuditLogs ||
      exportLock.current ||
      logsLoadingRef.current ||
      loading ||
      !recordsReady
    ) {
      return;
    }

    const recordId = String(id);

    if (!validRecordId(recordId)) {
      return;
    }

    detailController.current?.abort();

    const controller = new AbortController();

    detailController.current = controller;

    const requestToken = getAuthToken();

    try {
      setShowDetails(true);

      setDetailLoading(true);

      setDetailError("");

      setSelectedLog(null);

      const response = await apiClient.get(
        `/audit-logs/${recordId}`,
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        detailController.current !== controller ||
        getAuthToken() !== requestToken
      ) {
        return;
      }

      const log = response.data.log;

      if (
        !log ||
        typeof log !== "object" ||
        Array.isArray(log) ||
        String(log.id) !== recordId
      ) {
        throw new Error(
          "Invalid audit record response."
        );
      }

      setSelectedLog(log);
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(
          err,
          controller.signal
        ) ||
        detailController.current !== controller ||
        getAuthToken() !== requestToken
      ) {
        return;
      }

      setSelectedLog(null);

      if (err.response?.status === 403) {
        logsController.current?.abort();

        metadataController.current?.abort();

        clearAuditData();

        setError(
          "Audit log access denied."
        );

        return;
      }

      setDetailError(
        getApiErrorMessage(
          err,
          "Unable to retrieve audit record."
        )
      );
    } finally {
      if (
        detailController.current === controller
      ) {
        detailController.current = null;

        if (
          mountedRef.current &&
          !controller.signal.aborted
        ) {
          setDetailLoading(false);
        }
      }
    }
  };

  const handleCloseDetails = () => {
    clearAuditDetails();
  };

  // ==========================================
  // STATISTICS CARDS
  // ==========================================

  const statistics = [
    {
      title: "Total Audit Logs",
      value: summary.total_logs,
      icon: "📋",
      color: "blue",
    },
    {
      title: "Today's Activity",
      value: summary.today_logs,
      icon: "📅",
      color: "purple",
    },
    {
      title: "Successful Logins",
      value: summary.successful_logins,
      icon: "✓",
      color: "green",
    },
    {
      title: "Failed Logins",
      value: summary.failed_logins,
      icon: "!",
      color: "orange",
    },
    {
      title: "Blocked Logins",
      value: summary.blocked_logins,
      icon: "🔒",
      color: "red",
    },
    {
      title: "Access Denied",
      value: summary.access_denied,
      icon: "🛡",
      color: "red",
    },
    {
      title: "Pastoral Care Activity",
      value: summary.pastoral_care_activity,
      icon: "♥",
      color: "purple",
    },
    {
      title: "Tracked Users",
      value: summary.tracked_users,
      icon: "👥",
      color: "blue",
    },
    {
      title: "Successful Exports",
      value: summary.successful_exports,
      icon: "↓",
      color: "green",
    },
    {
      title: "Failed Exports",
      value: summary.failed_exports,
      icon: "!",
      color: "orange",
    },
    {
      title: "Denied Exports",
      value: summary.denied_exports,
      icon: "🔒",
      color: "red",
    },
  ];

  // ==========================================
  // UNAUTHORIZED ACCESS
  // ==========================================

  if (!canAccessAuditLogs) {
    return (
      <div className="audit-page">
        <div className="audit-header">
          <div>
            <h1>Audit Logs</h1>

            <p>
              Restricted system activity records.
            </p>
          </div>
        </div>

        <div
          className="audit-error"
          role="alert"
        >
          Access denied. Only administrators
          can access audit logs.
        </div>
      </div>
    );
  }

  // ==========================================
  // PAGE INTERFACE
  // ==========================================

  return (
    <div className="audit-page">

      {/* PAGE HEADER */}

      <div className="audit-header">
        <div>
          <h1>Audit Logs</h1>

          <p>
            Monitor system activity, user actions
            and security events.
          </p>
        </div>

        <div className="audit-header-actions">

          <span className="audit-admin-label">
            Administrator Only
          </span>

          <button
            type="button"
            className="audit-refresh-btn"
            onClick={handleRefresh}
            disabled={
              loading ||
              metadataLoading ||
              exporting
            }
          >
            Refresh
          </button>

          <button
            type="button"
            className="audit-export-btn"
            onClick={handleExportCurrentPage}
            disabled={
              loading ||
              exporting ||
              !recordsReady ||
              Boolean(error) ||
              logs.length === 0
            }
          >
            {exporting &&
            exportScope === "current_page"
              ? "Preparing Export..."
              : "Export Current Page"}
          </button>

          <button
            type="button"
            className="audit-export-btn"
            onClick={handleExportAllFiltered}
            disabled={
              loading ||
              exporting ||
              !recordsReady ||
              Boolean(error) ||
              Number(pagination.total) === 0 ||
              Number(pagination.total) >
                MAX_EXPORT_RECORDS
            }
            title={
              Number(pagination.total) >
              MAX_EXPORT_RECORDS
                ? "Apply filters to reduce the export to 5,000 records or fewer."
                : "Export all matching audit records"
            }
          >
            {exporting &&
            exportScope === "all_filtered"
              ? "Preparing Export..."
              : "Export All Filtered"}
          </button>

        </div>
      </div>

      {/* EXPORT LIMIT NOTICE */}

      {recordsReady &&
        Number(pagination.total) >
          MAX_EXPORT_RECORDS && (
          <div className="audit-error">
            Export All Filtered is limited to{" "}
            {MAX_EXPORT_RECORDS.toLocaleString()}{" "}
            records. Apply additional filters
            before exporting.
          </div>
        )}

      {/* EXPORT PROGRESS */}

      {exporting && (
        <div
          className="audit-export-progress"
          role="status"
          aria-live="polite"
        >
          <p>
            {exportProgress === 0
              ? "Authorizing and preparing export..."
              : "Generating CSV file..."}
          </p>

          <div className="audit-progress-track">
            <div
              className="audit-progress-fill"
              style={{
                width:
                  exportProgress === 0
                    ? "15%"
                    : `${exportProgress}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* EXPORT SUCCESS */}

      {exportSuccess && (
        <div
          className="audit-success"
          role="status"
        >
          {exportSuccess}
        </div>
      )}

      {/* EXPORT ERROR */}

      {exportError && (
        <div
          className="audit-error"
          role="alert"
        >
          {exportError}
        </div>
      )}

      {/* METADATA ERROR */}

      {metadataError && (
        <div
          className="audit-error"
          role="alert"
        >
          {metadataError}
        </div>
      )}

      {/* STATISTICS CARDS */}

      <div className="audit-statistics">
        {statistics.map((stat) => (
          <div
            key={stat.title}
            className={`audit-stat-card ${stat.color}`}
          >
            <div className="audit-stat-info">
              <p>{stat.title}</p>

              <h2>
                {metadataLoading
                  ? "..."
                  : stat.value == null
                  ? "—"
                  : Number(
                      stat.value
                    ).toLocaleString()}
              </h2>
            </div>

            <div
              className="audit-stat-icon"
              aria-hidden="true"
            >
              {stat.icon}
            </div>
          </div>
        ))}
      </div>

      {/* SEARCH AND FILTERS */}

      <div className="audit-filter-panel">

        <h3>Search and Filter</h3>

        <form onSubmit={handleApplyFilters}>

          <div className="audit-filter-grid">

            {/* SEARCH */}

            <div className="audit-form-group">
              <label htmlFor="audit-search">
                Search
              </label>

              <input
                id="audit-search"
                type="text"
                name="search"
                placeholder="Search user, action or module..."
                value={filters.search}
                onChange={handleFilterChange}
                maxLength={150}
                disabled={exporting}
                autoComplete="off"
              />
            </div>

            {/* ACTION FILTER */}

            <div className="audit-form-group">
              <label htmlFor="audit-action">
                Action
              </label>

              <select
                id="audit-action"
                name="action"
                value={filters.action}
                onChange={handleFilterChange}
                disabled={
                  exporting ||
                  metadataLoading
                }
              >
                <option value="">
                  All Actions
                </option>

                {filterOptions.actions.map(
                  (action) => (
                    <option
                      key={action}
                      value={action}
                    >
                      {formatAction(action)}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* MODULE FILTER */}

            <div className="audit-form-group">
              <label htmlFor="audit-module">
                Module
              </label>

              <select
                id="audit-module"
                name="table_name"
                value={filters.table_name}
                onChange={handleFilterChange}
                disabled={
                  exporting ||
                  metadataLoading
                }
              >
                <option value="">
                  All Modules
                </option>

                {filterOptions.tables.map(
                  (table) => (
                    <option
                      key={table}
                      value={table}
                    >
                      {formatAction(table)}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* USER FILTER */}

            <div className="audit-form-group">
              <label htmlFor="audit-user">
                User
              </label>

              <select
                id="audit-user"
                name="user_id"
                value={filters.user_id}
                onChange={handleFilterChange}
                disabled={
                  exporting ||
                  metadataLoading
                }
              >
                <option value="">
                  All Users
                </option>

                {filterOptions.users.map(
                  (user) => (
                    <option
                      key={user.id}
                      value={String(user.id)}
                    >
                      {user.full_name} ({user.role})
                    </option>
                  )
                )}
              </select>
            </div>

            {/* START DATE */}

            <div className="audit-form-group">
              <label htmlFor="audit-start-date">
                Start Date
              </label>

              <input
                id="audit-start-date"
                type="date"
                name="start_date"
                value={filters.start_date}
                onChange={handleFilterChange}
                disabled={exporting}
              />
            </div>

            {/* END DATE */}

            <div className="audit-form-group">
              <label htmlFor="audit-end-date">
                End Date
              </label>

              <input
                id="audit-end-date"
                type="date"
                name="end_date"
                value={filters.end_date}
                onChange={handleFilterChange}
                disabled={exporting}
              />
            </div>

          </div>

          {/* FILTER ACTIONS */}

          <div className="audit-filter-actions">

            <button
              type="submit"
              className="audit-primary-btn"
              disabled={exporting}
            >
              Apply Filters
            </button>

            <button
              type="button"
              className="audit-secondary-btn"
              onClick={handleResetFilters}
              disabled={exporting}
            >
              Reset Filters
            </button>

          </div>

        </form>

      </div>

      {/* ERROR MESSAGE */}

      {error && (
        <div
          className="audit-error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* AUDIT RECORDS TABLE */}

      <div className="audit-table-panel">

        <div className="audit-table-header">

          <div>
            <h3>System Activity History</h3>

            <p>
              {loading
                ? "Loading audit records..."
                : !recordsReady
                ? "Audit records unavailable"
                : `${Number(
                    pagination.total
                  ).toLocaleString()} matching records`}
            </p>
          </div>

          {/* ROWS PER PAGE */}

          <div className="audit-page-size">

            <label htmlFor="audit-limit">
              Rows per page:
            </label>

            <select
              id="audit-limit"
              value={limit}
              disabled={exporting}
              onChange={handleLimitChange}
            >
              <option value={10}>10</option>

              <option value={20}>20</option>

              <option value={50}>50</option>

              <option value={100}>100</option>
            </select>

          </div>

        </div>

        {/* TABLE */}

        <div className="audit-table-wrapper">

          <table className="audit-table">

            <thead>
              <tr>
                <th>ID</th>
                <th>User</th>
                <th>Action</th>
                <th>Module</th>
                <th>Status</th>
                <th>Date and Time</th>
                <th>Details</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td
                    colSpan="7"
                    className="audit-empty"
                  >
                    Loading audit records...
                  </td>
                </tr>

              ) : !recordsReady || error ? (

                <tr>
                  <td
                    colSpan="7"
                    className="audit-empty"
                  >
                    Unable to display records.
                    Please refresh and try again.
                  </td>
                </tr>

              ) : logs.length === 0 ? (

                <tr>
                  <td
                    colSpan="7"
                    className="audit-empty"
                  >
                    No audit records found.
                  </td>
                </tr>

              ) : (

                logs.map((log) => (

                  <tr key={log.id}>

                    <td>#{log.id}</td>

                    {/* USER */}

                    <td>
                      <div className="audit-user-info">

                        <strong>
                          {log.full_name ||
                            "Unknown / System"}
                        </strong>

                        <small>
                          {log.details?.role ||
                            "Role not recorded"}
                        </small>

                      </div>
                    </td>

                    {/* ACTION */}

                    <td>
                      {formatAction(log.action)}
                    </td>

                    {/* MODULE */}

                    <td>
                      {log.table_name
                        ? formatAction(
                            log.table_name
                          )
                        : "—"}
                    </td>

                    {/* STATUS */}

                    <td>
                      <span
                        className={`audit-status ${getStatus(log)}`}
                      >
                        {formatAction(
                          getStatus(log)
                        )}
                      </span>
                    </td>

                    {/* DATE AND TIME */}

                    <td>
                      {formatDate(log.created_at)}
                    </td>

                    {/* VIEW DETAILS */}

                    <td>
                      <button
                        type="button"
                        className="audit-view-btn"
                        disabled={
                          exporting ||
                          loading ||
                          !recordsReady
                        }
                        onClick={() =>
                          handleViewDetails(log.id)
                        }
                      >
                        View
                      </button>
                    </td>

                  </tr>

                ))

              )}

            </tbody>

          </table>

        </div>

        {/* PAGINATION */}

        <div className="audit-pagination">

          <p>
            {recordsReady
              ? `Page ${page} of ${Math.max(
                  pagination.total_pages,
                  1
                )}`
              : "Page —"}
          </p>

          <div className="audit-pagination-buttons">

            {/* FIRST PAGE */}

            <button
              type="button"
              disabled={
                page <= 1 ||
                loading ||
                exporting ||
                !recordsReady
              }
              onClick={() =>
                handlePageChange(1)
              }
            >
              First
            </button>

            {/* PREVIOUS PAGE */}

            <button
              type="button"
              disabled={
                page <= 1 ||
                loading ||
                exporting ||
                !recordsReady
              }
              onClick={() =>
                handlePageChange(page - 1)
              }
            >
              Previous
            </button>

            {/* NEXT PAGE */}

            <button
              type="button"
              disabled={
                loading ||
                exporting ||
                !recordsReady ||
                page >= pagination.total_pages
              }
              onClick={() =>
                handlePageChange(page + 1)
              }
            >
              Next
            </button>

            {/* LAST PAGE */}

            <button
              type="button"
              disabled={
                loading ||
                exporting ||
                !recordsReady ||
                page >= pagination.total_pages
              }
              onClick={() =>
                handlePageChange(
                  pagination.total_pages
                )
              }
            >
              Last
            </button>

          </div>

        </div>

      </div>

      {/* AUDIT DETAILS MODAL */}

      {showDetails && (

        <div
          className="audit-modal-overlay"
          onClick={handleCloseDetails}
        >

          <div
            className="audit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-modal-title"
            onClick={(event) =>
              event.stopPropagation()
            }
          >

            <div className="audit-modal-header">

              <h2 id="audit-modal-title">
                Audit Record Details
              </h2>

              <button
                type="button"
                className="audit-close-btn"
                aria-label="Close audit details"
                onClick={handleCloseDetails}
              >
                ×
              </button>

            </div>

            {/* DETAIL LOADING */}

            {detailLoading ? (

              <p>Loading audit record...</p>

            ) : detailError ? (

              <p
                className="audit-error"
                role="alert"
              >
                {detailError}
              </p>

            ) : selectedLog ? (

              <>

                <div className="audit-detail-grid">

                  {/* AUDIT ID */}

                  <div>
                    <label>Audit ID</label>

                    <p>#{selectedLog.id}</p>
                  </div>

                  {/* USER */}

                  <div>
                    <label>User</label>

                    <p>
                      {selectedLog.full_name ||
                        "Unknown / System"}
                    </p>
                  </div>

                  {/* ACTION */}

                  <div>
                    <label>Action</label>

                    <p>
                      {formatAction(
                        selectedLog.action
                      )}
                    </p>
                  </div>

                  {/* HISTORICAL ROLE */}

                  <div>
                    <label>
                      Role at Time of Action
                    </label>

                    <p>
                      {selectedLog.details?.role ||
                        "Not recorded"}
                    </p>
                  </div>

                  {/* MODULE */}

                  <div>
                    <label>Module</label>

                    <p>
                      {selectedLog.table_name ||
                        "—"}
                    </p>
                  </div>

                  {/* RECORD ID */}

                  <div>
                    <label>Record ID</label>

                    <p>
                      {selectedLog.record_id ??
                        "—"}
                    </p>
                  </div>

                  {/* STATUS */}

                  <div>
                    <label>Status</label>

                    <p>
                      {formatAction(
                        getStatus(selectedLog)
                      )}
                    </p>
                  </div>

                  {/* DATE AND TIME */}

                  <div>
                    <label>Date and Time</label>

                    <p>
                      {formatDate(
                        selectedLog.created_at
                      )}
                    </p>
                  </div>

                </div>

                {/* ACTIVITY METADATA */}

                <div className="audit-json-details">

                  <h3>Activity Metadata</h3>

                  <pre>
                    {JSON.stringify(
                      selectedLog.details || {},
                      null,
                      2
                    )}
                  </pre>

                </div>

              </>

            ) : (

              <p>No audit record available.</p>

            )}

            {/* MODAL FOOTER */}

            <div className="audit-modal-footer">

              <button
                type="button"
                className="audit-secondary-btn"
                onClick={handleCloseDetails}
              >
                Close
              </button>

            </div>

          </div>

        </div>

      )}

    </div>
  );
}