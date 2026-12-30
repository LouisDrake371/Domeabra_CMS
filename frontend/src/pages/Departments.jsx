
import { useEffect, useRef, useState } from "react";

import {
  Network,
  Plus,
  Users,
  UserPlus,
  UserMinus,
  UserRound,
  ShieldCheck,
  Search,
  RefreshCw,
  Pencil,
  Eye,
  Power,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  X,
  Filter,
  Info,
  Crown,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
  getAuthToken,
} from "../api/apiClient";

import "./Departments.css";

// =====================================================
// DOMEABRA - DEPARTMENTS MANAGEMENT
// =====================================================

const ALL_ROLES = [
  "admin",
  "pastor",
  "secretary",
  "accountant",
  "worker",
];

const MANAGEMENT_ROLES = [
  "admin",
  "pastor",
];

const MEMBERSHIP_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const EMPTY_SUMMARY = {
  total_departments: 0,
  active_departments: 0,
  inactive_departments: 0,
  departments_with_leaders: 0,
  departments_without_leaders: 0,
  total_enrollments: 0,
  enrolled_members: 0,
  active_enrollments: 0,
  active_enrolled_members: 0,
  unassigned_members: 0,
};

const EMPTY_FORM = {
  department_name: "",
  description: "",
  leader_id: "",
  member_id: "",
  target_department_id: "",
};

const EMPTY_PAGINATION = {
  page: 1,
  limit: 10,
  total: 0,
  total_pages: 0,
};

// ==================== HELPERS ====================

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Accra",
  }).format(date);
};

const formatNumber = (value) => {
  return Number(value || 0).toLocaleString("en-GH");
};

const memberName = (member) => {
  return [
    member?.first_name,
    member?.last_name,
  ]
    .filter(Boolean)
    .join(" ") || "Unknown member";
};

const getInitials = (name) => {
  return String(name || "Department")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
};

const sameId = (first, second) => {
  return (
    first !== null &&
    first !== undefined &&
    second !== null &&
    second !== undefined &&
    String(first) === String(second)
  );
};

const isCancelled = (error) => {
  return (
    error?.code === "ERR_CANCELED" ||
    error?.name === "CanceledError" ||
    error?.name === "AbortError"
  );
};

const isValidId = (value) => {
  const text = String(value || "");

  if (!/^[1-9]\d{0,18}$/.test(text)) {
    return false;
  }

  try {
    return BigInt(text) <= 9223372036854775807n;
  } catch {
    return false;
  }
};

// ==================== REUSABLE COMPONENTS ====================

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  loading,
}) {
  return (
    <div
      className={`dept-stat-card dept-stat-${color}`}
    >
      <div className="dept-stat-icon">
        <Icon size={23} />
      </div>

      <div className="dept-stat-content">
        <span>{label}</span>

        <h3>
          {loading ? "—" : formatNumber(value)}
        </h3>
      </div>
    </div>
  );
}

function StatusBadge({ active }) {
  return (
    <span
      className={`dept-status-badge ${
        active
          ? "dept-status-active"
          : "dept-status-inactive"
      }`}
    >
      <span className="dept-status-dot" />

      {active ? "Active" : "Inactive"}
    </span>
  );
}

function ActionButton({
  icon: Icon,
  label,
  color = "default",
  disabled = false,
  onClick,
}) {
  return (
    <button
      type="button"
      className={`dept-action-btn dept-action-${color}`}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={17} />
    </button>
  );
}

function Pagination({
  pagination,
  onPageChange,
  loading,
}) {
  const page = pagination.page || 1;

  const totalPages =
    pagination.total_pages || 0;

  const total = pagination.total || 0;

  const start =
    total === 0
      ? 0
      : (page - 1) * pagination.limit + 1;

  const end = Math.min(
    page * pagination.limit,
    total
  );

  return (
    <div className="dept-pagination">
      <span>
        Showing {formatNumber(start)}–
        {formatNumber(end)} of{" "}
        {formatNumber(total)} records
      </span>

      <div className="dept-pagination-controls">
        <button
          type="button"
          className="dept-pagination-btn"
          aria-label="Previous page"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={18} />
        </button>

        <span className="dept-page-number">
          Page {page} of {Math.max(totalPages, 1)}
        </span>

        <button
          type="button"
          className="dept-pagination-btn"
          aria-label="Next page"
          disabled={
            loading ||
            totalPages === 0 ||
            page >= totalPages
          }
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

// =====================================================
// MAIN DEPARTMENTS COMPONENT
// =====================================================

export default function Departments() {
  const [currentUser] = useState(
    () => getStoredUser()
  );

  const role = currentUser?.role;

  const canView =
    ALL_ROLES.includes(role) &&
    currentUser?.is_active === true &&
    !currentUser?.must_change_password;

  const canManage =
    canView && MANAGEMENT_ROLES.includes(role);

  const canManageMembers =
    canView && MEMBERSHIP_ROLES.includes(role);

  const isAdmin =
    canView && role === "admin";

  // ==================== DIRECTORY STATE ====================

  const [departments, setDepartments] =
    useState([]);

  const [summary, setSummary] =
    useState(EMPTY_SUMMARY);

  const [search, setSearch] = useState("");

  const [debouncedSearch, setDebouncedSearch] =
    useState("");

  const [statusFilter, setStatusFilter] =
    useState("");

  const [leaderFilter, setLeaderFilter] =
    useState("");

  const [page, setPage] = useState(1);

  const [pageSize, setPageSize] =
    useState(10);

  const [pagination, setPagination] =
    useState(EMPTY_PAGINATION);

  const [loading, setLoading] =
    useState(true);

  const [summaryLoading, setSummaryLoading] =
    useState(true);

  const [error, setError] = useState("");

  const [summaryError, setSummaryError] =
    useState("");

  const [refreshKey, setRefreshKey] =
    useState(0);

  // ==================== NOTIFICATION STATE ====================

  const [notification, setNotification] =
    useState(null);

  // ==================== MODAL STATE ====================

  const [modal, setModal] = useState(null);

  const [selectedDepartment, setSelectedDepartment] =
    useState(null);

  const [selectedMember, setSelectedMember] =
    useState(null);

  const [form, setForm] =
    useState(EMPTY_FORM);

  const [formError, setFormError] =
    useState("");

  const [submitting, setSubmitting] =
    useState(false);

  // ==================== MEMBERS STATE ====================

  const [departmentMembers, setDepartmentMembers] =
    useState([]);

  const [membersLoading, setMembersLoading] =
    useState(false);

  const [membersError, setMembersError] =
    useState("");

  const [memberSearch, setMemberSearch] =
    useState("");

  const [debouncedMemberSearch, setDebouncedMemberSearch] =
    useState("");

  const [memberStatusFilter, setMemberStatusFilter] =
    useState("");

  const [memberPage, setMemberPage] =
    useState(1);

  const [memberPagination, setMemberPagination] =
    useState(EMPTY_PAGINATION);

  const [membersRefreshKey, setMembersRefreshKey] =
    useState(0);

  // ==================== OPTION PICKER STATE ====================

  const [options, setOptions] = useState([]);

  const [optionsLoading, setOptionsLoading] =
    useState(false);

  const [optionsError, setOptionsError] =
    useState("");

  const [optionSearch, setOptionSearch] =
    useState("");

  const [debouncedOptionSearch, setDebouncedOptionSearch] =
    useState("");

  const [optionPage, setOptionPage] =
    useState(1);

  const [optionPagination, setOptionPagination] =
    useState(EMPTY_PAGINATION);

  const [selectedOptionLabel, setSelectedOptionLabel] =
    useState("");

  // ==================== REFS ====================

  const mountedRef = useRef(false);

  const submitLock = useRef(false);

  const modalRef = useRef(null);

  const previousFocusRef = useRef(null);

  const requestIdRef = useRef(0);

  const selectedDepartmentId =
    selectedDepartment?.id;

  // ==================== COMPONENT LIFECYCLE ====================

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  // ==================== SEARCH DEBOUNCING ====================

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedMemberSearch(
        memberSearch.trim()
      );

      setMemberPage(1);
    }, 350);

    return () => clearTimeout(timeout);
  }, [memberSearch]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedOptionSearch(
        optionSearch.trim()
      );

      setOptionPage(1);
    }, 350);

    return () => clearTimeout(timeout);
  }, [optionSearch]);

  // ==================== NOTIFICATIONS ====================

  useEffect(() => {
    if (!notification) return;

    const timeout = setTimeout(() => {
      setNotification(null);
    }, 6000);

    return () => clearTimeout(timeout);
  }, [notification]);

  const notify = (message, type = "success") => {
    setNotification({
      message,
      type,
    });
  };

  // ==================== LOAD DEPARTMENTS ====================

  useEffect(() => {
    if (!canView) return;

    const controller = new AbortController();

    const loadDepartments = async () => {
      setLoading(true);
      setError("");

      try {
        const response = await apiClient.get(
          "/departments",
          {
            params: {
              page,
              limit: pageSize,

              ...(debouncedSearch
                ? { search: debouncedSearch }
                : {}),

              ...(statusFilter
                ? { is_active: statusFilter }
                : {}),

              ...(leaderFilter
                ? { has_leader: leaderFilter }
                : {}),
            },

            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        const data = response.data;

        if (
          !data?.success ||
          !Array.isArray(data.departments)
        ) {
          throw new Error(
            "Invalid departments response."
          );
        }

        const nextPagination =
          data.pagination || EMPTY_PAGINATION;

        const lastPage = Math.max(
          nextPagination.total_pages || 0,
          1
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setDepartments(data.departments);

        setPagination(nextPagination);
      } catch (err) {
        if (
          isCancelled(err) ||
          controller.signal.aborted
        ) {
          return;
        }

        setDepartments([]);

        setError(
          getApiErrorMessage(
            err,
            "Unable to load departments."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadDepartments();

    return () => controller.abort();
  }, [
    canView,
    page,
    pageSize,
    debouncedSearch,
    statusFilter,
    leaderFilter,
    refreshKey,
  ]);

  // ==================== LOAD SUMMARY ====================

  useEffect(() => {
    if (!canView) return;

    const controller = new AbortController();

    const loadSummary = async () => {
      setSummaryLoading(true);
      setSummaryError("");

      try {
        const response = await apiClient.get(
          "/departments/summary",
          {
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        if (
          !response.data?.success ||
          !response.data.summary
        ) {
          throw new Error(
            "Invalid department summary."
          );
        }

        setSummary({
          ...EMPTY_SUMMARY,
          ...response.data.summary,
        });
      } catch (err) {
        if (
          isCancelled(err) ||
          controller.signal.aborted
        ) {
          return;
        }

        setSummaryError(
          getApiErrorMessage(
            err,
            "Unable to load department statistics."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setSummaryLoading(false);
        }
      }
    };

    loadSummary();

    return () => controller.abort();
  }, [canView, refreshKey]);

  // ==================== LOAD DEPARTMENT MEMBERS ====================

  useEffect(() => {
    if (
      !canView ||
      modal !== "members" ||
      !selectedDepartmentId
    ) {
      return;
    }

    const controller = new AbortController();

    const loadMembers = async () => {
      setMembersLoading(true);
      setMembersError("");

      try {
        const response = await apiClient.get(
          `/departments/${selectedDepartmentId}/members`,
          {
            params: {
              page: memberPage,
              limit: 10,

              ...(debouncedMemberSearch
                ? {
                    search:
                      debouncedMemberSearch,
                  }
                : {}),

              ...(memberStatusFilter
                ? {
                    membership_status:
                      memberStatusFilter,
                  }
                : {}),
            },

            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        const data = response.data;

        if (
          !data?.success ||
          !Array.isArray(data.members)
        ) {
          throw new Error(
            "Invalid department members response."
          );
        }

        const nextPagination =
          data.pagination || EMPTY_PAGINATION;

        const lastPage = Math.max(
          nextPagination.total_pages || 0,
          1
        );

        if (memberPage > lastPage) {
          setMemberPage(lastPage);
          return;
        }

        setDepartmentMembers(data.members);

        setMemberPagination(nextPagination);

        if (data.department) {
          setSelectedDepartment(data.department);
        }
      } catch (err) {
        if (
          isCancelled(err) ||
          controller.signal.aborted
        ) {
          return;
        }

        setDepartmentMembers([]);

        setMembersError(
          getApiErrorMessage(
            err,
            "Unable to load department members."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setMembersLoading(false);
        }
      }
    };

    loadMembers();

    return () => controller.abort();
  }, [
    canView,
    modal,
    selectedDepartmentId,
    memberPage,
    debouncedMemberSearch,
    memberStatusFilter,
    membersRefreshKey,
  ]);

  // ==================== LOAD PICKER OPTIONS ====================

  useEffect(() => {
    if (
      !canView ||
      !selectedDepartmentId ||
      !["enroll", "leader", "transfer"].includes(
        modal
      )
    ) {
      return;
    }

    if (
      modal === "leader" &&
      !canManage
    ) {
      return;
    }

    if (
      ["enroll", "transfer"].includes(modal) &&
      !canManageMembers
    ) {
      return;
    }

    const controller = new AbortController();

    const loadOptions = async () => {
      setOptionsLoading(true);
      setOptionsError("");
      setOptions([]);

      try {
        let endpoint;

        const params = {
          page: optionPage,
          limit: 10,

          ...(debouncedOptionSearch
            ? { search: debouncedOptionSearch }
            : {}),
        };

        if (modal === "enroll") {
          endpoint =
            `/departments/${selectedDepartmentId}/eligible-members`;
        }

        if (modal === "leader") {
          endpoint =
            `/departments/${selectedDepartmentId}/members`;

          params.membership_status = "active";
        }

        if (modal === "transfer") {
          endpoint = "/departments";
          params.is_active = "true";
        }

        const response = await apiClient.get(
          endpoint,
          {
            params,
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        const data = response.data;

        if (!data?.success) {
          throw new Error(
            "Unable to retrieve selection options."
          );
        }

        let records =
          modal === "transfer"
            ? data.departments
            : data.members;

        if (!Array.isArray(records)) {
          throw new Error(
            "Invalid selection response."
          );
        }

        if (modal === "transfer") {
          records = records.filter(
            (department) =>
              !sameId(
                department.id,
                selectedDepartmentId
              )
          );
        }

        setOptions(records);

        setOptionPagination(
          data.pagination || EMPTY_PAGINATION
        );
      } catch (err) {
        if (
          isCancelled(err) ||
          controller.signal.aborted
        ) {
          return;
        }

        setOptionsError(
          getApiErrorMessage(
            err,
            "Unable to load available options."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setOptionsLoading(false);
        }
      }
    };

    loadOptions();

    return () => controller.abort();
  }, [
    canView,
    canManage,
    canManageMembers,
    modal,
    selectedDepartmentId,
    optionPage,
    debouncedOptionSearch,
    membersRefreshKey,
  ]);

  // ==================== MODAL ACCESSIBILITY ====================

  const modalOpen = Boolean(modal);

  useEffect(() => {
    if (!modalOpen) return;

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;

      const previousElement =
        previousFocusRef.current;

      if (
        previousElement &&
        document.contains(previousElement)
      ) {
        previousElement.focus();
      }
    };
  }, [modalOpen]);

  useEffect(() => {
    if (!modal) return;

    modalRef.current?.focus();
  }, [modal]);

  useEffect(() => {
    if (!modal) return;

    const handleKeyDown = (event) => {
      if (
        event.key === "Escape" &&
        !submitLock.current
      ) {
        requestIdRef.current += 1;

        setModal(null);
        setForm(EMPTY_FORM);
        setFormError("");

        return;
      }

      if (
        event.key !== "Tab" ||
        !modalRef.current
      ) {
        return;
      }

      const elements =
        modalRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
        );

      const focusable = Array.from(
        elements
      ).filter(
        (element) =>
          element.getClientRects().length > 0
      );

      if (focusable.length === 0) {
        event.preventDefault();
        modalRef.current.focus();
        return;
      }

      const first = focusable[0];

      const last =
        focusable[focusable.length - 1];

      if (
        event.shiftKey &&
        (
          document.activeElement === first ||
          document.activeElement === modalRef.current
        )
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [modal]);

  // ==================== GENERAL HANDLERS ====================

  const refreshData = () => {
    setRefreshKey((previous) => previous + 1);

    setMembersRefreshKey(
      (previous) => previous + 1
    );
  };

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatusFilter("");
    setLeaderFilter("");
    setPage(1);
  };

  const updateForm = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setFormError("");
  };

  const resetPicker = () => {
    setOptions([]);
    setOptionsError("");
    setOptionsLoading(false);
    setOptionSearch("");
    setDebouncedOptionSearch("");
    setOptionPage(1);
    setOptionPagination(EMPTY_PAGINATION);
    setSelectedOptionLabel("");
  };

  const closeModal = () => {
    if (submitLock.current) return;

    requestIdRef.current += 1;

    setModal(null);
    setSelectedDepartment(null);
    setSelectedMember(null);
    setForm(EMPTY_FORM);
    setFormError("");

    resetPicker();
  };

  // ==================== OPEN MODALS ====================

  const openModal = (
    type,
    department = null,
    member = null
  ) => {
    if (submitLock.current) return;

    if (
      ["create", "edit", "leader"].includes(type) &&
      !canManage
    ) {
      return;
    }

    if (
      ["enroll", "remove", "transfer"].includes(type) &&
      !canManageMembers
    ) {
      return;
    }

    if (type === "status" && !isAdmin) {
      return;
    }

    if (!modal) {
      previousFocusRef.current =
        document.activeElement;
    }

    requestIdRef.current += 1;

    setSelectedDepartment(department);
    setSelectedMember(member);
    setFormError("");

    resetPicker();

    setForm({
      ...EMPTY_FORM,

      department_name:
        department?.department_name || "",

      description:
        department?.description || "",

      leader_id:
        department?.leader_id
          ? String(department.leader_id)
          : "",

      member_id:
        member?.member_id
          ? String(member.member_id)
          : "",
    });

    if (
      type === "leader" &&
      department?.leader_id
    ) {
      setSelectedOptionLabel(
        department.leader_name ||
          "Current department leader"
      );
    }

    if (type === "members") {
      setDepartmentMembers([]);
      setMembersError("");
      setMemberSearch("");
      setDebouncedMemberSearch("");
      setMemberStatusFilter("");
      setMemberPage(1);
      setMemberPagination(EMPTY_PAGINATION);
    }

    setModal(type);
  };

  // ==================== VIEW DEPARTMENT DETAILS ====================

  const openDepartmentDetails = async (
    department
  ) => {
    openModal("view-loading", department);

    const requestId = requestIdRef.current;

    const token = getAuthToken();

    try {
      const response = await apiClient.get(
        `/departments/${department.id}`
      );

      if (
        !mountedRef.current ||
        requestId !== requestIdRef.current ||
        token !== getAuthToken()
      ) {
        return;
      }

      if (
        !response.data?.success ||
        !response.data.department
      ) {
        throw new Error(
          "Invalid department details response."
        );
      }

      setSelectedDepartment(
        response.data.department
      );

      setModal("view");
    } catch (err) {
      if (
        !mountedRef.current ||
        requestId !== requestIdRef.current ||
        token !== getAuthToken()
      ) {
        return;
      }

      setFormError(
        getApiErrorMessage(
          err,
          "Unable to retrieve department details."
        )
      );

      setModal("view-error");
    }
  };

  // ==================== SELECT PICKER OPTION ====================

  const selectOption = (option) => {
    if (submitting) return;

    if (modal === "transfer") {
      updateForm(
        "target_department_id",
        String(option.id)
      );

      setSelectedOptionLabel(
        option.department_name
      );

      return;
    }

    const id = String(
      option.member_id || option.id
    );

    if (modal === "leader") {
      updateForm("leader_id", id);
    } else {
      updateForm("member_id", id);
    }

    setSelectedOptionLabel(
      memberName(option)
    );
  };

  // ==================== RETURN TO MEMBERS ====================

  const returnToMembers = () => {
    if (submitLock.current) return;

    openModal(
      "members",
      selectedDepartment
    );
  };

  // ==================== FORM VALIDATION ====================

  const validateForm = () => {
    if (
      modal === "create" ||
      modal === "edit"
    ) {
      const name =
        form.department_name.trim();

      if (!name) {
        return "Department name is required.";
      }

      if (name.length > 120) {
        return "Department name cannot exceed 120 characters.";
      }

      if (
        form.description.trim().length > 5000
      ) {
        return "Description cannot exceed 5000 characters.";
      }
    }

    if (modal === "enroll") {
      if (!selectedDepartment?.is_active) {
        return "This department is inactive.";
      }

      if (!isValidId(form.member_id)) {
        return "Please select a church member.";
      }
    }

    if (modal === "leader") {
      if (
        form.leader_id &&
        !isValidId(form.leader_id)
      ) {
        return "Please select a valid leader.";
      }

      if (
        form.leader_id &&
        !selectedDepartment?.is_active
      ) {
        return "An inactive department cannot receive a new leader.";
      }
    }

    if (modal === "remove") {
      if (
        !isValidId(selectedMember?.member_id)
      ) {
        return "Invalid department member.";
      }

      if (
        selectedMember?.is_leader ||
        sameId(
          selectedMember?.member_id,
          selectedDepartment?.leader_id
        )
      ) {
        return "Remove or replace the department leader first.";
      }
    }

    if (modal === "transfer") {
      if (
        !isValidId(selectedMember?.member_id)
      ) {
        return "Invalid department member.";
      }

      if (
        !isValidId(form.target_department_id)
      ) {
        return "Please select a target department.";
      }

      if (
        sameId(
          form.target_department_id,
          selectedDepartmentId
        )
      ) {
        return "Source and target departments must be different.";
      }

      if (
        selectedMember?.is_leader ||
        sameId(
          selectedMember?.member_id,
          selectedDepartment?.leader_id
        )
      ) {
        return "Remove or replace the department leader before transferring this member.";
      }

      if (
        selectedMember?.membership_status !==
        "active"
      ) {
        return "Only active church members can be transferred.";
      }
    }

    return "";
  };

  // ==================== SUBMIT MUTATIONS ====================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitLock.current) return;

    const managementActions = [
      "create",
      "edit",
      "leader",
    ];

    const membershipActions = [
      "enroll",
      "remove",
      "transfer",
    ];

    if (
      managementActions.includes(modal) &&
      !canManage
    ) {
      setFormError("Permission denied.");
      return;
    }

    if (
      membershipActions.includes(modal) &&
      !canManageMembers
    ) {
      setFormError("Permission denied.");
      return;
    }

    if (modal === "status" && !isAdmin) {
      setFormError("Permission denied.");
      return;
    }

    if (
      ![
        ...managementActions,
        ...membershipActions,
        "status",
      ].includes(modal)
    ) {
      return;
    }

    if (
      modal !== "create" &&
      !isValidId(selectedDepartmentId)
    ) {
      setFormError("Invalid department ID.");
      return;
    }

    const validationError = validateForm();

    if (validationError) {
      setFormError(validationError);
      return;
    }

    const token = getAuthToken();

    if (!token) {
      setFormError(
        "Your session has ended. Please log in again."
      );

      return;
    }

    submitLock.current = true;

    setSubmitting(true);
    setFormError("");

    const action = modal;

    const departmentId =
      selectedDepartmentId;

    try {
      let response;

      // Create department.

      if (action === "create") {
        response = await apiClient.post(
          "/departments",
          {
            department_name:
              form.department_name.trim(),

            description:
              form.description.trim() || null,
          }
        );
      }

      // Update department.

      if (action === "edit") {
        response = await apiClient.patch(
          `/departments/${departmentId}`,
          {
            department_name:
              form.department_name.trim(),

            description:
              form.description.trim() || null,
          }
        );
      }

      // Activate or deactivate.

      if (action === "status") {
        response = await apiClient.patch(
          `/departments/${departmentId}/status`,
          {
            is_active:
              !selectedDepartment.is_active,
          }
        );
      }

      // Assign or remove department leader.

      if (action === "leader") {
        response = await apiClient.patch(
          `/departments/${departmentId}/leader`,
          {
            leader_id:
              form.leader_id || null,
          }
        );
      }

      // Enroll member.

      if (action === "enroll") {
        response = await apiClient.post(
          `/departments/${departmentId}/members`,
          {
            member_id: form.member_id,
          }
        );
      }

      // Remove enrollment.

      if (action === "remove") {
        response = await apiClient.delete(
          `/departments/${departmentId}/members/${selectedMember.member_id}`
        );
      }

      // Transfer enrollment.

      if (action === "transfer") {
        response = await apiClient.post(
          `/departments/${departmentId}/transfer`,
          {
            member_id:
              String(selectedMember.member_id),

            target_department_id:
              form.target_department_id,
          }
        );
      }

      if (
        !mountedRef.current ||
        token !== getAuthToken()
      ) {
        return;
      }

      if (!response?.data?.success) {
        throw new Error(
          "The server could not confirm the operation."
        );
      }

      notify(
        response.data.message ||
          "Operation completed successfully."
      );

      refreshData();

      setForm(EMPTY_FORM);
      setFormError("");
      setSelectedMember(null);

      resetPicker();

      if (
        ["enroll", "remove", "transfer"].includes(
          action
        )
      ) {
        setDepartmentMembers([]);
        setMemberPage(1);
        setMemberSearch("");
        setDebouncedMemberSearch("");
        setMemberStatusFilter("");

        setModal("members");
      } else {
        setModal(null);
        setSelectedDepartment(null);
      }
    } catch (err) {
      if (
        !mountedRef.current ||
        token !== getAuthToken()
      ) {
        return;
      }

      if (!err.response) {
        setFormError(
          "The operation could not be confirmed. Refresh the department records before trying again."
        );

        refreshData();
      } else {
        setFormError(
          getApiErrorMessage(
            err,
            "Unable to complete the operation."
          )
        );
      }
    } finally {
      submitLock.current = false;

      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  // ==================== MODAL TITLES ====================

  const modalTitles = {
    create: "Create Department",
    edit: "Edit Department",
    view: "Department Details",
    "view-loading": "Department Details",
    "view-error": "Department Details",
    members: "Department Members",
    enroll: "Enroll Member",
    leader: "Department Leadership",
    remove: "Remove Department Member",
    transfer: "Transfer Department Member",
    status: selectedDepartment?.is_active
      ? "Deactivate Department"
      : "Activate Department",
  };

  const modalDescriptions = {
    create: "Register a new church department or ministry.",
    edit: "Update department information.",
    view: "View department information and statistics.",
    members:
      selectedDepartment?.department_name || "",
    enroll: "Select an eligible active church member.",
    leader: "Assign or remove the department leader.",
    remove: "Confirm removal of this enrollment.",
    transfer: "Select a new department for this member.",
    status: "Confirm the department status change.",
  };

  const submitLabels = {
    create: "Create Department",
    edit: "Save Changes",
    leader: form.leader_id
      ? "Save Leader"
      : "Remove Leader",
    enroll: "Enroll Member",
    remove: "Remove Member",
    transfer: "Transfer Member",
    status: selectedDepartment?.is_active
      ? "Deactivate Department"
      : "Activate Department",
  };

  const isMutationModal = [
    "create",
    "edit",
    "leader",
    "enroll",
    "remove",
    "transfer",
    "status",
  ].includes(modal);

  const isDangerAction =
    modal === "remove" ||
    (
      modal === "status" &&
      selectedDepartment?.is_active
    ) ||
    (
      modal === "leader" &&
      !form.leader_id &&
      selectedDepartment?.leader_id
    );

  const pickerField =
    modal === "leader"
      ? "leader_id"
      : modal === "transfer"
        ? "target_department_id"
        : "member_id";

  // ==================== RENDER OPTION PICKER ====================

  const renderOptionPicker = () => (
    <div className="dept-picker">
      <div className="dept-search">
        <Search size={18} />

        <input
          type="search"
          aria-label="Search available options"
          placeholder={
            modal === "transfer"
              ? "Search departments..."
              : "Search church members..."
          }
          value={optionSearch}
          maxLength={150}
          disabled={submitting}
          onChange={(event) =>
            setOptionSearch(event.target.value)
          }
        />
      </div>

      {selectedOptionLabel && (
        <div className="dept-picker-selection">
          <CheckCircle2 size={18} />

          <span>
            Selected: {selectedOptionLabel}
          </span>
        </div>
      )}

      {optionsError && (
        <div className="dept-form-error">
          <AlertCircle size={18} />

          <span>{optionsError}</span>

          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            disabled={submitting}
            onClick={() =>
              setMembersRefreshKey(
                (previous) => previous + 1
              )
            }
          >
            Retry
          </button>
        </div>
      )}

      {optionsLoading ? (
        <div className="dept-loading-state">
          <Loader2
            size={25}
            className="dept-spin"
          />

          <span>Loading options...</span>
        </div>
      ) : !optionsError && options.length === 0 ? (
        <div className="dept-empty-state">
          <Users size={32} />

          <h3>No options on this page</h3>

          <p>
            Try another search or browse the
            remaining pages.
          </p>
        </div>
      ) : (
        <div className="dept-picker-list">
          {options.map((option) => {
            const id = String(
              modal === "transfer"
                ? option.id
                : option.member_id || option.id
            );

            const selected =
              form[pickerField] === id;

            const name =
              modal === "transfer"
                ? option.department_name
                : memberName(option);

            return (
              <button
                type="button"
                key={id}
                aria-pressed={selected}
                disabled={submitting}
                className={`dept-picker-option ${
                  selected
                    ? "dept-picker-option-selected"
                    : ""
                }`}
                onClick={() =>
                  selectOption(option)
                }
              >
                <div className="dept-avatar">
                  {getInitials(name)}
                </div>

                <div className="dept-picker-option-text">
                  <strong>{name}</strong>

                  <small>
                    {modal === "transfer"
                      ? `${formatNumber(
                          option.total_members
                        )} members`
                      : option.membership_number ||
                        "Church member"}
                  </small>
                </div>

                {selected && (
                  <CheckCircle2 size={20} />
                )}
              </button>
            );
          })}
        </div>
      )}

      {!optionsError && (
        <Pagination
          pagination={optionPagination}
          loading={optionsLoading || submitting}
          onPageChange={setOptionPage}
        />
      )}
    </div>
  );

  // ==================== RENDER DEPARTMENT DETAILS ====================

  const renderDetails = () => (
    <>
      <div className="dept-detail-heading">
        <div className="dept-avatar dept-avatar-large">
          {getInitials(
            selectedDepartment.department_name
          )}
        </div>

        <div>
          <h3>
            {selectedDepartment.department_name}
          </h3>

          <StatusBadge
            active={selectedDepartment.is_active}
          />
        </div>
      </div>

      <div className="dept-detail-grid">
        <div>
          <span>Department Leader</span>

          <strong>
            {selectedDepartment.leader_name ||
              "Not assigned"}
          </strong>
        </div>

        <div>
          <span>Leader Membership Number</span>

          <strong>
            {selectedDepartment.leader_membership_number ||
              "—"}
          </strong>
        </div>

        <div>
          <span>Total Members</span>

          <strong>
            {formatNumber(
              selectedDepartment.total_members
            )}
          </strong>
        </div>

        <div>
          <span>Active Members</span>

          <strong>
            {formatNumber(
              selectedDepartment.active_members
            )}
          </strong>
        </div>

        <div>
          <span>Created Date</span>

          <strong>
            {formatDate(
              selectedDepartment.created_at
            )}
          </strong>
        </div>

        <div>
          <span>Last Updated</span>

          <strong>
            {formatDate(
              selectedDepartment.updated_at
            )}
          </strong>
        </div>
      </div>

      <div className="dept-description">
        <h4>Description</h4>

        <p>
          {selectedDepartment.description ||
            "No description provided."}
        </p>
      </div>

      {selectedDepartment.leader_id &&
        selectedDepartment.leader_membership_status !==
          "active" && (
          <div className="dept-modal-warning">
            <AlertCircle size={20} />

            <p>
              The current leader is not an active
              church member. Review the leadership
              assignment.
            </p>
          </div>
        )}
    </>
  );

  // ==================== RENDER MEMBERS DIRECTORY ====================

  const renderMembers = () => (
    <>
      <div className="dept-members-summary">
        <div>
          <span>Total Members</span>

          <strong>
            {formatNumber(
              selectedDepartment?.total_members
            )}
          </strong>
        </div>

        <div>
          <span>Active Members</span>

          <strong>
            {formatNumber(
              selectedDepartment?.active_members
            )}
          </strong>
        </div>

        <div>
          <span>Department Leader</span>

          <strong>
            {selectedDepartment?.leader_name ||
              "Not assigned"}
          </strong>
        </div>
      </div>

      <div className="dept-members-toolbar">
        <div className="dept-search">
          <Search size={18} />

          <input
            type="search"
            aria-label="Search department members"
            placeholder="Search members..."
            maxLength={150}
            value={memberSearch}
            onChange={(event) =>
              setMemberSearch(event.target.value)
            }
          />
        </div>

        <select
          aria-label="Filter member status"
          value={memberStatusFilter}
          onChange={(event) => {
            setMemberStatusFilter(
              event.target.value
            );

            setMemberPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="transferred">
            Transferred
          </option>
        </select>

        {canManageMembers && (
          <button
            type="button"
            className="dept-btn dept-btn-primary"
            disabled={
              !selectedDepartment?.is_active
            }
            onClick={() =>
              openModal(
                "enroll",
                selectedDepartment
              )
            }
          >
            <UserPlus size={17} />
            Enroll Member
          </button>
        )}
      </div>

      {!selectedDepartment?.is_active && (
        <div className="dept-modal-notice">
          <Info size={19} />

          <p>
            This department is inactive. New
            enrollments are disabled.
          </p>
        </div>
      )}

      {membersError && (
        <div className="dept-form-error">
          <AlertCircle size={18} />

          <span>{membersError}</span>

          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            onClick={() =>
              setMembersRefreshKey(
                (previous) => previous + 1
              )
            }
          >
            Retry
          </button>
        </div>
      )}

      {membersLoading ? (
        <div className="dept-loading-state">
          <Loader2
            size={30}
            className="dept-spin"
          />

          <p>Loading department members...</p>
        </div>
      ) : !membersError &&
        departmentMembers.length === 0 ? (
        <div className="dept-empty-state">
          <Users size={40} />

          <h3>No members found</h3>

          <p>
            No enrollments match the current
            selection.
          </p>
        </div>
      ) : (
        <div className="dept-table-wrapper">
          <table className="dept-table dept-members-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Position</th>

                {canManageMembers && (
                  <th>Actions</th>
                )}
              </tr>
            </thead>

            <tbody>
              {departmentMembers.map((member) => (
                <tr key={member.enrollment_id}>
                  <td>
                    <div className="dept-identity">
                      <div className="dept-avatar">
                        {getInitials(
                          memberName(member)
                        )}
                      </div>

                      <div className="dept-identity-text">
                        <strong>
                          {memberName(member)}
                        </strong>

                        <small>
                          {member.membership_number}
                        </small>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span
                      className={`dept-status-badge ${
                        member.membership_status ===
                        "active"
                          ? "dept-status-active"
                          : "dept-status-inactive"
                      }`}
                    >
                      {member.membership_status}
                    </span>
                  </td>

                  <td>
                    {formatDate(member.joined_at)}
                  </td>

                  <td>
                    {member.is_leader ? (
                      <span className="dept-leader-badge">
                        <Crown size={15} />
                        Leader
                      </span>
                    ) : (
                      <span>Member</span>
                    )}
                  </td>

                  {canManageMembers && (
                    <td>
                      <div className="dept-row-actions">
                        <ActionButton
                          icon={ArrowRightLeft}
                          label="Transfer member"
                          color="transfer"
                          disabled={
                            member.is_leader ||
                            member.membership_status !==
                              "active"
                          }
                          onClick={() =>
                            openModal(
                              "transfer",
                              selectedDepartment,
                              member
                            )
                          }
                        />

                        <ActionButton
                          icon={UserMinus}
                          label="Remove member"
                          color="danger"
                          disabled={member.is_leader}
                          onClick={() =>
                            openModal(
                              "remove",
                              selectedDepartment,
                              member
                            )
                          }
                        />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!membersError && (
        <Pagination
          pagination={memberPagination}
          loading={membersLoading}
          onPageChange={setMemberPage}
        />
      )}
    </>
  );

  // ==================== RENDER MUTATION FORMS ====================

  const renderMutationForm = () => (
    <>
      {selectedDepartment && (
        <div className="dept-selected-department">
          <div className="dept-avatar">
            {getInitials(
              selectedDepartment.department_name
            )}
          </div>

          <div>
            <strong>
              {selectedDepartment.department_name}
            </strong>

            <small>
              {selectedDepartment.is_active
                ? "Active department"
                : "Inactive department"}
            </small>
          </div>
        </div>
      )}

      {(modal === "create" ||
        modal === "edit") && (
        <>
          <div className="dept-form-group">
            <label htmlFor="dept-name">
              Department Name *
            </label>

            <input
              id="dept-name"
              type="text"
              required
              maxLength={120}
              disabled={submitting}
              value={form.department_name}
              placeholder="e.g. Youth Ministry"
              onChange={(event) =>
                updateForm(
                  "department_name",
                  event.target.value
                )
              }
            />

            <small className="dept-field-hint">
              {form.department_name.length}/120
              characters
            </small>
          </div>

          <div className="dept-form-group">
            <label htmlFor="dept-description">
              Description
            </label>

            <textarea
              id="dept-description"
              rows={5}
              maxLength={5000}
              disabled={submitting}
              value={form.description}
              placeholder="Describe the department's responsibilities..."
              onChange={(event) =>
                updateForm(
                  "description",
                  event.target.value
                )
              }
            />

            <small className="dept-field-hint">
              {form.description.length}/5000
              characters
            </small>
          </div>

          {modal === "create" && (
            <div className="dept-modal-notice">
              <Info size={20} />

              <p>
                New departments are created as
                active. Enroll church members before
                assigning a department leader.
              </p>
            </div>
          )}
        </>
      )}

      {modal === "enroll" && (
        <>
          <div className="dept-modal-notice">
            <Info size={20} />

            <p>
              Only active church members who are
              not already enrolled in this
              department are eligible.
            </p>
          </div>

          {renderOptionPicker()}
        </>
      )}

      {modal === "leader" && (
        <>
          <div className="dept-current-leader">
            <span>Current Department Leader</span>

            <strong>
              {selectedDepartment?.leader_name ||
                "Not assigned"}
            </strong>
          </div>

          <div className="dept-modal-notice">
            <ShieldCheck size={20} />

            <p>
              A department leader must be an
              active church member enrolled in
              this department.
            </p>
          </div>

          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            disabled={submitting}
            onClick={() => {
              updateForm("leader_id", "");

              setSelectedOptionLabel("");
            }}
          >
            <UserMinus size={17} />
            Select No Leader
          </button>

          {selectedDepartment?.is_active ? (
            renderOptionPicker()
          ) : (
            <div className="dept-modal-warning">
              <AlertCircle size={20} />

              <p>
                New leadership assignments are
                disabled for inactive departments.
                You may remove the current leader.
              </p>
            </div>
          )}
        </>
      )}

      {(modal === "remove" ||
        modal === "transfer") && (
        <div className="dept-selected-member">
          <div className="dept-avatar">
            {getInitials(
              memberName(selectedMember)
            )}
          </div>

          <div>
            <strong>
              {memberName(selectedMember)}
            </strong>

            <small>
              {selectedMember?.membership_number}
            </small>
          </div>
        </div>
      )}

      {modal === "remove" && (
        <div className="dept-modal-warning">
          <AlertCircle size={22} />

          <div>
            <strong>Confirm member removal</strong>

            <p>
              This member will be removed from
              the selected department. Their church
              membership record and enrollments in
              other departments will not be deleted.
            </p>
          </div>
        </div>
      )}

      {modal === "transfer" && (
        <>
          <div className="dept-modal-notice">
            <ArrowRightLeft size={21} />

            <p>
              The member will leave this department
              and join the selected target
              department. Other department
              enrollments will remain unchanged.
            </p>
          </div>

          <h4 className="dept-picker-title">
            Select Target Department
          </h4>

          {renderOptionPicker()}

          <small className="dept-field-hint">
            The target department must be active.
            The server will reject duplicate
            enrollments.
          </small>
        </>
      )}

      {modal === "status" && (
        <div
          className={
            selectedDepartment?.is_active
              ? "dept-modal-warning"
              : "dept-modal-notice"
          }
        >
          <Power size={22} />

          <div>
            <strong>
              {selectedDepartment?.is_active
                ? "Confirm department deactivation"
                : "Confirm department activation"}
            </strong>

            <p>
              {selectedDepartment?.is_active
                ? "The department will become inactive and will no longer accept new enrollments. Existing members and leadership records will be preserved."
                : "The department will become active and eligible to receive new members. Any existing leader must satisfy the leadership eligibility rules."}
            </p>
          </div>
        </div>
      )}
    </>
  );

  // ==================== ACCESS CONTROL ====================

  if (!canView) {
    return (
      <div className="dept-access-denied">
        <ShieldCheck size={48} />

        <h2>Access Denied</h2>

        <p>
          You do not have permission to access
          Departments Management.
        </p>
      </div>
    );
  }

  // =====================================================
  // MAIN PAGE
  // =====================================================

  return (
    <div className="departments-page">
      {/* ==================== HEADER ==================== */}

      <div className="dept-page-header">
        <div className="dept-heading">
          <div className="dept-heading-icon">
            <Network size={28} />
          </div>

          <div>
            <h1>Departments & Ministries</h1>

            <p>
              Manage church departments,
              leadership and member enrollments.
            </p>
          </div>
        </div>

        <div className="dept-header-actions">
          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            disabled={loading || summaryLoading}
            onClick={refreshData}
          >
            <RefreshCw
              size={17}
              className={
                loading || summaryLoading
                  ? "dept-spin"
                  : ""
              }
            />

            Refresh
          </button>

          {canManage && (
            <button
              type="button"
              className="dept-btn dept-btn-primary"
              onClick={() => openModal("create")}
            >
              <Plus size={19} />
              Add Department
            </button>
          )}
        </div>
      </div>

      {/* ==================== NOTIFICATION ==================== */}

      {notification && (
        <div
          role={
            notification.type === "error"
              ? "alert"
              : "status"
          }
          className={`dept-notification dept-notification-${notification.type}`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 size={21} />
          ) : (
            <AlertCircle size={21} />
          )}

          <span>{notification.message}</span>

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotification(null)}
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* ==================== SUMMARY ERROR ==================== */}

      {summaryError && (
        <div
          className="dept-error-banner"
          role="alert"
        >
          <AlertCircle size={20} />

          <span>{summaryError}</span>

          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            onClick={refreshData}
          >
            Retry
          </button>
        </div>
      )}

      {/* ==================== STATISTICS ==================== */}

      <div className="dept-stats-grid">
        <StatCard
          label="Total Departments"
          value={summary.total_departments}
          icon={Network}
          color="primary"
          loading={summaryLoading || !!summaryError}
        />

        <StatCard
          label="Active Departments"
          value={summary.active_departments}
          icon={CheckCircle2}
          color="success"
          loading={summaryLoading || !!summaryError}
        />

        <StatCard
          label="Inactive Departments"
          value={summary.inactive_departments}
          icon={XCircle}
          color="danger"
          loading={summaryLoading || !!summaryError}
        />

        <StatCard
          label="Departments With Leaders"
          value={summary.departments_with_leaders}
          icon={ShieldCheck}
          color="purple"
          loading={summaryLoading || !!summaryError}
        />

        <StatCard
          label="Enrolled Members"
          value={summary.enrolled_members}
          icon={Users}
          color="info"
          loading={summaryLoading || !!summaryError}
        />

        <StatCard
          label="Unassigned Active Members"
          value={summary.unassigned_members}
          icon={UserRound}
          color="warning"
          loading={summaryLoading || !!summaryError}
        />
      </div>

      {/* ==================== ADDITIONAL SUMMARY ==================== */}

      <div className="dept-extra-summary">
        <div>
          <span>Total Enrollments</span>

          <strong>
            {summaryLoading || summaryError
              ? "—"
              : formatNumber(
                  summary.total_enrollments
                )}
          </strong>
        </div>

        <div>
          <span>Active Enrollments</span>

          <strong>
            {summaryLoading || summaryError
              ? "—"
              : formatNumber(
                  summary.active_enrollments
                )}
          </strong>
        </div>

        <div>
          <span>Active Enrolled Members</span>

          <strong>
            {summaryLoading || summaryError
              ? "—"
              : formatNumber(
                  summary.active_enrolled_members
                )}
          </strong>
        </div>

        <div>
          <span>Departments Without Leaders</span>

          <strong>
            {summaryLoading || summaryError
              ? "—"
              : formatNumber(
                  summary.departments_without_leaders
                )}
          </strong>
        </div>
      </div>

      {/* ==================== DEPARTMENT DIRECTORY ==================== */}

      <section className="dept-directory">
        <div className="dept-section-header">
          <div>
            <h2>Department Directory</h2>

            <p>
              View and manage church departments
              and ministries.
            </p>
          </div>

          <span className="dept-record-count">
            {loading || error
              ? "—"
              : formatNumber(pagination.total)}
            {" "}departments
          </span>
        </div>

        {/* ==================== FILTERS ==================== */}

        <div className="dept-filters">
          <div className="dept-search">
            <Search size={19} />

            <input
              type="search"
              aria-label="Search departments"
              placeholder="Search name, description or leader..."
              value={search}
              maxLength={150}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <select
            aria-label="Department status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>

          <select
            aria-label="Department leadership"
            value={leaderFilter}
            onChange={(event) => {
              setLeaderFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All Leadership</option>
            <option value="true">With Leader</option>
            <option value="false">
              Without Leader
            </option>
          </select>

          <button
            type="button"
            className="dept-btn dept-btn-secondary"
            onClick={clearFilters}
          >
            <Filter size={17} />
            Clear Filters
          </button>
        </div>

        {/* ==================== ERROR STATE ==================== */}

        {error && (
          <div
            className="dept-error-banner"
            role="alert"
          >
            <AlertCircle size={20} />

            <span>{error}</span>

            <button
              type="button"
              className="dept-btn dept-btn-secondary"
              onClick={refreshData}
            >
              Retry
            </button>
          </div>
        )}

        {/* ==================== DEPARTMENTS TABLE ==================== */}

        {loading ? (
          <div className="dept-loading-state">
            <Loader2
              size={34}
              className="dept-spin"
            />

            <h3>Loading departments...</h3>

            <p>Please wait.</p>
          </div>
        ) : !error && departments.length === 0 ? (
          <div className="dept-empty-state">
            <Network size={48} />

            <h3>No departments found</h3>

            <p>
              {search || statusFilter || leaderFilter
                ? "No departments match your filters."
                : "No departments have been registered yet."}
            </p>

            {canManage &&
              !search &&
              !statusFilter &&
              !leaderFilter && (
                <button
                  type="button"
                  className="dept-btn dept-btn-primary"
                  onClick={() =>
                    openModal("create")
                  }
                >
                  <Plus size={18} />
                  Create Department
                </button>
              )}
          </div>
        ) : !error && (
          <div className="dept-table-wrapper">
            <table className="dept-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Leader</th>
                  <th>Members</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {departments.map((department) => (
                  <tr key={department.id}>
                    <td>
                      <div className="dept-identity">
                        <div className="dept-avatar">
                          {getInitials(
                            department.department_name
                          )}
                        </div>

                        <div className="dept-identity-text">
                          <strong>
                            {department.department_name}
                          </strong>

                          <small
                            title={
                              department.description ||
                              ""
                            }
                          >
                            {department.description ||
                              "No description"}
                          </small>
                        </div>
                      </div>
                    </td>

                    <td>
                      {department.leader_name ? (
                        <div className="dept-leader-info">
                          <strong>
                            {department.leader_name}
                          </strong>

                          <small>
                            {department.leader_membership_number}
                          </small>

                          {department.leader_membership_status !==
                            "active" && (
                            <small className="dept-text-warning">
                              Ineligible leader
                            </small>
                          )}
                        </div>
                      ) : (
                        <span className="dept-unassigned">
                          Not assigned
                        </span>
                      )}
                    </td>

                    <td>
                      <div className="dept-member-count">
                        <Users size={17} />

                        <div>
                          <strong>
                            {formatNumber(
                              department.total_members
                            )}
                          </strong>

                          <small>
                            {formatNumber(
                              department.active_members
                            )} active
                          </small>
                        </div>
                      </div>
                    </td>

                    <td>
                      <StatusBadge
                        active={department.is_active}
                      />
                    </td>

                    <td>
                      {formatDate(
                        department.created_at
                      )}
                    </td>

                    <td>
                      <div className="dept-row-actions">
                        <ActionButton
                          icon={Eye}
                          label="View department"
                          color="view"
                          onClick={() =>
                            openDepartmentDetails(
                              department
                            )
                          }
                        />

                        <ActionButton
                          icon={Users}
                          label="View department members"
                          color="members"
                          onClick={() =>
                            openModal(
                              "members",
                              department
                            )
                          }
                        />

                        {canManage && (
                          <>
                            <ActionButton
                              icon={Pencil}
                              label="Edit department"
                              color="edit"
                              onClick={() =>
                                openModal(
                                  "edit",
                                  department
                                )
                              }
                            />

                            <ActionButton
                              icon={Crown}
                              label="Manage department leader"
                              color="leader"
                              onClick={() =>
                                openModal(
                                  "leader",
                                  department
                                )
                              }
                            />
                          </>
                        )}

                        {canManageMembers && (
                          <ActionButton
                            icon={UserPlus}
                            label="Enroll department member"
                            color="success"
                            disabled={
                              !department.is_active
                            }
                            onClick={() =>
                              openModal(
                                "enroll",
                                department
                              )
                            }
                          />
                        )}

                        {isAdmin && (
                          <ActionButton
                            icon={Power}
                            label={
                              department.is_active
                                ? "Deactivate department"
                                : "Activate department"
                            }
                            color={
                              department.is_active
                                ? "danger"
                                : "success"
                            }
                            onClick={() =>
                              openModal(
                                "status",
                                department
                              )
                            }
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ==================== PAGINATION ==================== */}

        {!error && (
          <div className="dept-directory-footer">
            <div className="dept-page-size">
              <label htmlFor="dept-page-size">
                Rows per page
              </label>

              <select
                id="dept-page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(
                    Number(event.target.value)
                  );

                  setPage(1);
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <Pagination
              pagination={pagination}
              loading={loading}
              onPageChange={setPage}
            />
          </div>
        )}
      </section>

      {/* ==================== SECURITY NOTE ==================== */}

      <div className="dept-security-note">
        <ShieldCheck size={23} />

        <div>
          <strong>
            Department Management & Data Integrity
          </strong>

          <p>
            Members may belong to multiple
            departments. Department leaders must
            be eligible enrolled members.
            Successful administrative changes
            are recorded in the system audit logs.
          </p>
        </div>
      </div>

      {/* =================================================
          MODAL
      ================================================= */}

      {modal && (
        <div
          className="dept-modal-overlay"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !submitLock.current
            ) {
              closeModal();
            }
          }}
        >
          <div
            ref={modalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dept-modal-title"
            className={`dept-modal ${
              modal === "members"
                ? "dept-modal-wide"
                : ""
            }`}
          >
            <div className="dept-modal-header">
              <div>
                <h2 id="dept-modal-title">
                  {modalTitles[modal]}
                </h2>

                {modalDescriptions[modal] && (
                  <p>
                    {modalDescriptions[modal]}
                  </p>
                )}
              </div>

              <button
                type="button"
                className="dept-modal-close"
                aria-label="Close dialog"
                disabled={submitting}
                onClick={closeModal}
              >
                <X size={23} />
              </button>
            </div>

            {/* ==================== MUTATION MODAL ==================== */}

            {isMutationModal ? (
              <form
                className="dept-modal-form"
                onSubmit={handleSubmit}
              >
                <div className="dept-modal-body">
                  {formError && (
                    <div
                      className="dept-form-error"
                      role="alert"
                    >
                      <AlertCircle size={19} />

                      <span>{formError}</span>
                    </div>
                  )}

                  {renderMutationForm()}
                </div>

                <div className="dept-modal-footer">
                  <button
                    type="button"
                    className="dept-btn dept-btn-secondary"
                    disabled={submitting}
                    onClick={
                      ["enroll", "remove", "transfer"]
                        .includes(modal)
                        ? returnToMembers
                        : closeModal
                    }
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className={`dept-btn ${
                      isDangerAction
                        ? "dept-btn-danger"
                        : "dept-btn-primary"
                    }`}
                    disabled={
                      submitting ||
                      (
                        modal === "enroll" &&
                        !form.member_id
                      ) ||
                      (
                        modal === "transfer" &&
                        !form.target_department_id
                      ) ||
                      (
                        modal === "leader" &&
                        !selectedDepartment?.is_active &&
                        Boolean(form.leader_id)
                      )
                    }
                  >
                    {submitting ? (
                      <>
                        <Loader2
                          size={18}
                          className="dept-spin"
                        />

                        Processing...
                      </>
                    ) : (
                      submitLabels[modal]
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* ==================== READ-ONLY MODAL ==================== */}

                <div className="dept-modal-body">
                  {modal === "view-loading" && (
                    <div className="dept-loading-state">
                      <Loader2
                        size={30}
                        className="dept-spin"
                      />

                      <p>
                        Loading department details...
                      </p>
                    </div>
                  )}

                  {modal === "view-error" && (
                    <div
                      className="dept-form-error"
                      role="alert"
                    >
                      <AlertCircle size={20} />

                      <span>{formError}</span>
                    </div>
                  )}

                  {modal === "view" &&
                    selectedDepartment &&
                    renderDetails()}

                  {modal === "members" &&
                    renderMembers()}
                </div>

                <div className="dept-modal-footer">
                  {modal === "view" && (
                    <button
                      type="button"
                      className="dept-btn dept-btn-primary"
                      onClick={() =>
                        openModal(
                          "members",
                          selectedDepartment
                        )
                      }
                    >
                      <Users size={18} />
                      View Members
                    </button>
                  )}

                  {modal === "members" &&
                    canManage && (
                      <button
                        type="button"
                        className="dept-btn dept-btn-secondary"
                        onClick={() =>
                          openModal(
                            "leader",
                            selectedDepartment
                          )
                        }
                      >
                        <Crown size={17} />
                        Manage Leader
                      </button>
                    )}

                  <button
                    type="button"
                    className="dept-btn dept-btn-secondary"
                    onClick={closeModal}
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
