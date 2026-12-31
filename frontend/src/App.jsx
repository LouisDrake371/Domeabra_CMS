
import { useCallback, useEffect, useState } from "react";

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
  endAuthSession,
} from "./api/apiClient";

// ==========================================
// AUTHENTICATION CONFIGURATION
// ==========================================

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

const AUTH_STATUS = {
  CHECKING: "checking",
  UNAUTHENTICATED: "unauthenticated",
  AUTHENTICATED: "authenticated",
  PASSWORD_REQUIRED: "password_required",
  PASSWORD_CHANGE: "password_change",
  CONNECTION_ERROR: "connection_error",
};

// ==========================================
// RESPONSE NORMALIZATION
// ==========================================

const getResponseUser = (response) => {
  const payload = response?.data ?? response;

  return (
    payload?.user ??
    payload?.profile ??
    payload?.data?.user ??
    payload?.data ??
    payload
  );
};

// ==========================================
// USER VALIDATION
// ==========================================

const isValidUser = (user) => {
  return (
    user &&
    typeof user === "object" &&
    user.id !== undefined &&
    user.id !== null &&
    String(user.id).length > 0 &&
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
  const [authMessage, setAuthMessage] = useState("");

  // ========================================
  // RESET AUTHENTICATION
  // ========================================

  const resetAuthentication = useCallback(() => {
    clearAuthSession();
    setUser(null);
    setAuthMessage("");
    setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  }, []);

  // ========================================
  // VERIFY EXISTING SESSION
  // ========================================

  const initializeAuthentication = useCallback(
    async () => {
      const token = getAuthToken();
      const storedUser = getStoredUser();

      if (!token) {
        resetAuthentication();
        return;
      }

      setAuthStatus(AUTH_STATUS.CHECKING);

      try {
        const response = await verifySession();

        // Do not process a response from an ended session.
        if (getAuthToken() !== token) {
          return;
        }

        const profileUser = getResponseUser(response);

        if (
          !profileUser ||
          typeof profileUser !== "object"
        ) {
          throw new Error(
            "Invalid user profile received."
          );
        }

        if (
          storedUser?.id !== undefined &&
          String(storedUser.id) !== String(profileUser.id)
        ) {
          resetAuthentication();
          return;
        }

        const verifiedUser = {
          ...storedUser,
          ...profileUser,
          must_change_password:
            profileUser.must_change_password ??
            storedUser?.must_change_password ??
            false,
        };

        if (
          verifiedUser.is_active !== true ||
          !isValidUser(verifiedUser)
        ) {
          resetAuthentication();
          return;
        }

        saveAuthSession(token, verifiedUser);

        setUser(verifiedUser);

        // Mandatory password changes must happen
        // before the dashboard is displayed.
        if (verifiedUser.must_change_password === true) {
          setAuthStatus(AUTH_STATUS.PASSWORD_REQUIRED);
          return;
        }

        setAuthStatus(AUTH_STATUS.AUTHENTICATED);
      } catch (error) {
        if (getAuthToken() !== token) {
          return;
        }

        const status = error?.response?.status;

        const errorCode =
          error?.response?.data?.code ??
          error?.response?.data?.error?.code;

        if (errorCode === "PASSWORD_CHANGE_REQUIRED") {
          const updatedUser = {
            ...getStoredUser(),
            must_change_password: true,
          };

          updateStoredUser({
            must_change_password: true,
          });

          if (isValidUser(updatedUser)) {
            setUser(updatedUser);
            setAuthStatus(AUTH_STATUS.PASSWORD_REQUIRED);
          } else {
            resetAuthentication();
          }

          return;
        }

        if (status === 401 || status === 403) {
          resetAuthentication();
          return;
        }

        console.error(
          "Authentication verification failed:",
          error
        );

        setAuthMessage(
          "Unable to connect to the server. Please check your internet connection and try again."
        );

        setAuthStatus(AUTH_STATUS.CONNECTION_ERROR);
      }
    },
    [resetAuthentication]
  );

  // ========================================
  // LOGIN HANDLER
  // ========================================

  const handleLogin = useCallback((authenticatedUser) => {
    const token = getAuthToken();

    if (!token || !isValidUser(authenticatedUser)) {
      resetAuthentication();
      return;
    }

    saveAuthSession(token, authenticatedUser);

    setUser(authenticatedUser);
    setAuthMessage("");

    if (authenticatedUser.must_change_password === true) {
      setAuthStatus(AUTH_STATUS.PASSWORD_REQUIRED);
      return;
    }

    setAuthStatus(AUTH_STATUS.AUTHENTICATED);
  }, [resetAuthentication]);

  // ========================================
  // LOGOUT HANDLER
  // ========================================

  const handleLogout = useCallback(() => {
    clearAuthSession();

    setUser(null);
    setAuthMessage("");
    setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  }, []);

  // ========================================
  // OPTIONAL PASSWORD CHANGE
  // ========================================

  const handleOpenPasswordChange = useCallback(() => {
    setAuthStatus(AUTH_STATUS.PASSWORD_CHANGE);
  }, []);

  const handleCancelPasswordChange = useCallback(() => {
    setAuthStatus(AUTH_STATUS.AUTHENTICATED);
  }, []);

  // ========================================
  // AUTHENTICATION EVENTS
  // ========================================

  useEffect(() => {
    let mounted = true;

    const handleSessionEnded = (event) => {
      if (!mounted) return;

      setUser(null);

      setAuthMessage(
        event.detail?.message || "Please log in again."
      );

      setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
    };

    const handlePasswordRequired = () => {
      if (!mounted) return;

      const storedUser = getStoredUser();

      updateStoredUser({
        must_change_password: true,
      });

      const updatedUser = {
        ...storedUser,
        must_change_password: true,
      };

      if (isValidUser(updatedUser)) {
        setUser(updatedUser);
        setAuthStatus(AUTH_STATUS.PASSWORD_REQUIRED);
      } else {
        resetAuthentication();
      }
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
      mounted = false;

      window.removeEventListener(
        AUTH_EVENTS.SESSION_ENDED,
        handleSessionEnded
      );

      window.removeEventListener(
        AUTH_EVENTS.PASSWORD_CHANGE_REQUIRED,
        handlePasswordRequired
      );
    };
  }, [initializeAuthentication, resetAuthentication]);

  // ========================================
  // LOADING SCREEN
  // ========================================

  if (authStatus === AUTH_STATUS.CHECKING) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mx-auto mb-4" />

          <p>Verifying your account...</p>
        </div>
      </div>
    );
  }

  // ========================================
  // CONNECTION ERROR
  // ========================================

  if (authStatus === AUTH_STATUS.CONNECTION_ERROR) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <h2 className="text-xl font-semibold mb-3">
            Connection Error
          </h2>

          <p className="mb-5">
            {authMessage}
          </p>

          <button
            type="button"
            onClick={initializeAuthentication}
            className="px-5 py-2 rounded bg-blue-600 text-white"
          >
            Try Again
          </button>

          <button
            type="button"
            onClick={resetAuthentication}
            className="px-5 py-2 rounded border ml-2"
          >
            Return to Login
          </button>
        </div>
      </div>
    );
  }

  // ========================================
  // LOGIN PAGE
  // ========================================

  if (authStatus === AUTH_STATUS.UNAUTHENTICATED) {
    return (
      <Login
        onLogin={handleLogin}
        authMessage={authMessage}
      />
    );
  }

  // ========================================
  // MANDATORY PASSWORD CHANGE
  // ========================================

  if (authStatus === AUTH_STATUS.PASSWORD_REQUIRED) {
    return (
      <ChangePassword
        mandatory={true}
        onLogout={handleLogout}
      />
    );
  }

  // ========================================
  // VOLUNTARY PASSWORD CHANGE
  // ========================================

  if (authStatus === AUTH_STATUS.PASSWORD_CHANGE) {
    return (
      <ChangePassword
        mandatory={false}
        onCancel={handleCancelPasswordChange}
        onLogout={handleLogout}
      />
    );
  }

  // ========================================
  // DASHBOARD
  // ========================================

  if (
    authStatus === AUTH_STATUS.AUTHENTICATED &&
    isValidUser(user) &&
    user.must_change_password === false
  ) {
    return (
      <Dashboard
        onLogout={handleLogout}
        onChangePassword={handleOpenPasswordChange}
      />
    );
  }

  // ========================================
  // FALLBACK
  // ========================================

  return (
    <Login
      onLogin={handleLogin}
    />
  );
}
