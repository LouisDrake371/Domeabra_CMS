
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Church,
  LoaderCircle,
  ShieldAlert,
  RefreshCw,
  LogOut,
} from "lucide-react";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import ChangePassword from "./pages/ChangePassword";

import {
  AUTH_EVENTS,
  getAuthToken,
  getStoredUser,
  saveAuthSession,
  clearAuthSession,
  updateStoredUser,
  verifySession,
  getApiErrorMessage,
} from "./api/apiClient";

import "./App.css";

// ==========================================
// AUTHENTICATION STATES
// ==========================================

const AUTH_STATUS = Object.freeze({
  CHECKING: "checking",
  UNAUTHENTICATED: "unauthenticated",
  AUTHENTICATED: "authenticated",
  PASSWORD_REQUIRED: "password_required",
  CONNECTION_ERROR: "connection_error",
});

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

// ==========================================
// USER VALIDATION
// ==========================================

const isValidUser = (user) => {
  return Boolean(
    user &&
    typeof user === "object" &&
    !Array.isArray(user) &&
    user.id &&
    typeof user.full_name === "string" &&
    typeof user.email === "string" &&
    ALLOWED_ROLES.includes(user.role) &&
    user.is_active === true &&
    typeof user.must_change_password === "boolean"
  );
};

// ==========================================
// MAIN APPLICATION
// ==========================================

export default function App() {
  const [authStatus, setAuthStatus] = useState(
    AUTH_STATUS.CHECKING
  );

  const [user, setUser] = useState(null);

  const [showChangePassword, setShowChangePassword] =
    useState(false);

  const [sessionMessage, setSessionMessage] =
    useState("");

  const [sessionMessageType, setSessionMessageType] =
    useState("info");

  const [connectionError, setConnectionError] =
    useState("");

  const verificationIdRef = useRef(0);

  // ========================================
  // RESET AUTHENTICATION STATE
  // ========================================

  const resetAuthentication = useCallback(
    (
      message = "",
      messageType = "info"
    ) => {
      // Invalidate any pending session checks.
      verificationIdRef.current += 1;

      clearAuthSession();

      setUser(null);
      setShowChangePassword(false);
      setConnectionError("");

      setSessionMessage(message);
      setSessionMessageType(messageType);

      setAuthStatus(
        AUTH_STATUS.UNAUTHENTICATED
      );
    },
    []
  );

  // ========================================
  // SESSION VERIFICATION
  // ========================================

  const initializeAuthentication = useCallback(
    async () => {
      const verificationId =
        ++verificationIdRef.current;

      const token = getAuthToken();
      const storedUser = getStoredUser();

      setConnectionError("");

      if (!token || !storedUser) {
        resetAuthentication();
        return;
      }

      setAuthStatus(AUTH_STATUS.CHECKING);

      const isCurrentVerification = () => {
        return (
          verificationIdRef.current ===
            verificationId &&
          getAuthToken() === token
        );
      };

      try {
        const response = await verifySession();

        if (!isCurrentVerification()) {
          return;
        }

        // Support the existing profile response
        // structure while validating user data.
        const profileUser =
          response?.user ??
          response?.profile ??
          response?.data?.user ??
          response?.data ??
          response;

        if (
          !profileUser ||
          typeof profileUser !== "object" ||
          !profileUser.id ||
          String(profileUser.id) !==
            String(storedUser.id) ||
          !ALLOWED_ROLES.includes(profileUser.role) ||
          profileUser.is_active === false ||
          profileUser.must_change_password === true
        ) {
          resetAuthentication(
            "Your authentication session could not be verified. Please log in again.",
            "error"
          );

          return;
        }

        // A successful protected profile request
        // confirms that mandatory password change
        // enforcement did not block this session.
        const verifiedUser = {
          id: profileUser.id,
          full_name:
            profileUser.full_name ??
            storedUser.full_name,
          email:
            profileUser.email ??
            storedUser.email,
          role: profileUser.role,
          is_active: true,
          must_change_password: false,
          password_changed_at:
            profileUser.password_changed_at ??
            storedUser.password_changed_at ??
            null,
          last_login_at:
            profileUser.last_login_at ??
            storedUser.last_login_at ??
            null,
          created_at:
            profileUser.created_at ??
            storedUser.created_at ??
            null,
        };

        if (!isValidUser(verifiedUser)) {
          resetAuthentication(
            "Invalid account information. Please log in again.",
            "error"
          );

          return;
        }

        saveAuthSession(token, verifiedUser);

        setUser(verifiedUser);
        setShowChangePassword(false);

        setSessionMessage("");
        setSessionMessageType("info");

        setAuthStatus(
          AUTH_STATUS.AUTHENTICATED
        );

      } catch (error) {
        if (!isCurrentVerification()) {
          return;
        }

        const status =
          error.response?.status;

        const code =
          error.response?.data?.code;

        // Mandatory password changes are
        // restricted sessions, not failed logins.
        if (
          status === 403 &&
          code === "PASSWORD_CHANGE_REQUIRED"
        ) {
          const restrictedUser =
            updateStoredUser({
              must_change_password: true,
            });

          if (!isValidUser(restrictedUser)) {
            resetAuthentication(
              "Please log in again to update your password.",
              "info"
            );

            return;
          }

          setUser(restrictedUser);
          setShowChangePassword(false);

          setAuthStatus(
            AUTH_STATUS.PASSWORD_REQUIRED
          );

          return;
        }

        // Authentication and authorization errors.
        if (
          status === 401 ||
          status === 403
        ) {
          resetAuthentication(
            getApiErrorMessage(
              error,
              "Your session has ended. Please log in again."
            ),
            "error"
          );

          return;
        }

        // Preserve the stored session during
        // temporary network or server failures.
        // Do not render the dashboard.
        setConnectionError(
          getApiErrorMessage(
            error,
            "Unable to verify your session."
          )
        );

        setAuthStatus(
          AUTH_STATUS.CONNECTION_ERROR
        );
      }
    },
    [resetAuthentication]
  );

  // ========================================
  // AUTHENTICATION EVENT LISTENERS
  // ========================================

  useEffect(() => {
    const handleSessionEnded = (event) => {
      const message =
        event.detail?.message ||
        "Your session has ended. Please log in again.";

      const code =
        event.detail?.code ||
        "SESSION_ENDED";

      let messageType = "error";

      if (code === "PASSWORD_CHANGED") {
        messageType = "success";
      } else if (code === "USER_LOGOUT") {
        messageType = "info";
      }

      resetAuthentication(
        message,
        messageType
      );
    };

    const handlePasswordRequired = () => {
      const token = getAuthToken();

      const restrictedUser =
        updateStoredUser({
          must_change_password: true,
        });

      if (
        !token ||
        !isValidUser(restrictedUser)
      ) {
        resetAuthentication(
          "Please log in again.",
          "info"
        );

        return;
      }

      verificationIdRef.current += 1;

      setUser(restrictedUser);
      setShowChangePassword(false);
      setConnectionError("");

      setAuthStatus(
        AUTH_STATUS.PASSWORD_REQUIRED
      );
    };

    window.addEventListener(
      AUTH_EVENTS.SESSION_ENDED,
      handleSessionEnded
    );

    window.addEventListener(
      AUTH_EVENTS.PASSWORD_CHANGE_REQUIRED,
      handlePasswordRequired
    );

    initializeAuthentication();

    return () => {
      verificationIdRef.current += 1;

      window.removeEventListener(
        AUTH_EVENTS.SESSION_ENDED,
        handleSessionEnded
      );

      window.removeEventListener(
        AUTH_EVENTS.PASSWORD_CHANGE_REQUIRED,
        handlePasswordRequired
      );
    };
  }, [
    initializeAuthentication,
    resetAuthentication,
  ]);

  // ========================================
  // LOGIN HANDLER
  // ========================================

  const handleLogin = (authenticatedUser) => {
    const token = getAuthToken();

    if (
      !token ||
      !isValidUser(authenticatedUser)
    ) {
      resetAuthentication(
        "Invalid authentication session. Please try again.",
        "error"
      );

      return;
    }

    verificationIdRef.current += 1;

    setUser(authenticatedUser);
    setShowChangePassword(false);

    setSessionMessage("");
    setSessionMessageType("info");
    setConnectionError("");

    // Mandatory password change takes
    // priority over dashboard access.
    if (
      authenticatedUser.must_change_password
    ) {
      setAuthStatus(
        AUTH_STATUS.PASSWORD_REQUIRED
      );

      return;
    }

    // Verify the new session before
    // allowing the dashboard to render.
    initializeAuthentication();
  };

  // ========================================
  // LOGOUT HANDLER
  // ========================================

  const handleLogout = () => {
    resetAuthentication(
      "You have been signed out.",
      "info"
    );
  };

  // ========================================
  // VOLUNTARY PASSWORD CHANGE
  // ========================================

  const handleOpenChangePassword = () => {
    if (
      authStatus !== AUTH_STATUS.AUTHENTICATED ||
      !user ||
      !getAuthToken()
    ) {
      return;
    }

    setShowChangePassword(true);
  };

  const handleCancelChangePassword = () => {
    if (
      authStatus === AUTH_STATUS.PASSWORD_REQUIRED ||
      user?.must_change_password === true
    ) {
      return;
    }

    setShowChangePassword(false);
  };

  // ========================================
  // AUTHENTICATION LOADING SCREEN
  // ========================================

  if (authStatus === AUTH_STATUS.CHECKING) {
    return (
      <div className="auth-screen">
        <div
          className="auth-screen-card"
          role="status"
          aria-live="polite"
        >
          <div className="auth-screen-logo">
            <Church size={36} />
          </div>

          <h1>Domeabra Church</h1>

          <p>Church Management System</p>

          <LoaderCircle
            size={34}
            className="auth-screen-spinner"
          />

          <h2>Verifying your session</h2>

          <p>
            Please wait while we securely
            verify your account.
          </p>
        </div>
      </div>
    );
  }

  // ========================================
  // CONNECTION ERROR SCREEN
  // ========================================

  if (
    authStatus === AUTH_STATUS.CONNECTION_ERROR
  ) {
    return (
      <div className="auth-screen">
        <div className="auth-screen-card">
          <div className="auth-screen-logo">
            <Church size={36} />
          </div>

          <h1>Domeabra Church</h1>

          <p>Church Management System</p>

          <div className="auth-screen-error-icon">
            <ShieldAlert size={32} />
          </div>

          <h2>Session Verification Failed</h2>

          <p role="alert">
            {connectionError ||
              "Unable to connect to the server."}
          </p>

          <button
            type="button"
            className="auth-screen-primary"
            onClick={initializeAuthentication}
          >
            <RefreshCw size={18} />

            Retry Connection
          </button>

          <button
            type="button"
            className="auth-screen-secondary"
            onClick={handleLogout}
          >
            <LogOut size={18} />

            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // ========================================
  // UNAUTHENTICATED USER
  // ========================================

  if (
    authStatus === AUTH_STATUS.UNAUTHENTICATED
  ) {
    return (
      <Login
        onLogin={handleLogin}
        sessionMessage={sessionMessage}
        sessionMessageType={sessionMessageType}
      />
    );
  }

  // ========================================
  // MANDATORY PASSWORD CHANGE
  // ========================================

  if (
    authStatus === AUTH_STATUS.PASSWORD_REQUIRED ||
    user?.must_change_password === true
  ) {
    return (
      <ChangePassword mandatory={true} />
    );
  }

  // ========================================
  // VOLUNTARY PASSWORD CHANGE
  // ========================================

  if (
    authStatus === AUTH_STATUS.AUTHENTICATED &&
    showChangePassword
  ) {
    return (
      <ChangePassword
        mandatory={false}
        onCancel={handleCancelChangePassword}
      />
    );
  }

  // ========================================
  // AUTHENTICATED DASHBOARD
  // ========================================

  if (
    authStatus === AUTH_STATUS.AUTHENTICATED &&
    isValidUser(user)
  ) {
    return (
      <Dashboard
        onLogout={handleLogout}
        onChangePassword={handleOpenChangePassword}
      />
    );
  }

  // ========================================
  // SAFE FALLBACK
  // ========================================

  return (
    <Login
      onLogin={handleLogin}
      sessionMessage="Please log in to continue."
      sessionMessageType="info"
    />
  );
}
