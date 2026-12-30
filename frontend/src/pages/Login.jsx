
import { useRef, useState } from "react";

import {
  Mail,
  Lock,
  LogIn,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";

import {
  loginRequest,
  saveAuthSession,
  getApiErrorMessage,
} from "../api/apiClient";

import {
  useChurchBranding,
  ChurchBrandLogo,
} from "../components/ChurchBranding";

import "./Login.css";

// ==========================================
// MAIN LOGIN COMPONENT
// ==========================================

export default function Login({
  onLogin,
  sessionMessage = "",
  sessionMessageType = "info",
}) {
  const { churchName, logoSrc } = useChurchBranding();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showSessionMessage, setShowSessionMessage] =
    useState(true);

  const submittingRef = useRef(false);

  // ========================================
  // FORM VALIDATION
  // ========================================

  const validateForm = () => {
    const normalizedEmail =
      email.trim().toLowerCase();

    if (!normalizedEmail) {
      return "Email address is required.";
    }

    if (
      normalizedEmail.length > 150 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        normalizedEmail
      )
    ) {
      return "Please enter a valid email address.";
    }

    if (!password) {
      return "Password is required.";
    }

    return null;
  };

  // ========================================
  // LOGIN SUBMISSION
  // ========================================

  const handleLogin = async (event) => {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError("");
    setSuccess("");
    setShowSessionMessage(false);

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    submittingRef.current = true;
    setLoading(true);

    try {
      const normalizedEmail =
        email.trim().toLowerCase();

      const response = await loginRequest(
        normalizedEmail,
        password
      );

      const { token, user } = response;

      // ====================================
      // VALIDATE SERVER RESPONSE
      // ====================================

      if (
        response.success !== true ||
        typeof token !== "string" ||
        !token.trim() ||
        !user ||
        typeof user !== "object" ||
        !user.id ||
        !user.full_name ||
        !user.email ||
        !user.role ||
        user.is_active !== true ||
        typeof user.must_change_password !==
          "boolean"
      ) {
        throw new Error(
          "Invalid authentication response."
        );
      }

      const allowedRoles = [
        "admin",
        "pastor",
        "accountant",
        "secretary",
        "worker",
      ];

      if (!allowedRoles.includes(user.role)) {
        throw new Error(
          "Your account has an invalid role."
        );
      }

      if (typeof onLogin !== "function") {
        throw new Error(
          "Authentication handler is unavailable."
        );
      }

      // ====================================
      // SAVE AUTHENTICATION SESSION
      // ====================================

      saveAuthSession(token, user);

      setPassword("");
      setShowPassword(false);

      // ====================================
      // MANDATORY PASSWORD CHANGE DETECTION
      // ====================================

      if (user.must_change_password === true) {
        setSuccess(
          "Login successful. You must change " +
          "your password before continuing."
        );
      } else {
        setSuccess(
          `Welcome, ${user.full_name}!`
        );
      }

      // Pass authenticated user information
      // to the parent App component.

      onLogin(user);

    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          "Login failed. Please try again."
        )
      );

      setPassword("");
      setShowPassword(false);

    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // ========================================
  // INPUT CHANGE HANDLERS
  // ========================================

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    setError("");
    setSuccess("");
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    setError("");
    setSuccess("");
  };

  // ========================================
  // SESSION NOTIFICATION CLASS
  // ========================================

  const getSessionMessageClass = () => {
    if (sessionMessageType === "success") {
      return "login-success";
    }

    if (sessionMessageType === "error") {
      return "login-error";
    }

    return "login-session-message";
  };

  // ========================================
  // LOGIN INTERFACE
  // ========================================

  return (
    <div className="login-page">
      <div className="login-card">

        {/* DYNAMIC CHURCH BRANDING */}

        <div className="login-logo">
          <ChurchBrandLogo
            src={logoSrc}
            size={72}
            iconSize={38}
          />
        </div>

        <h1>{churchName}</h1>

        <p className="login-subtitle">
          Church Management System
        </p>

        {/* LOGIN HEADING */}

        <h2>Welcome Back</h2>

        <p className="login-description">
          Sign in to access your church
          management portal.
        </p>

        {/* SESSION NOTIFICATION */}

        {sessionMessage &&
          showSessionMessage &&
          !error &&
          !success && (
            <div
              className={getSessionMessageClass()}
              role={
                sessionMessageType === "error"
                  ? "alert"
                  : "status"
              }
            >
              {sessionMessage}
            </div>
          )}

        {/* LOGIN ERROR */}

        {error && (
          <div
            className="login-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {/* LOGIN SUCCESS */}

        {success && (
          <div
            className="login-success"
            role="status"
          >
            {success}
          </div>
        )}

        {/* LOGIN FORM */}

        <form onSubmit={handleLogin}>

          {/* EMAIL ADDRESS */}

          <label htmlFor="email">
            Email Address
          </label>

          <div className="input-wrapper">
            <Mail
              size={19}
              aria-hidden="true"
            />

            <input
              id="email"
              name="email"
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={handleEmailChange}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={150}
              disabled={loading}
              required
            />
          </div>

          {/* PASSWORD */}

          <label htmlFor="password">
            Password
          </label>

          <div className="input-wrapper">
            <Lock
              size={19}
              aria-hidden="true"
            />

            <input
              id="password"
              name="password"
              type={
                showPassword
                  ? "text"
                  : "password"
              }
              placeholder="Enter your password"
              value={password}
              onChange={handlePasswordChange}
              autoComplete="current-password"
              disabled={loading}
              required
            />

            {/* PASSWORD VISIBILITY */}

            <button
              type="button"
              className="login-password-toggle"
              onClick={() =>
                setShowPassword(
                  (previous) => !previous
                )
              }
              disabled={loading}
              aria-label={
                showPassword
                  ? "Hide password"
                  : "Show password"
              }
              aria-pressed={showPassword}
            >
              {showPassword ? (
                <EyeOff size={19} />
              ) : (
                <Eye size={19} />
              )}
            </button>
          </div>

          {/* LOGIN BUTTON */}

          <button
            className="login-button"
            type="submit"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? (
              <>
                <LoaderCircle
                  size={19}
                  className="login-spinner"
                />

                Signing in...
              </>
            ) : (
              <>
                <LogIn size={19} />

                Sign In
              </>
            )}
          </button>
        </form>

        {/* FOOTER */}

        <p className="login-footer">
          © {new Date().getFullYear()}{" "}
          {churchName}
        </p>

      </div>
    </div>
  );
}
