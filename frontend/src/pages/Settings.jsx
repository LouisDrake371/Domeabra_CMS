
import {
  UserRound,
  Mail,
  ShieldCheck,
  KeyRound,
  Lock,
  Clock,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Info,
  ArrowRight,
} from "lucide-react";

import {
  getStoredUser,
} from "../api/apiClient";

import "./Settings.css";

// ==========================================
// ROLE DISPLAY CONFIGURATION
// ==========================================

const ROLE_LABELS = {
  admin: "Administrator",
  pastor: "Pastor",
  accountant: "Accountant",
  secretary: "Secretary",
  worker: "Worker",
};

// ==========================================
// DATE AND TIME FORMATTING
// ==========================================

const formatDateTime = (value) => {
  if (!value) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(date);
};

// ==========================================
// GENERATE USER INITIALS
// ==========================================

const getInitials = (fullName) => {
  if (
    typeof fullName !== "string" ||
    !fullName.trim()
  ) {
    return "U";
  }

  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name.charAt(0))
    .join("")
    .toUpperCase();
};

// ==========================================
// REUSABLE PROFILE FIELD
// ==========================================

function ProfileField({
  icon: Icon,
  label,
  value,
}) {
  return (
    <div className="settings-profile-field">
      <div className="settings-field-icon">
        <Icon size={19} aria-hidden="true" />
      </div>

      <div className="settings-field-content">
        <span>{label}</span>

        <strong>
          {value ?? "Not available"}
        </strong>
      </div>
    </div>
  );
}

// ==========================================
// REUSABLE SECURITY RECORD
// ==========================================

function SecurityRecord({
  icon: Icon,
  label,
  value,
}) {
  return (
    <div className="settings-security-record">
      <div className="settings-record-label">
        <Icon size={18} aria-hidden="true" />

        <span>{label}</span>
      </div>

      <strong>
        {value ?? "Not available"}
      </strong>
    </div>
  );
}

// ==========================================
// MAIN SETTINGS COMPONENT
// ==========================================

export default function Settings({
  onChangePassword,
}) {
  const user = getStoredUser();

  // ========================================
  // INVALID ACCOUNT FALLBACK
  // ========================================

  if (!user || !user.id) {
    return (
      <div className="settings-page">
        <div
          className="settings-error"
          role="alert"
        >
          <AlertCircle size={24} />

          <div>
            <strong>
              Account Information Unavailable
            </strong>

            <p>
              Your account information could
              not be loaded. Please sign out
              and log in again.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ========================================
  // ACCOUNT INFORMATION
  // ========================================

  const userRole =
    typeof user.role === "string"
      ? user.role.toLowerCase()
      : "";

  const roleLabel =
    ROLE_LABELS[userRole] ||
    "Unknown role";

  const isActive =
    user.is_active === true;

  const passwordChangeRequired =
    user.must_change_password === true;

  const initials = getInitials(
    user.full_name
  );

  const canChangePassword =
    isActive &&
    typeof onChangePassword === "function";

  // ========================================
  // CHANGE PASSWORD HANDLER
  // ========================================

  const handleChangePassword = () => {
    if (!canChangePassword) {
      return;
    }

    onChangePassword();
  };

  // ========================================
  // SETTINGS INTERFACE
  // ========================================

  return (
    <div className="settings-page">

      {/* PAGE HEADING */}

      <section className="settings-heading">
        <h1>Account Settings</h1>

        <p>
          Manage your personal account
          information and security preferences.
        </p>
      </section>

      {/* ACCOUNT PROFILE CARD */}

      <section className="settings-card">

        <div className="settings-card-header">
          <div className="settings-card-icon">
            <UserRound size={23} />
          </div>

          <div>
            <h2>Account Profile</h2>

            <p>
              Your registered Domeabra account
              information.
            </p>
          </div>
        </div>

        <div className="settings-divider" />

        {/* PROFILE SUMMARY */}

        <div className="settings-profile-summary">

          <div
            className="settings-avatar"
            aria-hidden="true"
          >
            {initials}
          </div>

          <div className="settings-profile-identity">

            <h3>
              {user.full_name || "User"}
            </h3>

            <p>{roleLabel}</p>

            <div className="settings-profile-badges">

              <span
                className={
                  `settings-status-badge ${
                    isActive
                      ? "active"
                      : "inactive"
                  }`
                }
              >
                {isActive ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <AlertCircle size={14} />
                )}

                {isActive
                  ? "Active Account"
                  : "Inactive Account"}
              </span>

              <span
                className={
                  `settings-role-badge ` +
                  userRole
                }
              >
                {roleLabel}
              </span>

            </div>
          </div>
        </div>

        <div className="settings-divider" />

        {/* PROFILE INFORMATION GRID */}

        <div className="settings-profile-grid">

          <ProfileField
            icon={UserRound}
            label="Full Name"
            value={user.full_name}
          />

          <ProfileField
            icon={Mail}
            label="Email Address"
            value={user.email}
          />

          <ProfileField
            icon={ShieldCheck}
            label="Account Role"
            value={roleLabel}
          />

          <ProfileField
            icon={CheckCircle2}
            label="Account Status"
            value={
              isActive
                ? "Active"
                : "Inactive"
            }
          />

          <ProfileField
            icon={CalendarDays}
            label="Account Created"
            value={formatDateTime(
              user.created_at
            )}
          />

          <ProfileField
            icon={Clock}
            label="Last Successful Login"
            value={formatDateTime(
              user.last_login_at
            )}
          />

        </div>

        {/* READ-ONLY PROFILE INFORMATION */}

        <div className="settings-notice">
          <Info size={19} />

          <p>
            Account profile information is
            managed by your system administrator.
            Contact the administrator if any
            information needs to be updated.
          </p>
        </div>

      </section>

      {/* ACCOUNT SECURITY CARD */}

      <section className="settings-card">

        <div className="settings-card-header">

          <div className="settings-card-icon">
            <ShieldCheck size={23} />
          </div>

          <div>
            <h2>Account Security</h2>

            <p>
              Manage your password and protect
              your account.
            </p>
          </div>

        </div>

        <div className="settings-divider" />

        {/* PASSWORD CHANGE REQUIREMENT */}

        {passwordChangeRequired && (
          <div
            className="settings-warning"
            role="alert"
          >
            <AlertCircle size={21} />

            <div>
              <strong>
                Password Change Required
              </strong>

              <p>
                You must update your password
                before continuing to use
                your account.
              </p>
            </div>
          </div>
        )}

        {/* PASSWORD MANAGEMENT */}

        <div className="settings-password-section">

          <div className="settings-password-icon">
            <KeyRound size={27} />
          </div>

          <div className="settings-password-content">

            <h3>Password Management</h3>

            <p>
              Use a strong, unique password
              to protect your Domeabra account.
              Change it if you believe it has
              been compromised.
            </p>

            <button
              type="button"
              className="settings-change-password"
              onClick={handleChangePassword}
              disabled={!canChangePassword}
            >
              <Lock size={18} />

              <span>Change Password</span>

              <ArrowRight size={17} />
            </button>

            {!canChangePassword && (
              <p className="settings-unavailable">
                Password management is
                currently unavailable.
              </p>
            )}

          </div>
        </div>

        <div className="settings-divider" />

        {/* SECURITY RECORDS */}

        <div className="settings-security-records">

          <SecurityRecord
            icon={KeyRound}
            label="Last Password Change"
            value={formatDateTime(
              user.password_changed_at
            )}
          />

          <SecurityRecord
            icon={Clock}
            label="Last Successful Login"
            value={formatDateTime(
              user.last_login_at
            )}
          />

          <SecurityRecord
            icon={ShieldCheck}
            label="Password Change Required"
            value={
              passwordChangeRequired
                ? "Yes"
                : "No"
            }
          />

        </div>

        {/* SESSION INVALIDATION NOTICE */}

        <div className="settings-notice">

          <Info size={20} />

          <div>
            <strong>
              Authentication Session Security
            </strong>

            <p>
              Changing your password will
              invalidate all existing authentication
              tokens. You will be signed out
              and required to log in again
              using your new password.
            </p>
          </div>

        </div>

      </section>

      {/* SECURITY RECOMMENDATIONS */}

      <section className="settings-card">

        <div className="settings-card-header">

          <div className="settings-card-icon">
            <Lock size={23} />
          </div>

          <div>
            <h2>Security Recommendations</h2>

            <p>
              Recommended practices for
              protecting your account.
            </p>
          </div>

        </div>

        <div className="settings-divider" />

        <div className="settings-security-tips">

          <div className="settings-tip">
            <CheckCircle2 size={19} />

            <span>
              Use a long and unique password
              for your Domeabra account.
            </span>
          </div>

          <div className="settings-tip">
            <CheckCircle2 size={19} />

            <span>
              Never share your login credentials
              with another person.
            </span>
          </div>

          <div className="settings-tip">
            <CheckCircle2 size={19} />

            <span>
              Sign out after using a shared
              or public computer.
            </span>
          </div>

          <div className="settings-tip">
            <CheckCircle2 size={19} />

            <span>
              Change your password immediately
              if you suspect unauthorized access.
            </span>
          </div>

          <div className="settings-tip">
            <CheckCircle2 size={19} />

            <span>
              Report suspicious account activity
              to your system administrator.
            </span>
          </div>

        </div>

      </section>

      {/* SETTINGS FOOTER */}

      <div className="settings-footer">
        <ShieldCheck size={16} />

        <span>
          Domeabra Church Management System
          — Account Security
        </span>
      </div>

    </div>
  );
}
