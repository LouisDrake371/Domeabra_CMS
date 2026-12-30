
import { useRef, useState } from "react";

import {
  Church,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ArrowLeft,
  LoaderCircle,
} from "lucide-react";

import {
  changePasswordRequest,
  getApiErrorMessage,
  endAuthSession,
  getStoredUser,
  getAuthToken,
} from "../api/apiClient";

import "./ChangePassword.css";

// ==========================================
// PASSWORD CONFIGURATION
// ==========================================

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

const getPasswordBytes = (password) => {
  return new TextEncoder().encode(password).length;
};

// ==========================================
// PASSWORD STRENGTH INDICATOR
// ==========================================

const getPasswordStrength = (password) => {
  if (!password) {
    return {
      score: 0,
      label: "Not entered",
      className: "empty",
    };
  }

  let score = 0;

  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) &&
      /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9\s]/.test(password)) score++;

  if (
    password.length < MIN_PASSWORD_LENGTH ||
    getPasswordBytes(password) > MAX_PASSWORD_BYTES ||
    !password.trim()
  ) {
    return {
      score: 1,
      label: "Invalid password",
      className: "weak",
    };
  }

  if (score <= 2) {
    return {
      score,
      label: "Weak",
      className: "weak",
    };
  }

  if (score === 3) {
    return {
      score,
      label: "Fair",
      className: "fair",
    };
  }

  if (score === 4) {
    return {
      score,
      label: "Good",
      className: "good",
    };
  }

  return {
    score: 5,
    label: "Strong",
    className: "strong",
  };
};

// ==========================================
// REUSABLE PASSWORD FIELD
// ==========================================

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  placeholder,
  autoComplete,
  disabled,
}) {
  return (
    <div className="cp-field">
      <label htmlFor={id}>{label}</label>

      <div className="cp-input-wrapper">
        <Lock
          size={19}
          className="cp-input-icon"
          aria-hidden="true"
        />

        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          required
        />

        <button
          type="button"
          className="cp-visibility-button"
          onClick={onToggle}
          disabled={disabled}
          aria-label={
            visible
              ? `Hide ${label.toLowerCase()}`
              : `Show ${label.toLowerCase()}`
          }
          aria-pressed={visible}
        >
          {visible ? (
            <EyeOff size={19} />
          ) : (
            <Eye size={19} />
          )}
        </button>
      </div>
    </div>
  );
}

// ==========================================
// PASSWORD REQUIREMENT COMPONENT
// ==========================================

function PasswordRequirement({
  satisfied,
  children,
}) {
  return (
    <div
      className={`cp-requirement ${
        satisfied ? "satisfied" : ""
      }`}
    >
      {satisfied ? (
        <CheckCircle2 size={15} />
      ) : (
        <span className="cp-requirement-circle" />
      )}

      <span>{children}</span>
    </div>
  );
}

// ==========================================
// MAIN CHANGE PASSWORD COMPONENT
// ==========================================

export default function ChangePassword({
  mandatory = false,
  onCancel,
  onLogout,
  onPasswordChanged,
}) {
  const user = getStoredUser();

  const isMandatory =
    mandatory || user?.must_change_password === true;

  const [currentPassword, setCurrentPassword] =
    useState("");

  const [newPassword, setNewPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [showCurrentPassword, setShowCurrentPassword] =
    useState(false);

  const [showNewPassword, setShowNewPassword] =
    useState(false);

  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submittingRef = useRef(false);

  const strength = getPasswordStrength(newPassword);

  const passwordBytes = getPasswordBytes(newPassword);

  const hasMinimumLength =
    newPassword.length >= MIN_PASSWORD_LENGTH;

  const withinByteLimit =
    newPassword.length > 0 &&
    passwordBytes <= MAX_PASSWORD_BYTES;

  const hasNonWhitespace =
    newPassword.trim().length > 0;

  const differentPassword =
    newPassword.length > 0 &&
    newPassword !== currentPassword;

  const passwordsMatch =
    confirmPassword.length > 0 &&
    newPassword === confirmPassword;

  const canSubmit =
    currentPassword.length > 0 &&
    hasMinimumLength &&
    withinByteLimit &&
    hasNonWhitespace &&
    differentPassword &&
    passwordsMatch &&
    !loading;

  // ========================================
  // CLEAR PASSWORD FIELDS
  // ========================================

  const clearPasswordFields = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  };

  // ========================================
  // CLIENT-SIDE VALIDATION
  // ========================================

  const validateForm = () => {
    if (!currentPassword) {
      return "Current password is required.";
    }

    if (!newPassword.trim()) {
      return "New password is required.";
    }

    if (
      newPassword.length < MIN_PASSWORD_LENGTH
    ) {
      return (
        "New password must contain at least " +
        `${MIN_PASSWORD_LENGTH} characters.`
      );
    }

    if (passwordBytes > MAX_PASSWORD_BYTES) {
      return (
        "New password cannot exceed " +
        `${MAX_PASSWORD_BYTES} UTF-8 bytes.`
      );
    }

    if (newPassword === currentPassword) {
      return (
        "New password must differ from " +
        "your current password."
      );
    }

    if (newPassword !== confirmPassword) {
      return (
        "New password and confirmation " +
        "do not match."
      );
    }

    return null;
  };

  // ========================================
  // PASSWORD CHANGE SUBMISSION
  // ========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError("");

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    const requestToken = getAuthToken();

    if (!requestToken) {
      endAuthSession(
        "Your session has ended. Please log in again.",
        "SESSION_INVALID"
      );

      return;
    }

    submittingRef.current = true;
    setLoading(true);

    try {
      const response = await changePasswordRequest({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      if (
        response?.success !== true ||
        response?.requires_login !== true
      ) {
        throw new Error(
          "Unexpected password change response."
        );
      }

      clearPasswordFields();

      // Do not terminate a different session
      // if the authentication state has changed.
      if (getAuthToken() !== requestToken) {
        return;
      }

      const message =
        response.message ||
        "Password changed successfully. " +
        "Please log in again.";

      endAuthSession(
        message,
        "PASSWORD_CHANGED"
      );

      if (
        typeof onPasswordChanged === "function"
      ) {
        onPasswordChanged(message);
      }
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          "Unable to change your password."
        )
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // ========================================
  // LOGOUT HANDLER
  // ========================================

  const handleLogout = () => {
    if (submittingRef.current) {
      return;
    }

    clearPasswordFields();

    endAuthSession(
      "You have been signed out.",
      "USER_LOGOUT"
    );

    if (typeof onLogout === "function") {
      onLogout();
    }
  };

  // ========================================
  // CANCEL HANDLER
  // ========================================

  const handleCancel = () => {
    if (
      isMandatory ||
      submittingRef.current
    ) {
      return;
    }

    clearPasswordFields();

    if (typeof onCancel === "function") {
      onCancel();
    }
  };

  // ========================================
  // COMPONENT INTERFACE
  // ========================================

  return (
    <div className="cp-page">
      <div className="cp-card">

        {/* BRANDING */}

        <div className="cp-brand">
          <div className="cp-logo">
            <Church size={36} />
          </div>

          <h1>Domeabra Church</h1>

          <p>Church Management System</p>
        </div>

        <div className="cp-divider" />

        {/* PAGE HEADING */}

        <div className="cp-heading">
          <div className="cp-heading-icon">
            <KeyRound size={25} />
          </div>

          <h2>Change Password</h2>

          <p>
            Update your password to keep
            your account secure.
          </p>
        </div>

        {/* ACCOUNT INFORMATION */}

        {user && (
          <div className="cp-account">
            <ShieldCheck size={20} />

            <div className="cp-account-details">
              <strong>{user.full_name}</strong>

              <span>{user.email}</span>
            </div>

            <span className="cp-role">
              {user.role}
            </span>
          </div>
        )}

        {/* MANDATORY PASSWORD WARNING */}

        {isMandatory ? (
          <div
            className="cp-warning"
            role="alert"
          >
            <ShieldAlert size={23} />

            <div>
              <strong>
                Password Change Required
              </strong>

              <p>
                For security reasons, you must
                change your password before
                accessing your dashboard.
              </p>
            </div>
          </div>
        ) : (
          <div className="cp-information">
            <ShieldCheck size={21} />

            <p>
              Changing your password will sign
              you out of all existing sessions.
              You will need to log in again.
            </p>
          </div>
        )}

        {/* ERROR MESSAGE */}

        {error && (
          <div
            className="cp-error"
            role="alert"
          >
            <AlertCircle size={20} />

            <span>{error}</span>
          </div>
        )}

        {/* PASSWORD FORM */}

        <form
          className="cp-form"
          onSubmit={handleSubmit}
        >
          <PasswordField
            id="current-password"
            label="Current Password"
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(
                event.target.value
              );
              setError("");
            }}
            visible={showCurrentPassword}
            onToggle={() =>
              setShowCurrentPassword(
                (previous) => !previous
              )
            }
            placeholder="Enter current password"
            autoComplete="current-password"
            disabled={loading}
          />

          <PasswordField
            id="new-password"
            label="New Password"
            value={newPassword}
            onChange={(event) => {
              setNewPassword(
                event.target.value
              );
              setError("");
            }}
            visible={showNewPassword}
            onToggle={() =>
              setShowNewPassword(
                (previous) => !previous
              )
            }
            placeholder="Enter new password"
            autoComplete="new-password"
            disabled={loading}
          />

          {/* PASSWORD STRENGTH */}

          <div className="cp-strength">
            <div className="cp-strength-header">
              <span>Password strength</span>

              <strong
                className={
                  `cp-strength-label ` +
                  strength.className
                }
              >
                {strength.label}
              </strong>
            </div>

            <div
              className="cp-strength-bars"
              aria-hidden="true"
            >
              {Array.from(
                { length: 5 },
                (_, index) => (
                  <span
                    key={index}
                    className={
                      `cp-strength-bar ${
                        index < strength.score
                          ? strength.className
                          : ""
                      }`
                    }
                  />
                )
              )}
            </div>

            <div className="cp-byte-count">
              {passwordBytes} /{" "}
              {MAX_PASSWORD_BYTES} bytes
            </div>
          </div>

          {/* PASSWORD REQUIREMENTS */}

          <div className="cp-requirements">
            <h3>Password requirements</h3>

            <PasswordRequirement
              satisfied={hasMinimumLength}
            >
              At least 8 characters
            </PasswordRequirement>

            <PasswordRequirement
              satisfied={withinByteLimit}
            >
              No more than 72 UTF-8 bytes
            </PasswordRequirement>

            <PasswordRequirement
              satisfied={hasNonWhitespace}
            >
              Cannot contain only whitespace
            </PasswordRequirement>

            <PasswordRequirement
              satisfied={differentPassword}
            >
              Different from current password
            </PasswordRequirement>

            <p className="cp-password-tip">
              For better security, use a long,
              unique password that you do not
              use on other websites.
            </p>
          </div>

          {/* CONFIRM PASSWORD */}

          <PasswordField
            id="confirm-password"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(
                event.target.value
              );
              setError("");
            }}
            visible={showConfirmPassword}
            onToggle={() =>
              setShowConfirmPassword(
                (previous) => !previous
              )
            }
            placeholder="Confirm new password"
            autoComplete="new-password"
            disabled={loading}
          />

          {confirmPassword && (
            <div
              className={
                `cp-match-message ${
                  passwordsMatch
                    ? "matched"
                    : "unmatched"
                }`
              }
              aria-live="polite"
            >
              {passwordsMatch ? (
                <CheckCircle2 size={16} />
              ) : (
                <AlertCircle size={16} />
              )}

              <span>
                {passwordsMatch
                  ? "Passwords match."
                  : "Passwords do not match."}
              </span>
            </div>
          )}

          {/* SUBMIT BUTTON */}

          <button
            type="submit"
            className="cp-submit-button"
            disabled={!canSubmit}
          >
            {loading ? (
              <>
                <LoaderCircle
                  size={20}
                  className="cp-spinner"
                />

                Updating Password...
              </>
            ) : (
              <>
                <ShieldCheck size={20} />

                Update Password
              </>
            )}
          </button>
        </form>

        {/* NAVIGATION ACTIONS */}

        <div className="cp-actions">
          {!isMandatory &&
            typeof onCancel === "function" && (
              <button
                type="button"
                className="cp-cancel-button"
                onClick={handleCancel}
                disabled={loading}
              >
                <ArrowLeft size={18} />

                Back to Dashboard
              </button>
            )}

          <button
            type="button"
            className="cp-logout-button"
            onClick={handleLogout}
            disabled={loading}
          >
            <LogOut size={18} />

            Sign Out
          </button>
        </div>

        {/* FOOTER */}

        <div className="cp-footer">
          <ShieldCheck size={15} />

          <span>
            Domeabra Secure Account Management
          </span>
        </div>

        <p className="cp-copyright">
          © {new Date().getFullYear()}{" "}
          Domeabra Church
        </p>
      </div>
    </div>
  );
}
