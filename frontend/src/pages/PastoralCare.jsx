import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  HeartHandshake,
  Plus,
  Search,
  RefreshCw,
  CalendarDays,
  ClipboardList,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  X,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
} from "../api/apiClient";

import "./PastoralCare.css";

// ==========================================
// CONSTANTS AND HELPERS
// ==========================================

const ALLOWED_ROLES = [
  "admin",
  "pastor",
];

const CARE_TYPES = [
  { value: "pastoral_visit", label: "Pastoral Visit" },
  { value: "prayer_request", label: "Prayer Request" },
  { value: "counselling", label: "Counseling" },
  { value: "follow_up", label: "Follow-up" },
  { value: "other", label: "Other" },
];

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

const emptyForm = {
  member_id: "",
  care_type: "pastoral_visit",
  description: "",
  follow_up_date: "",
};

const emptySummary = {
  total_records: 0,
  open: 0,
  in_progress: 0,
  completed: 0,
  overdue_follow_ups: 0,
};

const isCancelled = (error, controller) =>
  controller.signal.aborted ||
  error?.code === "ERR_CANCELED";

const formatDate = (value) => {
  if (!value) return "Not scheduled";

  return String(value).slice(0, 10);
};

const formatCareType = (value) =>
  CARE_TYPES.find(
    (type) => type.value === value
  )?.label || value;

// ==========================================
// MAIN PASTORAL CARE COMPONENT
// ==========================================

function PastoralCare() {
  const [records, setRecords] = useState([]);

  const [members, setMembers] = useState([]);

  const [summary, setSummary] = useState({
    ...emptySummary,
  });

  const [loading, setLoading] = useState(true);

  const [membersLoading, setMembersLoading] =
    useState(true);

  const [recordsReady, setRecordsReady] =
    useState(false);

  const [membersReady, setMembersReady] =
    useState(false);

  const [saving, setSaving] = useState(false);

  const [updatingId, setUpdatingId] =
    useState(null);

  const [showForm, setShowForm] =
    useState(false);

  const [search, setSearch] = useState("");

  const [filterType, setFilterType] =
    useState("all");

  const [filterStatus, setFilterStatus] =
    useState("all");

  const [form, setForm] = useState({
    ...emptyForm,
  });

  const [error, setError] = useState("");

  const [membersError, setMembersError] =
    useState("");

  const [message, setMessage] = useState("");

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);

  const recordsControllerRef = useRef(null);

  const membersControllerRef = useRef(null);

  const mutationControllerRef = useRef(null);

  const mutationLockRef = useRef(false);

  const recordsLoadingRef = useRef(true);

  const membersLoadingRef = useRef(true);

  // ==========================================
  // ROLE-BASED ACCESS CONTROL
  // ==========================================

  const currentUser = getStoredUser();

  const canAccessPastoralCare =
    ALLOWED_ROLES.includes(currentUser?.role);

  const busy =
    saving || updatingId !== null;

  // ==========================================
  // LOAD PASTORAL CARE RECORDS AND SUMMARY
  // ==========================================

  const loadRecords = useCallback(async () => {
    if (
      !mountedRef.current ||
      !canAccessPastoralCare
    ) {
      return false;
    }

    recordsControllerRef.current?.abort();

    const controller = new AbortController();

    recordsControllerRef.current = controller;

    recordsLoadingRef.current = true;

    setLoading(true);
    setRecordsReady(false);
    setError("");

    // Remove previously displayed confidential
    // records while authorization is rechecked.

    setRecords([]);
    setSummary({ ...emptySummary });

    try {
      const [
        recordsResponse,
        summaryResponse,
      ] = await Promise.all([
        apiClient.get("/pastoral-care", {
          signal: controller.signal,
        }),

        apiClient.get("/pastoral-care/summary", {
          signal: controller.signal,
        }),
      ]);

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        recordsControllerRef.current !== controller
      ) {
        return false;
      }

      const recordList =
        recordsResponse.data.records;

      const recordSummary =
        summaryResponse.data.summary;

      if (!Array.isArray(recordList)) {
        throw new Error(
          "Invalid pastoral care records response."
        );
      }

      if (
        !recordSummary ||
        typeof recordSummary !== "object" ||
        Array.isArray(recordSummary)
      ) {
        throw new Error(
          "Invalid pastoral care summary response."
        );
      }

      setRecords(recordList);

      setSummary({
        ...emptySummary,
        ...recordSummary,
      });

      setRecordsReady(true);

      return true;
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller) ||
        recordsControllerRef.current !== controller
      ) {
        return false;
      }

      // Clear confidential data after a failed request.

      setRecords([]);
      setSummary({ ...emptySummary });
      setRecordsReady(false);

      setForm({ ...emptyForm });
      setShowForm(false);
      setSearch("");

      setError(
        getApiErrorMessage(
          err,
          "Unable to load pastoral care records."
        )
      );

      controller.abort();

      return false;
    } finally {
      if (
        mountedRef.current &&
        recordsControllerRef.current === controller
      ) {
        recordsLoadingRef.current = false;

        setLoading(false);

        recordsControllerRef.current = null;
      }
    }
  }, [canAccessPastoralCare]);

  // ==========================================
  // LOAD CHURCH MEMBERS
  // ==========================================

  const loadMembers = useCallback(async () => {
    if (
      !mountedRef.current ||
      !canAccessPastoralCare
    ) {
      return false;
    }

    membersControllerRef.current?.abort();

    const controller = new AbortController();

    membersControllerRef.current = controller;

    membersLoadingRef.current = true;

    setMembersLoading(true);
    setMembersReady(false);
    setMembersError("");

    setMembers([]);

    try {
      const response = await apiClient.get(
        "/members",
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        membersControllerRef.current !== controller
      ) {
        return false;
      }

      const memberList = response.data.members;

      if (!Array.isArray(memberList)) {
        throw new Error(
          "Invalid church members response."
        );
      }

      setMembers(memberList);

      setMembersReady(true);

      setForm((previous) => {
        const memberExists = memberList.some(
          (member) =>
            String(member.id) ===
            String(previous.member_id)
        );

        return memberExists
          ? previous
          : {
              ...previous,
              member_id: "",
            };
      });

      return true;
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller) ||
        membersControllerRef.current !== controller
      ) {
        return false;
      }

      setMembers([]);

      setMembersReady(false);

      setMembersError(
        getApiErrorMessage(
          err,
          "Unable to load church members."
        )
      );

      return false;
    } finally {
      if (
        mountedRef.current &&
        membersControllerRef.current === controller
      ) {
        membersLoadingRef.current = false;

        setMembersLoading(false);

        membersControllerRef.current = null;
      }
    }
  }, [canAccessPastoralCare]);

  // ==========================================
  // INITIAL LOAD AND CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    mutationLockRef.current = false;

    setRecords([]);
    setMembers([]);
    setSummary({ ...emptySummary });
    setForm({ ...emptyForm });
    setShowForm(false);
    setSearch("");
    setError("");
    setMessage("");
    setSaving(false);
    setUpdatingId(null);
    setRecordsReady(false);
    setMembersReady(false);

    if (canAccessPastoralCare) {
      loadRecords();

      loadMembers();
    } else {
      recordsLoadingRef.current = false;

      membersLoadingRef.current = false;

      setLoading(false);

      setMembersLoading(false);
    }

    return () => {
      mountedRef.current = false;

      recordsControllerRef.current?.abort();

      membersControllerRef.current?.abort();

      mutationControllerRef.current?.abort();

      recordsControllerRef.current = null;

      membersControllerRef.current = null;

      mutationControllerRef.current = null;

      mutationLockRef.current = false;
    };
  }, [
    canAccessPastoralCare,
    loadRecords,
    loadMembers,
  ]);

  // ==========================================
  // REFRESH PASTORAL CARE DATA
  // ==========================================

  const handleRefresh = () => {
    if (
      mutationLockRef.current ||
      recordsLoadingRef.current ||
      membersLoadingRef.current ||
      !canAccessPastoralCare
    ) {
      return;
    }

    setMessage("");

    loadRecords();

    loadMembers();
  };

  // ==========================================
  // OPEN CREATE RECORD FORM
  // ==========================================

  const openCreateForm = () => {
    if (
      !canAccessPastoralCare ||
      mutationLockRef.current ||
      recordsLoadingRef.current ||
      membersLoadingRef.current ||
      !recordsReady ||
      !membersReady
    ) {
      return;
    }

    setError("");
    setMessage("");

    setForm({ ...emptyForm });

    setShowForm(true);
  };

  // ==========================================
  // CLOSE CREATE RECORD FORM
  // ==========================================

  const closeCreateForm = () => {
    if (mutationLockRef.current) return;

    setShowForm(false);

    // Remove unsaved confidential descriptions.

    setForm({ ...emptyForm });

    setError("");
  };

  // ==========================================
  // HANDLE FORM CHANGES
  // ==========================================

  const handleChange = (event) => {
    if (mutationLockRef.current) return;

    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,

      [name]: value,
    }));
  };

  // ==========================================
  // CREATE PASTORAL CARE RECORD
  // ==========================================

  const handleCreate = async (event) => {
    event.preventDefault();

    if (
      mutationLockRef.current ||
      recordsLoadingRef.current ||
      membersLoadingRef.current ||
      !recordsReady ||
      !membersReady
    ) {
      return;
    }

    if (!canAccessPastoralCare) {
      setError(
        "You do not have permission to create pastoral care records."
      );

      return;
    }

    const description = form.description.trim();

    if (!form.member_id || !description) {
      setError(
        "Please select a member and enter a description."
      );

      return;
    }

    const validMember = members.some(
      (member) =>
        String(member.id) ===
        String(form.member_id)
    );

    if (!validMember) {
      setError(
        "The selected church member is unavailable."
      );

      return;
    }

    const validCareType = CARE_TYPES.some(
      (type) => type.value === form.care_type
    );

    if (!validCareType) {
      setError("Invalid pastoral care type.");

      return;
    }

    if (form.follow_up_date) {
      const date = form.follow_up_date;

      const parsedDate = new Date(
        `${date}T00:00:00.000Z`
      );

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date
      ) {
        setError(
          "Please enter a valid follow-up date."
        );

        return;
      }
    }

    mutationLockRef.current = true;

    const controller = new AbortController();

    mutationControllerRef.current = controller;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        member_id: String(form.member_id),

        care_type: form.care_type,

        description,

        follow_up_date:
          form.follow_up_date || null,
      };

      await apiClient.post(
        "/pastoral-care",
        payload,
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        mutationControllerRef.current !== controller
      ) {
        return;
      }

      setMessage(
        "Pastoral care record created successfully."
      );

      setForm({ ...emptyForm });

      setShowForm(false);

      await loadRecords();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      if (
        !err.response ||
        err.response.status >= 500
      ) {
        setRecords([]);
        setSummary({ ...emptySummary });
        setRecordsReady(false);

        setForm({ ...emptyForm });
        setShowForm(false);

        setError(
          "Unable to confirm whether the record was created. Refresh pastoral care records before attempting again."
        );
      } else if (err.response.status === 403) {
        setRecords([]);
        setSummary({ ...emptySummary });
        setRecordsReady(false);

        setForm({ ...emptyForm });
        setShowForm(false);

        setError(
          "You do not have permission to create this pastoral care record."
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to create pastoral care record."
          )
        );
      }
    } finally {
      if (
        mutationControllerRef.current === controller
      ) {
        mutationLockRef.current = false;

        mutationControllerRef.current = null;

        if (mountedRef.current) {
          setSaving(false);
        }
      }
    }
  };

  // ==========================================
  // UPDATE PASTORAL CARE STATUS
  // ==========================================

  const updateStatus = async (
    recordId,
    newStatus
  ) => {
    if (
      mutationLockRef.current ||
      recordsLoadingRef.current ||
      !recordsReady
    ) {
      return;
    }

    if (!canAccessPastoralCare) {
      setError(
        "You do not have permission to update pastoral care records."
      );

      return;
    }

    const validStatus = STATUSES.some(
      (status) => status.value === newStatus
    );

    if (!validStatus) {
      setError("Invalid pastoral care status.");

      return;
    }

    const record = records.find(
      (item) =>
        String(item.id) === String(recordId)
    );

    if (!record) {
      setError(
        "Pastoral care record not found."
      );

      return;
    }

    if (record.status === newStatus) {
      return;
    }

    mutationLockRef.current = true;

    const controller = new AbortController();

    mutationControllerRef.current = controller;

    setUpdatingId(String(recordId));

    setError("");
    setMessage("");

    try {
      await apiClient.patch(
        `/pastoral-care/${recordId}`,
        {
          status: newStatus,
        },
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        mutationControllerRef.current !== controller
      ) {
        return;
      }

      setMessage(
        "Pastoral care status updated successfully."
      );

      await loadRecords();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      const responseStatus = err.response?.status;

      if (
        !err.response ||
        responseStatus >= 500
      ) {
        setRecords([]);
        setSummary({ ...emptySummary });
        setRecordsReady(false);

        setError(
          "Unable to confirm whether the status was updated. Refresh pastoral care records before attempting again."
        );
      } else if (
        responseStatus === 403 ||
        responseStatus === 404
      ) {
        // The record may no longer be accessible
        // under the current user's permissions.

        setRecords([]);
        setSummary({ ...emptySummary });
        setRecordsReady(false);

        setError(
          "The record is no longer available or you do not have permission to update it. Please refresh."
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to update pastoral care status."
          )
        );
      }
    } finally {
      if (
        mutationControllerRef.current === controller
      ) {
        mutationLockRef.current = false;

        mutationControllerRef.current = null;

        if (mountedRef.current) {
          setUpdatingId(null);
        }
      }
    }
  };

  // ==========================================
  // SEARCH AND FILTER RECORDS
  // ==========================================

  const filteredRecords = records.filter(
    (record) => {
      const memberName =
        `${record.first_name || ""} ${
          record.last_name || ""
        }`.toLowerCase();

      const query = search.toLowerCase().trim();

      const matchesSearch =
        memberName.includes(query) ||
        String(record.membership_number || "")
          .toLowerCase()
          .includes(query) ||
        String(record.description || "")
          .toLowerCase()
          .includes(query);

      const matchesType =
        filterType === "all" ||
        record.care_type === filterType;

      const matchesStatus =
        filterStatus === "all" ||
        record.status === filterStatus;

      return (
        matchesSearch &&
        matchesType &&
        matchesStatus
      );
    }
  );

  // ==========================================
  // PASTORAL CARE STATISTICS
  // ==========================================

  const statistics = [
    {
      label: "Total Records",
      value: summary.total_records ?? 0,
      icon: ClipboardList,
    },
    {
      label: "Open Cases",
      value: summary.open ?? 0,
      icon: Clock3,
    },
    {
      label: "In Progress",
      value: summary.in_progress ?? 0,
      icon: HeartHandshake,
    },
    {
      label: "Completed",
      value: summary.completed ?? 0,
      icon: CheckCircle2,
    },
    {
      label: "Overdue Follow-ups",
      value: summary.overdue_follow_ups ?? 0,
      icon: AlertTriangle,
    },
  ];

  // ==========================================
  // UNAUTHORIZED ACCESS
  // ==========================================

  if (!canAccessPastoralCare) {
    return (
      <div className="pastoral-page">

        <div className="pastoral-header">
          <div>
            <h1>
              <HeartHandshake size={28} />
              Pastoral Care Management
            </h1>
          </div>
        </div>

        <div
          className="pastoral-alert pastoral-error"
          role="alert"
        >
          Access denied. You do not have permission
          to access pastoral care records.
        </div>

      </div>
    );
  }

  // ==========================================
  // RENDER PASTORAL CARE PAGE
  // ==========================================

  return (
    <div className="pastoral-page">

      {/* PAGE HEADER */}

      <div className="pastoral-header">

        <div>

          <h1>
            <HeartHandshake size={28} />
            Pastoral Care Management
          </h1>

          <p>
            Manage pastoral visits, prayer requests,
            counseling, and member follow-ups.
          </p>

        </div>

        <div className="pastoral-header-actions">

          <button
            type="button"
            className="pastoral-secondary-btn"
            onClick={handleRefresh}
            disabled={
              loading ||
              membersLoading ||
              busy
            }
          >
            <RefreshCw size={17} />

            Refresh
          </button>

          <button
            type="button"
            className="pastoral-primary-btn"
            onClick={openCreateForm}
            disabled={
              loading ||
              membersLoading ||
              busy ||
              !recordsReady ||
              !membersReady
            }
          >
            <Plus size={18} />

            New Care Record
          </button>

        </div>

      </div>

      {/* ERROR MESSAGE */}

      {error && !showForm && (
        <div
          className="pastoral-alert pastoral-error"
          role="alert"
        >

          {error}

          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>

        </div>
      )}

      {/* MEMBER LOADING ERROR */}

      {membersError && (
        <div
          className="pastoral-alert pastoral-error"
          role="alert"
        >
          {membersError}

          {" "}Refresh before creating a new record.
        </div>
      )}

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="pastoral-alert pastoral-success"
          role="status"
        >

          {message}

          <button
            type="button"
            onClick={() => setMessage("")}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>

        </div>
      )}

      {/* SUMMARY STATISTICS */}

      <div className="pastoral-stats">

        {statistics.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              className="pastoral-stat-card"
              key={stat.label}
            >

              <Icon size={24} />

              <span>{stat.label}</span>

              <strong>
                {loading
                  ? "..."
                  : !recordsReady
                  ? "—"
                  : stat.value}
              </strong>

            </div>
          );
        })}

      </div>

      {/* PASTORAL CARE RECORDS PANEL */}

      <div className="pastoral-panel">

        <div className="pastoral-panel-heading">

          <h2>Pastoral Care Records</h2>

          <span>
            {loading
              ? "Loading..."
              : !recordsReady
              ? "Unavailable"
              : `${filteredRecords.length} records`}
          </span>

        </div>

        {/* SEARCH AND FILTERS */}

        <div className="pastoral-filters">

          <div className="pastoral-search">

            <Search size={18} />

            <input
              type="text"
              placeholder="Search member or description..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              autoComplete="off"
              disabled={!recordsReady}
            />

          </div>

          <select
            value={filterType}
            onChange={(event) =>
              setFilterType(event.target.value)
            }
            aria-label="Filter care type"
          >

            <option value="all">
              All Care Types
            </option>

            {CARE_TYPES.map((type) => (

              <option
                key={type.value}
                value={type.value}
              >
                {type.label}
              </option>

            ))}

          </select>

          <select
            value={filterStatus}
            onChange={(event) =>
              setFilterStatus(event.target.value)
            }
            aria-label="Filter care status"
          >

            <option value="all">
              All Statuses
            </option>

            {STATUSES.map((status) => (

              <option
                key={status.value}
                value={status.value}
              >
                {status.label}
              </option>

            ))}

          </select>

        </div>

        {/* RECORDS TABLE */}

        {loading ? (

          <p className="pastoral-empty">
            Loading records...
          </p>

        ) : !recordsReady ? (

          <p className="pastoral-empty">
            Pastoral care records are unavailable.
            Please refresh and try again.
          </p>

        ) : filteredRecords.length === 0 ? (

          <p className="pastoral-empty">
            No pastoral care records found.
          </p>

        ) : (

          <div className="pastoral-table-wrap">

            <table className="pastoral-table">

              <thead>

                <tr>
                  <th>Member</th>
                  <th>Care Type</th>
                  <th>Description</th>
                  <th>Care Date</th>
                  <th>Follow-up</th>
                  <th>Assigned To</th>
                  <th>Status</th>
                </tr>

              </thead>

              <tbody>

                {filteredRecords.map((record) => (

                  <tr key={record.id}>

                    <td>

                      <strong>
                        {record.first_name}
                        {" "}
                        {record.last_name}
                      </strong>

                      <small>
                        {record.membership_number ||
                          "No member number"}
                      </small>

                    </td>

                    <td>
                      {formatCareType(record.care_type)}
                    </td>

                    <td className="pastoral-description">
                      {record.description}
                    </td>

                    <td>
                      {formatDate(record.care_date)}
                    </td>

                    <td>

                      <CalendarDays size={14} />

                      {formatDate(record.follow_up_date)}

                    </td>

                    <td>
                      {record.assigned_to_name ||
                        "Unassigned"}
                    </td>

                    <td>

                      <select
                        className={`pastoral-status ${record.status}`}
                        value={record.status}
                        disabled={
                          busy ||
                          loading ||
                          !recordsReady
                        }
                        onChange={(event) =>
                          updateStatus(
                            record.id,
                            event.target.value
                          )
                        }
                        aria-label={`Update pastoral care status for ${record.first_name} ${record.last_name}`}
                      >

                        {STATUSES.map((status) => (

                          <option
                            key={status.value}
                            value={status.value}
                          >
                            {status.label}
                          </option>

                        ))}

                      </select>

                      {updatingId ===
                        String(record.id) && (

                          <small role="status">
                            Updating...
                          </small>

                        )}

                    </td>

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

        )}

      </div>

      {/* CREATE PASTORAL CARE RECORD MODAL */}

      {showForm && (

        <div className="pastoral-modal-overlay">

          <div
            className="pastoral-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pastoral-form-title"
          >

            <div className="pastoral-modal-header">

              <h2 id="pastoral-form-title">
                Create Pastoral Care Record
              </h2>

              <button
                type="button"
                onClick={closeCreateForm}
                disabled={saving}
                aria-label="Close"
              >
                <X size={20} />
              </button>

            </div>

            {/* FORM ERROR */}

            {error && (
              <div
                className="pastoral-alert pastoral-error"
                role="alert"
              >
                {error}
              </div>
            )}

            <form
              onSubmit={handleCreate}
              autoComplete="off"
            >

              {/* MEMBER */}

              <label>

                Member

                <select
                  name="member_id"
                  value={form.member_id}
                  onChange={handleChange}
                  disabled={
                    saving ||
                    membersLoading ||
                    !membersReady
                  }
                  required
                >

                  <option value="">
                    Select Member
                  </option>

                  {members.map((member) => (

                    <option
                      key={member.id}
                      value={String(member.id)}
                    >
                      {member.first_name}
                      {" "}
                      {member.last_name}
                    </option>

                  ))}

                </select>

              </label>

              {/* CARE TYPE */}

              <label>

                Care Type

                <select
                  name="care_type"
                  value={form.care_type}
                  onChange={handleChange}
                  disabled={saving}
                  required
                >

                  {CARE_TYPES.map((type) => (

                    <option
                      key={type.value}
                      value={type.value}
                    >
                      {type.label}
                    </option>

                  ))}

                </select>

              </label>

              {/* CONFIDENTIAL DESCRIPTION */}

              <label>

                Description

                <textarea
                  name="description"
                  value={form.description}
                  onChange={handleChange}
                  placeholder="Enter pastoral care details..."
                  rows={4}
                  disabled={saving}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />

              </label>

              {/* FOLLOW-UP DATE */}

              <label>

                Follow-up Date

                <input
                  type="date"
                  name="follow_up_date"
                  value={form.follow_up_date}
                  onChange={handleChange}
                  disabled={saving}
                />

              </label>

              {/* FORM ACTIONS */}

              <div className="pastoral-modal-actions">

                <button
                  type="button"
                  className="pastoral-secondary-btn"
                  onClick={closeCreateForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="pastoral-primary-btn"
                  disabled={
                    saving ||
                    !recordsReady ||
                    !membersReady
                  }
                >
                  {saving
                    ? "Saving..."
                    : "Save Record"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  );
}

export default PastoralCare;