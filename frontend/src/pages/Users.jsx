
import { useEffect, useRef, useState } from "react";

import {
  Users as UsersIcon,
  UserPlus,
  UserCheck,
  UserX,
  ShieldCheck,
  Shield,
  Search,
  RefreshCw,
  Pencil,
  KeyRound,
  Power,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Eye,
  EyeOff,
  LockKeyhole,
  Filter,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
  updateStoredUser,
  endAuthSession,
} from "../api/apiClient";

import "./Users.css";

const ROLES = [
  { value: "admin", label: "Administrator" },
  { value: "pastor", label: "Pastor" },
  { value: "accountant", label: "Accountant" },
  { value: "secretary", label: "Secretary" },
  { value: "worker", label: "Worker" },
];

const ROLE_LABELS = Object.fromEntries(
  ROLES.map((role) => [role.value, role.label])
);

const EMPTY_SUMMARY = {
  total_users: 0,
  active_users: 0,
  inactive_users: 0,
  administrators: 0,
  active_administrators: 0,
  pastors: 0,
  accountants: 0,
  secretaries: 0,
  workers: 0,
  password_change_required: 0,
};

const EMPTY_FORM = {
  full_name: "",
  email: "",
  role: "worker",
  password: "",
  confirm_password: "",
};

const EMPTY_FILTERS = {
  search: "",
  role: "",
  is_active: "",
  must_change_password: "",
};

const EMPTY_PAGINATION = {
  page: 1,
  limit: 10,
  total: 0,
  total_pages: 0,
};

const formatDate = (value) => {
  if (!value) return "Never";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(date);
};

const getInitials = (name = "") => {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("") || "U"
  );
};

const isValidEmail = (email) => {
  return (
    typeof email === "string" &&
    email.length <= 150 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
};

const validatePassword = (password) => {
  if (typeof password !== "string") {
    return "A valid password is required.";
  }

  if (password.length < 8) {
    return "Password must contain at least 8 characters.";
  }

  if (new TextEncoder().encode(password).length > 72) {
    return "Password must not exceed 72 UTF-8 bytes.";
  }

  if (!password.trim()) {
    return "Password cannot contain only whitespace.";
  }

  return "";
};

function PasswordField({
  label,
  name,
  value,
  onChange,
  disabled,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="users-form-group">
      <label htmlFor={`users-${name}`}>
        {label}
      </label>

      <div className="users-password-wrapper">
        <input
          id={`users-${name}`}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete="new-password"
          disabled={disabled}
          placeholder="Enter password"
          required
        />

        <button
          type="button"
          className="users-password-toggle"
          onClick={() => setVisible((previous) => !previous)}
          aria-label={
            visible ? "Hide password" : "Show password"
          }
          disabled={disabled}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  variant = "primary",
}) {
  return (
    <div className={`users-stat-card users-stat-${variant}`}>
      <div className="users-stat-icon">
        <Icon size={23} />
      </div>

      <div className="users-stat-content">
        <span>{label}</span>
        <h3>{Number(value || 0).toLocaleString()}</h3>
      </div>
    </div>
  );
}

export default function Users() {
  const [currentUser, setCurrentUser] = useState(
    () => getStoredUser()
  );

  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [pagination, setPagination] = useState(
    EMPTY_PAGINATION
  );

  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [notification, setNotification] = useState(null);

  const [modal, setModal] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");

  const [refreshKey, setRefreshKey] = useState(0);

  const submitLock = useRef(false);
  const mountedRef = useRef(false);
  const modalRef = useRef(null);
  const previousFocusRef = useRef(null);

  const isAdmin =
    currentUser?.role === "admin" &&
    currentUser?.is_active === true &&
    currentUser?.must_change_password !== true;

  const isOwnAccount = (user) => {
    return (
      user?.id != null &&
      currentUser?.id != null &&
      String(user.id) === String(currentUser.id)
    );
  };

  // Component lifecycle tracking.
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Debounce search requests.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.search.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(timer);
  }, [filters.search]);

  // Automatically dismiss notifications.
  useEffect(() => {
    if (!notification) return;

    const timer = setTimeout(() => {
      setNotification(null);
    }, 6000);

    return () => clearTimeout(timer);
  }, [notification]);

  // Retrieve user accounts.
  useEffect(() => {
    if (!isAdmin) return;

    const controller = new AbortController();
    let active = true;

    const fetchUsers = async () => {
      setLoading(true);
      setError("");

      try {
        const params = {
          page,
          limit: pageSize,
        };

        if (debouncedSearch) {
          params.search = debouncedSearch;
        }

        if (filters.role) {
          params.role = filters.role;
        }

        if (filters.is_active !== "") {
          params.is_active = filters.is_active;
        }

        if (filters.must_change_password !== "") {
          params.must_change_password =
            filters.must_change_password;
        }

        const response = await apiClient.get("/users", {
          params,
          signal: controller.signal,
        });

        if (!active) return;

        const data = response.data;

        if (
          data?.success !== true ||
          !Array.isArray(data.users) ||
          !data.pagination
        ) {
          throw new Error("Invalid user list response.");
        }

        const totalPages = Number(
          data.pagination.total_pages || 0
        );

        if (page > Math.max(1, totalPages)) {
          setPage(Math.max(1, totalPages));
          return;
        }

        setUsers(data.users);
        setPagination(data.pagination);
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          requestError.code === "ERR_CANCELED"
        ) {
          return;
        }

        setUsers([]);
        setPagination(EMPTY_PAGINATION);

        setError(
          getApiErrorMessage(
            requestError,
            "Unable to retrieve user accounts."
          )
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchUsers();

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    isAdmin,
    page,
    pageSize,
    debouncedSearch,
    filters.role,
    filters.is_active,
    filters.must_change_password,
    refreshKey,
  ]);

  // Retrieve account statistics.
  useEffect(() => {
    if (!isAdmin) return;

    const controller = new AbortController();
    let active = true;

    const fetchSummary = async () => {
      setSummaryLoading(true);
      setSummaryError("");

      try {
        const response = await apiClient.get(
          "/users/summary",
          {
            signal: controller.signal,
          }
        );

        if (!active) return;

        if (
          response.data?.success !== true ||
          !response.data.summary
        ) {
          throw new Error("Invalid user summary response.");
        }

        setSummary({
          ...EMPTY_SUMMARY,
          ...response.data.summary,
        });
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          requestError.code === "ERR_CANCELED"
        ) {
          return;
        }

        setSummaryError(
          getApiErrorMessage(
            requestError,
            "Unable to retrieve user statistics."
          )
        );
      } finally {
        if (active) {
          setSummaryLoading(false);
        }
      }
    };

    fetchSummary();

    return () => {
      active = false;
      controller.abort();
    };
  }, [isAdmin, refreshKey]);

  // Modal keyboard navigation and focus management.
  useEffect(() => {
    if (!modal) return;

    previousFocusRef.current = document.activeElement;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    modalRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitLock.current) {
        setModal(null);
        setSelectedUser(null);
        setForm({ ...EMPTY_FORM });
        setFormError("");
        return;
      }

      if (event.key !== "Tab" || !modalRef.current) {
        return;
      }

      const focusable = Array.from(
        modalRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), ' +
            'select:not([disabled]), textarea:not([disabled]), ' +
            'a[href], [tabindex="0"]'
        )
      ).filter((element) => element.getClientRects().length > 0);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === modalRef.current)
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

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;

      document.removeEventListener(
        "keydown",
        handleKeyDown
      );

      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [modal]);

  const refreshData = () => {
    setRefreshKey((previous) => previous + 1);
  };

  const showNotification = (message, type = "success") => {
    setNotification({ message, type });
  };

  const handleFilterChange = (event) => {
    const { name, value } = event.target;

    setFilters((previous) => ({
      ...previous,
      [name]: value,
    }));

    setPage(1);
  };

  const clearFilters = () => {
    setFilters({ ...EMPTY_FILTERS });
    setDebouncedSearch("");
    setPage(1);
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setFormError("");
  };

  const openCreateModal = () => {
    setSelectedUser(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
    setModal("create");
  };

  const openUserModal = (type, user) => {
    if (
      isOwnAccount(user) &&
      ["role", "status", "reset"].includes(type)
    ) {
      showNotification(
        "This operation is not permitted on your own account.",
        "error"
      );

      return;
    }

    setSelectedUser(user);

    setForm({
      ...EMPTY_FORM,
      full_name: user.full_name || "",
      email: user.email || "",
      role: user.role || "worker",
    });

    setFormError("");
    setModal(type);
  };

  const closeModal = () => {
    if (submitLock.current) return;

    setModal(null);
    setSelectedUser(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
  };

  const validateForm = () => {
    if (modal === "create" || modal === "edit") {
      const fullName = form.full_name.trim();
      const email = form.email.trim().toLowerCase();

      if (!fullName || fullName.length > 150) {
        return "Enter a full name between 1 and 150 characters.";
      }

      if (!isValidEmail(email)) {
        return "Enter a valid email address.";
      }
    }

    if (modal === "create" || modal === "role") {
      if (!ROLES.some((role) => role.value === form.role)) {
        return "Select a valid user role.";
      }
    }

    if (modal === "create" || modal === "reset") {
      const passwordError = validatePassword(form.password);

      if (passwordError) {
        return passwordError;
      }

      if (form.password !== form.confirm_password) {
        return "Passwords do not match.";
      }
    }

    if (modal !== "create" && !selectedUser?.id) {
      return "No user account has been selected.";
    }

    if (
      isOwnAccount(selectedUser) &&
      ["role", "status", "reset"].includes(modal)
    ) {
      return "You cannot perform this operation on your own account.";
    }

    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!isAdmin || submitLock.current) return;

    const validationError = validateForm();

    if (validationError) {
      setFormError(validationError);
      return;
    }

    submitLock.current = true;
    setSubmitting(true);
    setFormError("");

    const operation = modal;
    const target = selectedUser;

    try {
      let response;

      switch (operation) {
        case "create":
          response = await apiClient.post("/users", {
            full_name: form.full_name.trim(),
            email: form.email.trim().toLowerCase(),
            password: form.password,
            role: form.role,
          });
          break;

        case "edit":
          response = await apiClient.patch(
            `/users/${target.id}`,
            {
              full_name: form.full_name.trim(),
              email: form.email.trim().toLowerCase(),
            }
          );
          break;

        case "role":
          response = await apiClient.patch(
            `/users/${target.id}/role`,
            {
              role: form.role,
            }
          );
          break;

        case "status":
          response = await apiClient.patch(
            `/users/${target.id}/status`,
            {
              is_active: !target.is_active,
            }
          );
          break;

        case "reset":
          response = await apiClient.patch(
            `/users/${target.id}/reset-password`,
            {
              new_password: form.password,
              confirm_password: form.confirm_password,
            }
          );
          break;

        default:
          throw new Error("Unsupported operation.");
      }

      const data = response.data;

      if (data?.success !== true) {
        throw new Error("The operation was not completed.");
      }

      // A self-email update invalidates the current session.
      if (data.requires_login === true) {
        endAuthSession(
          "Your account information has changed. Please log in again.",
          "SESSION_REVOKED"
        );

        return;
      }

      if (!mountedRef.current) return;

      // Keep the stored profile synchronized after self-editing.
      if (
        operation === "edit" &&
        isOwnAccount(target) &&
        data.user
      ) {
        const updates = {
          full_name: data.user.full_name,
          email: data.user.email,
        };

        updateStoredUser(updates);

        setCurrentUser((previous) => ({
          ...previous,
          ...updates,
        }));
      }

      setModal(null);
      setSelectedUser(null);
      setForm({ ...EMPTY_FORM });

      showNotification(
        data.message || "Operation completed successfully."
      );

      if (operation === "create") {
        setPage(1);
      }

      refreshData();
    } catch (requestError) {
      if (!mountedRef.current) return;

      setFormError(
        getApiErrorMessage(
          requestError,
          "Unable to complete the requested operation."
        )
      );
    } finally {
      submitLock.current = false;

      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  // Retrieve the latest individual account details.
  const handleViewUser = async (user) => {
    if (submitLock.current) return;

    submitLock.current = true;
    setSubmitting(true);
    setSelectedUser(user);
    setFormError("");
    setModal("view");

    try {
      const response = await apiClient.get(
        `/users/${user.id}`
      );

      if (!mountedRef.current) return;

      if (
        response.data?.success !== true ||
        !response.data.user
      ) {
        throw new Error("Invalid user details response.");
      }

      setSelectedUser(response.data.user);
    } catch (requestError) {
      if (!mountedRef.current) return;

      setFormError(
        getApiErrorMessage(
          requestError,
          "Unable to retrieve user details."
        )
      );
    } finally {
      submitLock.current = false;

      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const totalPages = Number(pagination.total_pages || 0);
  const totalUsers = Number(pagination.total || 0);

  const firstRecord =
    totalUsers === 0 ? 0 : (page - 1) * pageSize + 1;

  const lastRecord =
    totalUsers === 0
      ? 0
      : Math.min(page * pageSize, totalUsers);

  const modalTitles = {
    create: "Create User Account",
    edit: "Edit User Information",
    role: "Change User Role",
    status: selectedUser?.is_active
      ? "Deactivate User Account"
      : "Activate User Account",
    reset: "Reset User Password",
    view: "User Account Details",
  };

  const modalDescriptions = {
    create: "Register a new authorized system user.",
    edit: "Update the selected user's account information.",
    role: "Modify the user's system permissions.",
    status: "Manage the user's access to Domeabra.",
    reset: "Set a temporary password for this account.",
    view: "View account information and security status.",
  };

  const submitLabels = {
    create: "Create Account",
    edit: "Save Changes",
    role: "Update Role",
    status: selectedUser?.is_active
      ? "Deactivate Account"
      : "Activate Account",
    reset: "Reset Password",
  };

  if (!isAdmin) {
    return (
      <div className="users-access-denied">
        <Shield size={48} />

        <h2>Access Denied</h2>

        <p>
          Only authorized Administrators can access
          User Management.
        </p>
      </div>
    );
  }

  return (
    <div className="users-page">
      {/* Page header */}
      <div className="users-page-header">
        <div className="users-heading">
          <div className="users-heading-icon">
            <UsersIcon size={28} />
          </div>

          <div>
            <h1>User Management</h1>

            <p>
              Manage system accounts, roles and access
              permissions.
            </p>
          </div>
        </div>

        <div className="users-header-actions">
          <button
            type="button"
            className="users-btn users-btn-secondary"
            onClick={refreshData}
            disabled={loading || summaryLoading || submitting}
          >
            <RefreshCw
              size={17}
              className={
                loading || summaryLoading
                  ? "users-spin"
                  : ""
              }
            />
            Refresh
          </button>

          <button
            type="button"
            className="users-btn users-btn-primary"
            onClick={openCreateModal}
            disabled={submitting}
          >
            <UserPlus size={19} />
            Add User
          </button>
        </div>
      </div>

      {/* Notifications */}
      {notification && (
        <div
          className={`users-notification users-notification-${notification.type}`}
          role={
            notification.type === "error"
              ? "alert"
              : "status"
          }
        >
          {notification.type === "success" ? (
            <CheckCircle2 size={20} />
          ) : (
            <AlertCircle size={20} />
          )}

          <span>{notification.message}</span>

          <button
            type="button"
            onClick={() => setNotification(null)}
            aria-label="Dismiss notification"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Summary statistics */}
      {summaryError ? (
        <div className="users-error-banner" role="alert">
          <AlertCircle size={19} />
          <span>{summaryError}</span>

          <button
            type="button"
            onClick={refreshData}
            className="users-btn users-btn-secondary"
          >
            Retry
          </button>
        </div>
      ) : summaryLoading ? (
        <div className="users-summary-loading" role="status">
          <Loader2 size={20} className="users-spin" />
          Loading account statistics...
        </div>
      ) : (
        <>
          <div className="users-stats-grid">
            <StatCard
              label="Total Users"
              value={summary.total_users}
              icon={UsersIcon}
              variant="primary"
            />

            <StatCard
              label="Active Users"
              value={summary.active_users}
              icon={UserCheck}
              variant="success"
            />

            <StatCard
              label="Inactive Users"
              value={summary.inactive_users}
              icon={UserX}
              variant="danger"
            />

            <StatCard
              label="Administrators"
              value={summary.administrators}
              icon={ShieldCheck}
              variant="purple"
            />

            <StatCard
              label="Active Administrators"
              value={summary.active_administrators}
              icon={Shield}
              variant="info"
            />

            <StatCard
              label="Password Change Required"
              value={summary.password_change_required}
              icon={LockKeyhole}
              variant="warning"
            />
          </div>

          <div className="users-role-summary">
            {ROLES.map((role) => {
              const summaryKeys = {
                admin: "administrators",
                pastor: "pastors",
                accountant: "accountants",
                secretary: "secretaries",
                worker: "workers",
              };

              return (
                <button
                  type="button"
                  key={role.value}
                  className={`users-role-summary-item ${
                    filters.role === role.value
                      ? "users-role-summary-selected"
                      : ""
                  }`}
                  aria-pressed={filters.role === role.value}
                  onClick={() => {
                    setFilters((previous) => ({
                      ...previous,
                      role:
                        previous.role === role.value
                          ? ""
                          : role.value,
                    }));

                    setPage(1);
                  }}
                >
                  <span>{role.label}</span>

                  <strong>
                    {summary[summaryKeys[role.value]] || 0}
                  </strong>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* User directory */}
      <section className="users-directory">
        <div className="users-section-header">
          <div>
            <h2>User Accounts</h2>

            <p>
              View and manage registered system users.
            </p>
          </div>

          <span className="users-record-count">
            {totalUsers} matching accounts
          </span>
        </div>

        {/* Search and filters */}
        <div className="users-filters">
          <div className="users-search">
            <Search size={19} />

            <input
              type="search"
              name="search"
              placeholder="Search name or email..."
              aria-label="Search users by name or email"
              value={filters.search}
              onChange={handleFilterChange}
              maxLength={150}
            />
          </div>

          <select
            name="role"
            aria-label="Filter by role"
            value={filters.role}
            onChange={handleFilterChange}
          >
            <option value="">All Roles</option>

            {ROLES.map((role) => (
              <option
                key={role.value}
                value={role.value}
              >
                {role.label}
              </option>
            ))}
          </select>

          <select
            name="is_active"
            aria-label="Filter by account status"
            value={filters.is_active}
            onChange={handleFilterChange}
          >
            <option value="">All Statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>

          <select
            name="must_change_password"
            aria-label="Filter by password change requirement"
            value={filters.must_change_password}
            onChange={handleFilterChange}
          >
            <option value="">All Password States</option>
            <option value="true">Change Required</option>
            <option value="false">No Change Required</option>
          </select>

          <button
            type="button"
            className="users-btn users-btn-secondary"
            onClick={clearFilters}
          >
            <Filter size={17} />
            Clear
          </button>
        </div>

        {/* Account table */}
        {loading ? (
          <div className="users-loading-state" role="status">
            <Loader2 size={32} className="users-spin" />
            <p>Loading user accounts...</p>
          </div>
        ) : error ? (
          <div className="users-empty-state" role="alert">
            <AlertCircle size={40} />

            <h3>Unable to Load Users</h3>

            <p>{error}</p>

            <button
              type="button"
              className="users-btn users-btn-primary"
              onClick={refreshData}
            >
              <RefreshCw size={17} />
              Try Again
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="users-empty-state">
            <UsersIcon size={45} />

            <h3>No User Accounts Found</h3>

            <p>
              Try changing your search or filter criteria.
            </p>

            <button
              type="button"
              className="users-btn users-btn-secondary"
              onClick={clearFilters}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="users-table-wrapper">
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Password</th>
                  <th scope="col">Last Login</th>
                  <th scope="col">Created</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>

              <tbody>
                {users.map((user) => {
                  const ownAccount = isOwnAccount(user);

                  const protectedAdmin =
                    user.role === "admin" &&
                    user.is_active &&
                    !summaryLoading &&
                    !summaryError &&
                    Number(summary.active_administrators) <= 1;

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="users-identity">
                          <div
                            className={`users-avatar users-avatar-${user.role}`}
                          >
                            {getInitials(user.full_name)}
                          </div>

                          <div className="users-identity-text">
                            <strong>
                              {user.full_name}
                            </strong>

                            {ownAccount && (
                              <span className="users-you-label">
                                You
                              </span>
                            )}

                            <small>{user.email}</small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`users-role-badge users-role-${user.role}`}
                        >
                          {ROLE_LABELS[user.role] ||
                            user.role}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`users-status-badge ${
                            user.is_active
                              ? "users-status-active"
                              : "users-status-inactive"
                          }`}
                        >
                          <span className="users-status-dot" />

                          {user.is_active
                            ? "Active"
                            : "Inactive"}
                        </span>
                      </td>

                      <td>
                        {user.must_change_password ? (
                          <span className="users-password-required">
                            <LockKeyhole size={14} />
                            Change Required
                          </span>
                        ) : (
                          <span className="users-password-normal">
                            <CheckCircle2 size={14} />
                            Normal
                          </span>
                        )}
                      </td>

                      <td>
                        {formatDate(user.last_login_at)}
                      </td>

                      <td>
                        {formatDate(user.created_at)}
                      </td>

                      <td>
                        <div className="users-row-actions">
                          <button
                            type="button"
                            className="users-action-btn users-action-view"
                            title="View account"
                            aria-label={`View ${user.full_name}`}
                            onClick={() => handleViewUser(user)}
                            disabled={submitting}
                          >
                            <Eye size={17} />
                          </button>

                          <button
                            type="button"
                            className="users-action-btn users-action-edit"
                            title="Edit information"
                            aria-label={`Edit ${user.full_name}`}
                            onClick={() =>
                              openUserModal("edit", user)
                            }
                            disabled={submitting}
                          >
                            <Pencil size={16} />
                          </button>

                          <button
                            type="button"
                            className="users-action-btn users-action-role"
                            title={
                              ownAccount
                                ? "You cannot change your own role"
                                : protectedAdmin
                                  ? "Last active Administrator is protected"
                                  : "Change role"
                            }
                            aria-label={`Change role for ${user.full_name}`}
                            onClick={() =>
                              openUserModal("role", user)
                            }
                            disabled={
                              submitting ||
                              ownAccount ||
                              protectedAdmin
                            }
                          >
                            <Shield size={17} />
                          </button>

                          <button
                            type="button"
                            className="users-action-btn users-action-password"
                            title={
                              ownAccount
                                ? "Change your password in Settings"
                                : "Reset password"
                            }
                            aria-label={`Reset password for ${user.full_name}`}
                            onClick={() =>
                              openUserModal("reset", user)
                            }
                            disabled={
                              submitting || ownAccount
                            }
                          >
                            <KeyRound size={17} />
                          </button>

                          <button
                            type="button"
                            className={`users-action-btn ${
                              user.is_active
                                ? "users-action-deactivate"
                                : "users-action-activate"
                            }`}
                            title={
                              ownAccount
                                ? "You cannot deactivate your own account"
                                : protectedAdmin
                                  ? "Last active Administrator is protected"
                                  : user.is_active
                                    ? "Deactivate account"
                                    : "Activate account"
                            }
                            aria-label={`${
                              user.is_active
                                ? "Deactivate"
                                : "Activate"
                            } ${user.full_name}`}
                            onClick={() =>
                              openUserModal("status", user)
                            }
                            disabled={
                              submitting ||
                              ownAccount ||
                              protectedAdmin
                            }
                          >
                            <Power size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!error && (
          <div className="users-pagination">
            <div className="users-pagination-info">
              <span>
                Showing {firstRecord}–{lastRecord} of{" "}
                {totalUsers} accounts
              </span>

              <select
                value={pageSize}
                aria-label="Accounts per page"
                disabled={loading}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                <option value={10}>10 per page</option>
                <option value={20}>20 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
            </div>

            <div className="users-pagination-controls">
              <button
                type="button"
                className="users-pagination-btn"
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage((previous) =>
                    Math.max(1, previous - 1)
                  )
                }
              >
                <ChevronLeft size={18} />
                Previous
              </button>

              <span className="users-page-number">
                Page {page} of {Math.max(1, totalPages)}
              </span>

              <button
                type="button"
                className="users-pagination-btn"
                disabled={
                  page >= totalPages || loading
                }
                onClick={() =>
                  setPage((previous) => previous + 1)
                }
              >
                Next
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Security information */}
      <div className="users-security-note">
        <ShieldCheck size={21} />

        <div>
          <strong>Account Security</strong>

          <p>
            Role changes, email changes, password resets
            and account status changes invalidate existing
            authentication sessions. Administrative changes
            are recorded in the audit logs.
          </p>
        </div>
      </div>

      {/* Modal */}
      {modal && (
        <div
          className="users-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >
          <div
            ref={modalRef}
            className="users-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="users-modal-title"
            aria-describedby="users-modal-description"
            tabIndex={-1}
          >
            <div className="users-modal-header">
              <div>
                <h2 id="users-modal-title">
                  {modalTitles[modal]}
                </h2>

                <p id="users-modal-description">
                  {modalDescriptions[modal]}
                </p>
              </div>

              <button
                type="button"
                className="users-modal-close"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close dialog"
              >
                <X size={23} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="users-modal-body">
                {formError && (
                  <div
                    className="users-form-error"
                    role="alert"
                  >
                    <AlertCircle size={18} />
                    <span>{formError}</span>
                  </div>
                )}

                {selectedUser && modal !== "edit" && (
                  <div className="users-selected-account">
                    <div className="users-avatar">
                      {getInitials(selectedUser.full_name)}
                    </div>

                    <div>
                      <strong>
                        {selectedUser.full_name}
                      </strong>

                      <small>
                        {selectedUser.email}
                      </small>
                    </div>
                  </div>
                )}

                {/* Create and edit account fields */}
                {(modal === "create" ||
                  modal === "edit") && (
                  <>
                    <div className="users-form-group">
                      <label htmlFor="users-full-name">
                        Full Name
                      </label>

                      <input
                        id="users-full-name"
                        name="full_name"
                        type="text"
                        value={form.full_name}
                        onChange={handleFormChange}
                        maxLength={150}
                        placeholder="Enter full name"
                        autoComplete="name"
                        disabled={submitting}
                        required
                      />
                    </div>

                    <div className="users-form-group">
                      <label htmlFor="users-email">
                        Email Address
                      </label>

                      <input
                        id="users-email"
                        name="email"
                        type="email"
                        value={form.email}
                        onChange={handleFormChange}
                        maxLength={150}
                        placeholder="user@example.com"
                        autoComplete="off"
                        disabled={submitting}
                        required
                      />
                    </div>
                  </>
                )}

                {/* Role selection */}
                {(modal === "create" ||
                  modal === "role") && (
                  <div className="users-form-group">
                    <label htmlFor="users-role">
                      User Role
                    </label>

                    <select
                      id="users-role"
                      name="role"
                      value={form.role}
                      onChange={handleFormChange}
                      disabled={submitting}
                      required
                    >
                      {ROLES.map((role) => (
                        <option
                          key={role.value}
                          value={role.value}
                        >
                          {role.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Password fields */}
                {(modal === "create" ||
                  modal === "reset") && (
                  <>
                    <PasswordField
                      label="Temporary Password"
                      name="password"
                      value={form.password}
                      onChange={handleFormChange}
                      disabled={submitting}
                    />

                    <PasswordField
                      label="Confirm Password"
                      name="confirm_password"
                      value={form.confirm_password}
                      onChange={handleFormChange}
                      disabled={submitting}
                    />

                    <p className="users-field-hint">
                      Use at least 8 characters and no more
                      than 72 UTF-8 bytes. A unique,
                      randomly generated password is
                      recommended.
                    </p>

                    <div className="users-modal-notice">
                      <LockKeyhole size={20} />

                      <p>
                        The user must change this temporary
                        password before accessing the system.
                      </p>
                    </div>
                  </>
                )}

                {/* Administrator role warning */}
                {(modal === "create" ||
                  modal === "role") &&
                  form.role === "admin" && (
                    <div className="users-modal-warning">
                      <ShieldCheck size={20} />

                      <p>
                        Administrator accounts have extensive
                        access to system management and
                        confidential records. Assign this
                        role only to trusted personnel.
                      </p>
                    </div>
                  )}

                {/* Email change warning */}
                {modal === "edit" &&
                  form.email.trim().toLowerCase() !==
                    selectedUser?.email
                      ?.trim()
                      .toLowerCase() && (
                    <div className="users-modal-warning">
                      <AlertCircle size={20} />

                      <p>
                        Changing the email address will
                        invalidate existing sessions.

                        {isOwnAccount(selectedUser) &&
                          " You will need to log in again."}
                      </p>
                    </div>
                  )}

                {/* Role change confirmation */}
                {modal === "role" && (
                  <>
                    <div className="users-current-role">
                      <span>Current role:</span>

                      <strong>
                        {ROLE_LABELS[selectedUser?.role] ||
                          selectedUser?.role}
                      </strong>
                    </div>

                    <div className="users-modal-warning">
                      <AlertCircle size={20} />

                      <p>
                        Changing this user's role will revoke
                        their existing sessions. They must
                        log in again to receive their new
                        permissions.
                      </p>
                    </div>
                  </>
                )}

                {/* Account status confirmation */}
                {modal === "status" && (
                  <div
                    className={
                      selectedUser?.is_active
                        ? "users-modal-warning"
                        : "users-modal-notice"
                    }
                  >
                    {selectedUser?.is_active ? (
                      <UserX size={23} />
                    ) : (
                      <UserCheck size={23} />
                    )}

                    <div>
                      <strong>
                        {selectedUser?.is_active
                          ? "Confirm account deactivation"
                          : "Confirm account activation"}
                      </strong>

                      <p>
                        {selectedUser?.is_active
                          ? "This user will lose access to Domeabra immediately. Existing sessions will be invalidated, but their account and audit history will be preserved."
                          : "This user will be permitted to log in again. Previously revoked sessions will remain invalid."}
                      </p>
                    </div>
                  </div>
                )}

                {/* Password reset warning */}
                {modal === "reset" && (
                  <div className="users-modal-warning">
                    <AlertCircle size={20} />

                    <p>
                      The existing password and authentication
                      sessions will become invalid. Share the
                      temporary password securely with the
                      intended user.
                    </p>
                  </div>
                )}

                {/* Individual account details */}
                {modal === "view" &&
                  selectedUser &&
                  (submitting ? (
                    <div
                      className="users-loading-state"
                      role="status"
                    >
                      <Loader2
                        size={26}
                        className="users-spin"
                      />

                      <p>Loading account details...</p>
                    </div>
                  ) : (
                    !formError && (
                      <div className="users-detail-grid">
                        <div>
                          <span>User ID</span>
                          <strong>{selectedUser.id}</strong>
                        </div>

                        <div>
                          <span>Full Name</span>
                          <strong>
                            {selectedUser.full_name}
                          </strong>
                        </div>

                        <div>
                          <span>Email Address</span>
                          <strong>{selectedUser.email}</strong>
                        </div>

                        <div>
                          <span>Role</span>
                          <strong>
                            {ROLE_LABELS[selectedUser.role] ||
                              selectedUser.role}
                          </strong>
                        </div>

                        <div>
                          <span>Account Status</span>
                          <strong>
                            {selectedUser.is_active
                              ? "Active"
                              : "Inactive"}
                          </strong>
                        </div>

                        <div>
                          <span>Password Change Required</span>
                          <strong>
                            {selectedUser.must_change_password
                              ? "Yes"
                              : "No"}
                          </strong>
                        </div>

                        <div>
                          <span>Last Login</span>
                          <strong>
                            {formatDate(
                              selectedUser.last_login_at
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>Password Last Changed</span>
                          <strong>
                            {formatDate(
                              selectedUser.password_changed_at
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>Account Created</span>
                          <strong>
                            {formatDate(
                              selectedUser.created_at
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>Last Updated</span>
                          <strong>
                            {formatDate(
                              selectedUser.updated_at
                            )}
                          </strong>
                        </div>
                      </div>
                    )
                  ))}
              </div>

              <div className="users-modal-footer">
                <button
                  type="button"
                  className="users-btn users-btn-secondary"
                  onClick={closeModal}
                  disabled={submitting}
                >
                  {modal === "view" ? "Close" : "Cancel"}
                </button>

                {modal !== "view" && (
                  <button
                    type="submit"
                    className={`users-btn ${
                      modal === "status" &&
                      selectedUser?.is_active
                        ? "users-btn-danger"
                        : "users-btn-primary"
                    }`}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <Loader2
                          size={18}
                          className="users-spin"
                        />
                        Processing...
                      </>
                    ) : (
                      submitLabels[modal]
                    )}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
