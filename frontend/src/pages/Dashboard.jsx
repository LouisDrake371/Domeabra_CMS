import { useEffect, useState } from "react";

import {
  Church,
  LayoutDashboard,
  Users,
  UserCog,
  UserCheck,
  UserX,
  ArrowRightLeft,
  CalendarDays,
  BarChart3,
  Wallet,
  ClipboardCheck,
  HeartHandshake,
  ShieldCheck,
  Settings,
  Settings2,
  LogOut,
  Menu,
  X,
  Bell,
  RefreshCw,
  AlertCircle,
  Network,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  clearAuthSession,
  getApiErrorMessage,
} from "../api/apiClient";

// ==========================================
// IMPORT PAGE COMPONENTS
// ==========================================

import Members from "./Members";
import Attendance from "./Attendance";
import Services from "./Services";
import Finances from "./Finances";
import Events from "./Events";
import PastoralCare from "./PastoralCare";
import AuditLogs from "./AuditLogs";
import UserManagement from "./Users";
import Departments from "./Departments";
import AccountSettings from "./Settings";
import Reports from "./Reports";
import ChurchSettings from "./ChurchSettings";

// ==========================================
// DYNAMIC CHURCH BRANDING
// ==========================================

import {
  useChurchBranding,
  ChurchBrandLogo,
} from "../components/ChurchBranding";

import "./Dashboard.css";

// ==========================================
// DASHBOARD CONSTANTS
// ==========================================

const EMPTY_STATS = {
  total_members: 0,
  active_members: 0,
  inactive_members: 0,
  transferred_members: 0,
};

const ROLE_LABELS = {
  admin: "Administrator",
  pastor: "Pastor",
  accountant: "Accountant",
  secretary: "Secretary",
  worker: "Worker",
};

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

const REPORT_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
];

// ==========================================
// FORMAT NUMBERS
// ==========================================

const formatNumber = (value) => {
  const number = Number(value);

  return Number.isFinite(number)
    ? number.toLocaleString("en-GH")
    : "0";
};

// ==========================================
// GET USER INITIALS
// ==========================================

const getInitials = (name) => {
  if (!name || typeof name !== "string") {
    return "U";
  }

  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) =>
        part.charAt(0).toUpperCase()
      )
      .join("") || "U"
  );
};

// ==========================================
// GET GREETING
// ==========================================

const getGreeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Africa/Accra",
    }).format(new Date())
  );

  if (hour < 12) {
    return "Good morning";
  }

  if (hour < 18) {
    return "Good afternoon";
  }

  return "Good evening";
};

// ==========================================
// FORMAT CURRENT DATE
// ==========================================

const getFormattedDate = () => {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Accra",
  }).format(new Date());
};

// ==========================================
// MAIN DASHBOARD COMPONENT
// ==========================================

export default function Dashboard({
  onLogout,
  onChangePassword,
}) {

  // Dynamic church name and logo.

  const { churchName, logoSrc } =
    useChurchBranding();

  // ==========================================
  // DASHBOARD STATE
  // ==========================================

  const [activePage, setActivePage] =
    useState("Dashboard");

  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const [currentUser, setCurrentUser] =
    useState(() => getStoredUser());

  const [dashboardStats, setDashboardStats] =
    useState(EMPTY_STATS);

  const [loadingStats, setLoadingStats] =
    useState(true);

  const [statsError, setStatsError] =
    useState("");

  const [refreshKey, setRefreshKey] =
    useState(0);

  // ==========================================
  // AUTHENTICATION AND ROLE PERMISSIONS
  // ==========================================

  const userRole = currentUser?.role;

  const isActiveUser =
    currentUser?.is_active === true &&
    !currentUser?.must_change_password &&
    ALLOWED_ROLES.includes(userRole);

  const canAccessDepartments =
    isActiveUser &&
    ALLOWED_ROLES.includes(userRole);

  const canAccessPastoralCare =
    isActiveUser &&
    ["admin", "pastor"].includes(userRole);

  const canAccessReports =
    isActiveUser &&
    REPORT_ROLES.includes(userRole);

  const canAccessAuditLogs =
    isActiveUser &&
    userRole === "admin";

  const canAccessUserManagement =
    isActiveUser &&
    userRole === "admin";

  const canAccessChurchSettings =
    isActiveUser &&
    userRole === "admin";

  // ==========================================
  // SIDEBAR NAVIGATION
  // ==========================================

  const navigationItems = [
    {
      name: "Dashboard",
      icon: LayoutDashboard,
      visible: isActiveUser,
    },
    {
      name: "Members",
      icon: Users,
      visible: isActiveUser,
    },
    {
      name: "Departments",
      icon: Network,
      visible: canAccessDepartments,
    },
    {
      name: "Attendance",
      icon: ClipboardCheck,
      visible: isActiveUser,
    },
    {
      name: "Services",
      icon: Church,
      visible: isActiveUser,
    },
    {
      name: "Finances",
      icon: Wallet,
      visible: isActiveUser,
    },
    {
      name: "Events",
      icon: CalendarDays,
      visible: isActiveUser,
    },
    {
      name: "Pastoral Care",
      icon: HeartHandshake,
      visible: canAccessPastoralCare,
    },
    {
      name: "Reports & Analytics",
      icon: BarChart3,
      visible: canAccessReports,
    },
    {
      name: "User Management",
      icon: UserCog,
      visible: canAccessUserManagement,
    },
    {
      name: "Audit Logs",
      icon: ShieldCheck,
      visible: canAccessAuditLogs,
    },
    {
      name: "Church Settings",
      icon: Settings2,
      visible: canAccessChurchSettings,
    },
    {
      name: "Settings",
      icon: Settings,
      visible: isActiveUser,
    },
  ];

  const visibleNavigationItems =
    navigationItems.filter(
      (item) => item.visible
    );

  // ==========================================
  // SYNCHRONIZE CURRENT USER
  // ==========================================

  useEffect(() => {
    const synchronizeUser = () => {
      setCurrentUser(getStoredUser());
    };

    synchronizeUser();

    window.addEventListener(
      "focus",
      synchronizeUser
    );

    return () => {
      window.removeEventListener(
        "focus",
        synchronizeUser
      );
    };
  }, [activePage]);

  // ==========================================
  // FETCH DASHBOARD STATISTICS
  // ==========================================

  useEffect(() => {
    if (
      !isActiveUser ||
      activePage !== "Dashboard"
    ) {
      return;
    }

    const controller =
      new AbortController();

    const fetchDashboardStats = async () => {
      try {
        setLoadingStats(true);
        setStatsError("");

        const response = await apiClient.get(
          "/dashboard/stats",
          {
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) {
          return;
        }

        const data = response.data;

        const stats =
          data?.stats ??
          data?.summary ??
          data?.data?.stats ??
          data?.data ??
          data;

        if (
          !stats ||
          typeof stats !== "object" ||
          !Object.prototype.hasOwnProperty.call(
            stats,
            "total_members"
          )
        ) {
          throw new Error(
            "Invalid dashboard statistics response."
          );
        }

        setDashboardStats({
          total_members:
            stats.total_members ?? 0,

          active_members:
            stats.active_members ?? 0,

          inactive_members:
            stats.inactive_members ?? 0,

          transferred_members:
            stats.transferred_members ?? 0,
        });

      } catch (error) {
        if (
          controller.signal.aborted ||
          error?.code === "ERR_CANCELED"
        ) {
          return;
        }

        setStatsError(
          getApiErrorMessage(
            error,
            "Unable to load dashboard statistics."
          )
        );

      } finally {
        if (!controller.signal.aborted) {
          setLoadingStats(false);
        }
      }
    };

    fetchDashboardStats();

    return () => {
      controller.abort();
    };

  }, [
    activePage,
    refreshKey,
    isActiveUser,
  ]);

  // ==========================================
  // MOBILE SIDEBAR KEYBOARD CONTROL
  // ==========================================

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    };

    window.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, []);

  // ==========================================
  // PROTECTED PAGE ACCESS
  // ==========================================

  useEffect(() => {
    if (
      activePage === "Departments" &&
      !canAccessDepartments
    ) {
      setActivePage("Dashboard");
    }

    if (
      activePage === "Pastoral Care" &&
      !canAccessPastoralCare
    ) {
      setActivePage("Dashboard");
    }

    if (
      activePage === "Reports & Analytics" &&
      !canAccessReports
    ) {
      setActivePage("Dashboard");
    }

    if (
      activePage === "Audit Logs" &&
      !canAccessAuditLogs
    ) {
      setActivePage("Dashboard");
    }

    if (
      activePage === "User Management" &&
      !canAccessUserManagement
    ) {
      setActivePage("Dashboard");
    }

    if (
      activePage === "Church Settings" &&
      !canAccessChurchSettings
    ) {
      setActivePage("Dashboard");
    }

  }, [
    activePage,
    canAccessDepartments,
    canAccessPastoralCare,
    canAccessReports,
    canAccessAuditLogs,
    canAccessUserManagement,
    canAccessChurchSettings,
  ]);

  // ==========================================
  // NAVIGATION HANDLER
  // ==========================================

  const handleNavigation = (page) => {
    const latestUser = getStoredUser();

    setCurrentUser(latestUser);

    const latestRole = latestUser?.role;

    const validSession =
      latestUser?.is_active === true &&
      !latestUser?.must_change_password &&
      ALLOWED_ROLES.includes(latestRole);

    if (!validSession) {
      setSidebarOpen(false);
      return;
    }

    const selectedPage =
      navigationItems.find(
        (item) => item.name === page
      );

    if (!selectedPage) {
      return;
    }

    // Pastoral Care permission.

    if (
      page === "Pastoral Care" &&
      !["admin", "pastor"].includes(latestRole)
    ) {
      return;
    }

    // Reports and Analytics permission.

    if (
      page === "Reports & Analytics" &&
      !REPORT_ROLES.includes(latestRole)
    ) {
      return;
    }

    // Administrator-only modules.

    if (
      [
        "Audit Logs",
        "User Management",
        "Church Settings",
      ].includes(page) &&
      latestRole !== "admin"
    ) {
      return;
    }

    setActivePage(page);
    setSidebarOpen(false);
  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = () => {
    clearAuthSession();

    setSidebarOpen(false);

    if (typeof onLogout === "function") {
      onLogout();
    } else {
      setCurrentUser(null);
    }
  };

  // ==========================================
  // REFRESH DASHBOARD
  // ==========================================

  const handleRefresh = () => {
    setRefreshKey(
      (previousKey) => previousKey + 1
    );
  };

  // ==========================================
  // DASHBOARD STATISTIC CARDS
  // ==========================================

  const statsCards = [
    {
      title: "Total Members",
      value: dashboardStats.total_members,
      icon: Users,
      color: "#2563eb",
      background: "#dbeafe",
      description:
        "All registered church members",
    },
    {
      title: "Active Members",
      value: dashboardStats.active_members,
      icon: UserCheck,
      color: "#16a34a",
      background: "#dcfce7",
      description:
        "Currently active members",
    },
    {
      title: "Inactive Members",
      value: dashboardStats.inactive_members,
      icon: UserX,
      color: "#dc2626",
      background: "#fee2e2",
      description:
        "Currently inactive members",
    },
    {
      title: "Transferred Members",
      value: dashboardStats.transferred_members,
      icon: ArrowRightLeft,
      color: "#9333ea",
      background: "#f3e8ff",
      description:
        "Members transferred elsewhere",
    },
  ];

  // ==========================================
  // DASHBOARD QUICK ACTIONS
  // ==========================================

  const quickActions = [
    {
      title: "Manage Members",
      description:
        "View and manage church membership records.",
      icon: Users,
      page: "Members",
      visible: isActiveUser,
    },
    {
      title: "Manage Departments",
      description:
        "Manage ministries, leaders and member enrollments.",
      icon: Network,
      page: "Departments",
      visible: canAccessDepartments,
    },
    {
      title: "Record Attendance",
      description:
        "Manage church service attendance records.",
      icon: ClipboardCheck,
      page: "Attendance",
      visible: isActiveUser,
    },
    {
      title: "Church Services",
      description:
        "View and manage church service schedules.",
      icon: Church,
      page: "Services",
      visible: isActiveUser,
    },
    {
      title: "Church Finances",
      description:
        "View and manage financial transactions.",
      icon: Wallet,
      page: "Finances",
      visible: isActiveUser,
    },
    {
      title: "Manage Events",
      description:
        "Organize church events and registrations.",
      icon: CalendarDays,
      page: "Events",
      visible: isActiveUser,
    },
    {
      title: "Pastoral Care",
      description:
        "Manage counselling and pastoral follow-ups.",
      icon: HeartHandshake,
      page: "Pastoral Care",
      visible: canAccessPastoralCare,
    },
    {
      title: "Reports & Analytics",
      description:
        "View church statistics and export authorized CSV and PDF reports.",
      icon: BarChart3,
      page: "Reports & Analytics",
      visible: canAccessReports,
    },
    {
      title: "User Management",
      description:
        "Manage system accounts, roles and permissions.",
      icon: UserCog,
      page: "User Management",
      visible: canAccessUserManagement,
    },
    {
      title: "Audit Logs",
      description:
        "Monitor system activity and security records.",
      icon: ShieldCheck,
      page: "Audit Logs",
      visible: canAccessAuditLogs,
    },
    {
      title: "Church Settings",
      description:
        "Manage the church profile and report branding.",
      icon: Settings2,
      page: "Church Settings",
      visible: canAccessChurchSettings,
    },
  ];

  // ==========================================
  // ACCESS DENIED SCREEN
  // ==========================================

  const renderAccessDenied = () => (
    <div
      style={{
        minHeight: "350px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "30px",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: "12px",
        textAlign: "center",
        gap: "15px",
      }}
    >
      <ShieldCheck
        size={48}
        color="#dc2626"
      />

      <h2
        style={{
          margin: 0,
          color: "#1e293b",
        }}
      >
        Access Denied
      </h2>

      <p
        style={{
          color: "#64748b",
          maxWidth: "420px",
          lineHeight: 1.7,
          margin: 0,
        }}
      >
        You do not have the required permissions
        to access this module.
      </p>

      <button
        type="button"
        onClick={() =>
          handleNavigation("Dashboard")
        }
        style={{
          padding: "11px 18px",
          background: "#2563eb",
          color: "#ffffff",
          border: "none",
          borderRadius: "8px",
          cursor: "pointer",
          fontWeight: 600,
        }}
      >
        Return to Dashboard
      </button>
    </div>
  );

  // ==========================================
  // DASHBOARD HOME PAGE
  // ==========================================

  const renderDashboardHome = () => (
    <>

      {/* WELCOME SECTION */}

      <div className="welcome-section">
        <div>
          <h1>
            {getGreeting()},{" "}
            {currentUser?.full_name
              ?.trim()
              .split(/\s+/)[0] || "User"}
            !
          </h1>

          <p>
            Welcome to the {churchName} Management System.
          </p>

          <p
            style={{
              color: "#64748b",
              fontSize: "13px",
              marginTop: "8px",
            }}
          >
            {getFormattedDate()}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loadingStats}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "10px 15px",
            border: "1px solid #e2e8f0",
            background: "#ffffff",
            color: "#475569",
            borderRadius: "8px",
            cursor: loadingStats
              ? "not-allowed"
              : "pointer",
            opacity: loadingStats ? 0.6 : 1,
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          <RefreshCw size={16} />

          {loadingStats
            ? "Refreshing..."
            : "Refresh Dashboard"}
        </button>
      </div>

      {/* DASHBOARD ERROR MESSAGE */}

      {statsError && (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            padding: "15px",
            marginBottom: "20px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "8px",
            color: "#b91c1c",
            fontSize: "14px",
          }}
        >
          <AlertCircle size={20} />

          <span style={{ flex: 1 }}>
            {statsError}
          </span>

          <button
            type="button"
            onClick={handleRefresh}
            style={{
              padding: "7px 12px",
              background: "#ffffff",
              border: "1px solid #fecaca",
              borderRadius: "6px",
              color: "#b91c1c",
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* MEMBERSHIP STATISTICS */}

      <div
        className="stats-grid"
        aria-busy={loadingStats}
      >
        {statsCards.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              className="stat-card"
              key={stat.title}
            >
              <div
                className="stat-icon"
                style={{
                  backgroundColor:
                    stat.background,
                  color: stat.color,
                }}
              >
                <Icon size={25} />
              </div>

              <div className="stat-info">
                <p>{stat.title}</p>

                <h2>
                  {loadingStats
                    ? "..."
                    : statsError
                    ? "—"
                    : formatNumber(stat.value)}
                </h2>

                <span
                  style={{
                    fontSize: "11px",
                    color: "#64748b",
                    lineHeight: 1.5,
                  }}
                >
                  {stat.description}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* DASHBOARD PANELS */}

      <div className="dashboard-panels">

        {/* QUICK ACTIONS PANEL */}

        <div className="dashboard-panel">
          <h2>Quick Actions</h2>

          <p
            style={{
              color: "#64748b",
              fontSize: "13px",
              marginBottom: "18px",
            }}
          >
            Access the available church
            management modules.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
              gap: "13px",
            }}
          >
            {quickActions
              .filter((action) => action.visible)
              .map((action) => {
                const Icon = action.icon;

                return (
                  <button
                    type="button"
                    key={action.page}
                    onClick={() =>
                      handleNavigation(action.page)
                    }
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "12px",
                      padding: "16px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "10px",
                      textAlign: "left",
                      cursor: "pointer",
                      width: "100%",
                      fontFamily: "inherit",
                    }}
                  >
                    <div
                      style={{
                        width: "39px",
                        height: "39px",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#dbeafe",
                        color: "#2563eb",
                        borderRadius: "9px",
                      }}
                    >
                      <Icon size={20} />
                    </div>

                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <strong
                        style={{
                          display: "block",
                          color: "#1e293b",
                          fontSize: "13px",
                          marginBottom: "6px",
                          lineHeight: 1.5,
                        }}
                      >
                        {action.title}
                      </strong>

                      <span
                        style={{
                          display: "block",
                          color: "#64748b",
                          fontSize: "12px",
                          lineHeight: 1.6,
                        }}
                      >
                        {action.description}
                      </span>
                    </div>
                  </button>
                );
              })}
          </div>
        </div>

        {/* SYSTEM INFORMATION PANEL */}

        <div className="dashboard-panel">
          <h2>System Information</h2>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "15px",
              marginTop: "18px",
            }}
          >
            {[
              {
                label: "System Name",
                value:
                  `${churchName} Management System`,
              },
              {
                label: "Current User",
                value:
                  currentUser?.full_name ||
                  "Unknown User",
              },
              {
                label: "Account Role",
                value:
                  ROLE_LABELS[userRole] ||
                  "Unknown Role",
              },
              {
                label: "Account Status",
                value: isActiveUser
                  ? "Active"
                  : "Restricted",
              },
              {
                label: "Authentication",
                value: "Authenticated Session",
              },
              {
                label: "Access Control",
                value: "Role-Based Access Control",
              },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                  paddingBottom: "13px",
                  borderBottom:
                    "1px solid #eef2f7",
                }}
              >
                <span
                  style={{
                    fontSize: "12px",
                    color: "#64748b",
                  }}
                >
                  {item.label}
                </span>

                <strong
                  style={{
                    fontSize: "13px",
                    color: "#334155",
                    overflowWrap: "anywhere",
                  }}
                >
                  {item.value}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );

  // ==========================================
  // PAGE RENDERING
  // ==========================================

  const renderPage = () => {
    switch (activePage) {

      case "Dashboard":
        return renderDashboardHome();

      case "Members":
        return <Members />;

      case "Departments":
        return canAccessDepartments ? (
          <Departments />
        ) : (
          renderAccessDenied()
        );

      case "Attendance":
        return <Attendance />;

      case "Services":
        return <Services />;

      case "Finances":
        return <Finances />;

      case "Events":
        return <Events />;

      case "Pastoral Care":
        return canAccessPastoralCare ? (
          <PastoralCare />
        ) : (
          renderAccessDenied()
        );

      // REPORTS AND ANALYTICS

      case "Reports & Analytics":
        return canAccessReports ? (
          <Reports />
        ) : (
          renderAccessDenied()
        );

      // USER MANAGEMENT

      case "User Management":
        return canAccessUserManagement ? (
          <UserManagement />
        ) : (
          renderAccessDenied()
        );

      // AUDIT LOGS

      case "Audit Logs":
        return canAccessAuditLogs ? (
          <AuditLogs />
        ) : (
          renderAccessDenied()
        );

      // CHURCH SETTINGS

      case "Church Settings":
        return canAccessChurchSettings ? (
          <ChurchSettings />
        ) : (
          renderAccessDenied()
        );

      // PERSONAL ACCOUNT SETTINGS

      case "Settings":
        return (
          <AccountSettings
            onChangePassword={onChangePassword}
          />
        );

      default:
        return renderDashboardHome();
    }
  };

  // ==========================================
  // INVALID OR RESTRICTED SESSION
  // ==========================================

  if (!isActiveUser) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "25px",
          background: "#f8fafc",
          textAlign: "center",
          gap: "16px",
        }}
      >
        <ShieldCheck
          size={52}
          color="#dc2626"
        />

        <h2
          style={{
            color: "#1e293b",
            margin: 0,
          }}
        >
          Session Restricted
        </h2>

        <p
          style={{
            color: "#64748b",
            maxWidth: "420px",
            lineHeight: 1.7,
            margin: 0,
          }}
        >
          Your current session does not have
          permission to access the dashboard.
          Please log in again.
        </p>

        <button
          type="button"
          onClick={handleLogout}
          style={{
            padding: "12px 20px",
            background: "#2563eb",
            color: "#ffffff",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          Return to Login
        </button>
      </div>
    );
  }

  // ==========================================
  // MAIN DASHBOARD LAYOUT
  // ==========================================

  return (
    <div className="dashboard-layout">

      {/* MOBILE SIDEBAR OVERLAY */}

      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() =>
            setSidebarOpen(false)
          }
          aria-hidden="true"
        />
      )}

      {/* SIDEBAR */}

      <aside
        id="dashboard-sidebar"
        className={`sidebar ${
          sidebarOpen ? "open" : ""
        }`}
      >

        {/* DYNAMIC SIDEBAR BRANDING */}

        <div className="sidebar-brand">

          <div className="brand-icon">
            <ChurchBrandLogo
              src={logoSrc}
              size={40}
              iconSize={28}
            />
          </div>

          <div
            className="brand-text"
            style={{ minWidth: 0 }}
          >
            <h2
              title={churchName}
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {churchName}
            </h2>

            <p>Church Management</p>
          </div>

          <button
            type="button"
            className="sidebar-close"
            onClick={() =>
              setSidebarOpen(false)
            }
            aria-label="Close navigation menu"
          >
            <X size={22} />
          </button>

        </div>

        {/* SIDEBAR NAVIGATION */}

        <nav
          className="sidebar-nav"
          aria-label="Main navigation"
        >
          {visibleNavigationItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                type="button"
                key={item.name}
                className={`nav-item ${
                  activePage === item.name
                    ? "active"
                    : ""
                }`}
                onClick={() =>
                  handleNavigation(item.name)
                }
                aria-current={
                  activePage === item.name
                    ? "page"
                    : undefined
                }
              >
                <Icon size={20} />

                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        {/* SIDEBAR LOGOUT */}

        <div className="sidebar-bottom">
          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
          >
            <LogOut size={20} />

            <span>Logout</span>
          </button>
        </div>

      </aside>

      {/* MAIN DASHBOARD CONTENT */}

      <main className="dashboard-main">

        {/* DASHBOARD HEADER */}

        <header className="dashboard-header">

          <div className="header-left">
            <button
              type="button"
              className="menu-toggle"
              onClick={() =>
                setSidebarOpen(
                  (previous) => !previous
                )
              }
              aria-label="Toggle navigation menu"
              aria-expanded={sidebarOpen}
              aria-controls="dashboard-sidebar"
            >
              <Menu size={24} />
            </button>

            <h1>{activePage}</h1>
          </div>

          <div className="header-right">

            {/* NOTIFICATIONS PLACEHOLDER */}

            <button
              type="button"
              className="notification-btn"
              aria-label="Notifications not yet available"
              title="Notifications coming soon"
              disabled
            >
              <Bell size={22} />
            </button>

            {/* CURRENT USER AVATAR */}

            <div
              className="user-avatar"
              aria-hidden="true"
            >
              {getInitials(
                currentUser?.full_name
              )}
            </div>

            {/* CURRENT USER INFORMATION */}

            <div className="user-info">
              <strong>
                {currentUser?.full_name ||
                  "System User"}
              </strong>

              <span>
                {ROLE_LABELS[userRole] ||
                  "Unknown Role"}
              </span>
            </div>

          </div>
        </header>

        {/* ACTIVE MODULE */}

        <div className="dashboard-content">
          {renderPage()}
        </div>

      </main>
    </div>
  );
}