import { useEffect, useRef, useState } from "react";
import {
  Church,
  Image,
  FileText,
  Settings2,
  ShieldCheck,
  Save,
  RefreshCw,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Upload,
  Trash2,
  X,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
} from "../api/apiClient";

import "./ChurchSettings.css";

// ==========================================
// FORM CONFIGURATION
// ==========================================

const FIELDS = {
  church_name: {
    label: "Church name",
    max: 150,
    required: true,
  },
  church_motto: {
    label: "Church motto",
    max: 255,
  },
  address: {
    label: "Church address",
    max: 1000,
    multiline: true,
  },
  phone: {
    label: "Phone number",
    max: 30,
  },
  email: {
    label: "Email address",
    max: 150,
  },
  website: {
    label: "Website",
    max: 255,
  },
  report_footer: {
    label: "Report footer",
    max: 300,
    multiline: true,
  },
};

const KEYS = Object.keys(FIELDS);

const EMPTY_FORM = Object.fromEntries(
  KEYS.map((key) => [key, ""])
);

const MAX_LOGO_SIZE = 2 * 1024 * 1024;

const LOGO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
];

const MANAGED_LOGO =
  /^\/uploads\/church-logos\/logo-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const toForm = (settings) =>
  Object.fromEntries(
    KEYS.map((key) => [
      key,
      settings?.[key] ?? "",
    ])
  );

function validWebsite(value) {
  if (
    !/^https:\/\//i.test(value) ||
    /\s|\\/.test(value)
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      url.href.length <= 255
    );
  } catch {
    return false;
  }
}

function normalize(key, value) {
  const text = String(value ?? "").trim();

  if (!text) return null;

  if (key === "email") {
    return text.toLowerCase();
  }

  if (
    key === "website" &&
    validWebsite(text)
  ) {
    return new URL(text).href;
  }

  return text;
}

// ==========================================
// FORM VALIDATION
// ==========================================

function validate(form) {
  const errors = {};

  for (const key of KEYS) {
    const config = FIELDS[key];
    const raw = String(form[key] ?? "");
    const value = raw.trim();

    const invalid = config.multiline
      ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/
      : /[\u0000-\u001F\u007F]/;

    if (invalid.test(raw)) {
      errors[key] =
        config.label + " contains invalid characters.";
    } else if (!value) {
      if (config.required) {
        errors[key] = config.label + " is required.";
      }
    } else if (value.length > config.max) {
      errors[key] = config.label + " is too long.";
    } else if (
      key === "email" &&
      !/^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(value)
    ) {
      errors[key] = "Enter a valid email address.";
    } else if (
      key === "phone" &&
      (
        !/^\+?[0-9() .-]+$/.test(value) ||
        !/^\d{7,15}$/.test(value.replace(/\D/g, ""))
      )
    ) {
      errors[key] =
        "Enter a valid phone number with 7 to 15 digits.";
    } else if (
      key === "website" &&
      !validWebsite(value)
    ) {
      errors[key] = "Enter a valid HTTPS website URL.";
    }
  }

  return errors;
}

// ==========================================
// RESOLVE MANAGED CHURCH LOGO URL
// ==========================================

function managedLogoUrl(path) {
  if (
    typeof path !== "string" ||
    !MANAGED_LOGO.test(path)
  ) {
    return "";
  }

  try {
    const base = new URL(
      apiClient.defaults.baseURL || "/api",
      window.location.origin
    );

    if (
      !["http:", "https:"].includes(base.protocol)
    ) {
      return "";
    }

    return new URL(path, base.origin).href;
  } catch {
    return "";
  }
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(date);
}

function readSettings(data) {
  if (
    data?.success !== true ||
    data.settings?.id == null ||
    typeof data.settings.church_name !== "string"
  ) {
    throw new Error(
      "Invalid church settings response."
    );
  }

  return data.settings;
}

const errorMessage = (error, fallback) =>
  getApiErrorMessage(error, fallback) || fallback;

// ==========================================
// REUSABLE SETTINGS FIELD
// ==========================================

function SettingsField({
  name,
  form,
  errors,
  onChange,
  disabled,
  type = "text",
  placeholder,
  help,
  fullWidth = false,
}) {
  const config = FIELDS[name];
  const id = "church-settings-" + name;

  const props = {
    id,
    name,
    value: form[name],
    disabled,
    placeholder,
    maxLength: config.max,
    required: !!config.required,

    onChange: (event) =>
      onChange(name, event.target.value),

    "aria-invalid": Boolean(errors[name]),

    "aria-describedby":
      [
        help ? id + "-help" : "",
        errors[name] ? id + "-error" : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  };

  return (
    <div
      className={
        "church-settings-field" +
        (
          fullWidth
            ? " church-settings-field-full"
            : ""
        )
      }
    >
      <label htmlFor={id}>
        {config.label}

        {config.required && (
          <span className="church-settings-required">
            {" "}*
          </span>
        )}
      </label>

      {config.multiline ? (
        <textarea {...props} rows={3} />
      ) : (
        <input
          {...props}
          type={type}
          autoComplete={
            type === "email"
              ? "email"
              : type === "tel"
              ? "tel"
              : "off"
          }
        />
      )}

      {help && (
        <small
          id={id + "-help"}
          className="church-settings-help"
        >
          {help}
        </small>
      )}

      {errors[name] && (
        <small
          id={id + "-error"}
          className="church-settings-field-error"
          role="alert"
        >
          {errors[name]}
        </small>
      )}
    </div>
  );
}

// ==========================================
// LOGO PREVIEW COMPONENT
// ==========================================

function LogoPreview({ src }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="church-settings-logo-box">
      {src && !failed ? (
        <img
          src={src}
          alt="Church logo preview"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Image
          size={38}
          aria-label={
            failed
              ? "Logo preview unavailable"
              : "No logo"
          }
        />
      )}
    </div>
  );
}

// ==========================================
// MAIN CHURCH SETTINGS COMPONENT
// ==========================================

export default function ChurchSettings() {
  const user = getStoredUser();

  const canAccess =
    user?.role === "admin" &&
    user?.is_active === true &&
    !user?.must_change_password;

  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({
    ...EMPTY_FORM,
  });

  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState({});

  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);

  const request = useRef(null);
  const fileInput = useRef(null);

  const savedForm = toForm(settings);

  const hasChanges =
    !!settings &&
    KEYS.some(
      (key) => form[key] !== savedForm[key]
    );

  const busy = loading || !!operation;

  const logoSrc = managedLogoUrl(
    settings?.logo_url
  );

  const previewSrc =
    file && preview?.file === file
      ? preview.url
      : file
      ? ""
      : logoSrc;

  // ==========================================
  // CREATE AND CLEAN UP LOCAL LOGO PREVIEW
  // ==========================================

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }

    const url = URL.createObjectURL(file);

    setPreview({
      file,
      url,
    });

    return () => URL.revokeObjectURL(url);
  }, [file]);

  // ==========================================
  // LOAD CHURCH SETTINGS
  // ==========================================

  useEffect(() => {
    const controller = new AbortController();

    setSettings(null);
    setForm({ ...EMPTY_FORM });
    setFile(null);
    setLoadError("");
    setError("");
    setMessage("");
    setErrors({});

    if (!canAccess) {
      setLoading(false);

      return () => controller.abort();
    }

    setLoading(true);

    const loadSettings = async () => {
      try {
        const response = await apiClient.get(
          "/church-settings",
          {
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        const data = readSettings(response.data);

        setSettings(data);
        setForm(toForm(data));
      } catch (err) {
        if (!controller.signal.aborted) {
          setLoadError(
            errorMessage(
              err,
              "Unable to load church settings."
            )
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadSettings();

    return () => controller.abort();
  }, [canAccess, refreshKey]);

  // Cancel pending operations on unmount.

  useEffect(() => {
    setOperation("");

    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [canAccess]);

  // ==========================================
  // CLEAR FEEDBACK
  // ==========================================

  function clearFeedback() {
    setError("");
    setMessage("");
  }

  // ==========================================
  // HANDLE FORM CHANGES
  // ==========================================

  function handleChange(key, value) {
    if (busy || request.current) return;

    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [key]: "",
    }));

    clearFeedback();
  }

  function discard() {
    if (
      busy ||
      request.current ||
      !settings
    ) {
      return;
    }

    setForm(toForm(settings));
    setErrors({});
    clearFeedback();
  }

  function refresh() {
    if (
      busy ||
      request.current ||
      hasChanges ||
      file
    ) {
      return;
    }

    setRefreshKey(
      (previous) => previous + 1
    );
  }

  // ==========================================
  // SELECT AND VALIDATE CHURCH LOGO
  // ==========================================

  function chooseLogo(event) {
    const selected = event.target.files?.[0];

    event.target.value = "";

    if (
      !selected ||
      busy ||
      request.current
    ) {
      return;
    }

    clearFeedback();
    setFile(null);

    if (!LOGO_TYPES.includes(selected.type)) {
      setError(
        "Select a PNG, JPEG or WebP image."
      );

      return;
    }

    if (
      selected.size === 0 ||
      selected.size > MAX_LOGO_SIZE
    ) {
      setError(
        "The logo must be a non-empty image no larger than 2 MB."
      );

      return;
    }

    setFile(selected);
  }

  // ==========================================
  // SECURE SETTINGS AND LOGO OPERATIONS
  // ==========================================

  async function mutate(kind, payload) {
    if (
      !canAccess ||
      !settings ||
      busy ||
      request.current
    ) {
      return;
    }

    const controller = new AbortController();

    request.current = controller;
    setOperation(kind);
    clearFeedback();

    try {
      let response;

      if (kind === "save") {
        response = await apiClient.patch(
          "/church-settings",
          payload,
          {
            signal: controller.signal,
          }
        );
      } else if (kind === "upload") {
        response = await apiClient.post(
          "/church-logo",
          payload,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
            signal: controller.signal,
          }
        );
      } else {
        response = await apiClient.delete(
          "/church-logo",
          {
            signal: controller.signal,
          }
        );
      }

      if (controller.signal.aborted) return;

      const updated = readSettings(response.data);

      setSettings(updated);

      if (kind === "save") {
        setForm(toForm(updated));
        setErrors({});
      } else {
        // Preserve unsaved profile changes
        // when uploading or removing a logo.

        setForm((previous) => {
          const next = toForm(updated);

          for (const key of KEYS) {
            if (
              previous[key] !== savedForm[key]
            ) {
              next[key] = previous[key];
            }
          }

          return next;
        });

        setFile(null);
      }

      setMessage(
        response.data.message ||
          "Church settings updated successfully."
      );

      window.dispatchEvent(
        new Event("domeabra:branding-updated")
      );

    } catch (err) {
      if (controller.signal.aborted) return;

      if (
        [401, 403].includes(
          err.response?.status
        )
      ) {
        setSettings(null);
        setForm({ ...EMPTY_FORM });
        setFile(null);
        setErrors({});

        setLoadError(
          errorMessage(
            err,
            "You no longer have access to church settings."
          )
        );
      } else {
        setError(
          errorMessage(
            err,
            "Unable to complete the requested operation."
          )
        );
      }
    } finally {
      if (request.current === controller) {
        request.current = null;

        if (!controller.signal.aborted) {
          setOperation("");
        }
      }
    }
  }

  // ==========================================
  // SAVE CHURCH PROFILE
  // ==========================================

  function saveSettings(event) {
    event.preventDefault();

    if (
      !canAccess ||
      !settings ||
      busy ||
      request.current
    ) {
      return;
    }

    clearFeedback();

    const validationErrors = validate(form);

    setErrors(validationErrors);

    if (Object.keys(validationErrors).length) {
      setError(
        "Please correct the highlighted fields before saving."
      );

      return;
    }

    const payload = {};

    for (const key of KEYS) {
      const next = normalize(key, form[key]);

      if (next !== (settings[key] ?? null)) {
        payload[key] = next;
      }
    }

    if (!Object.keys(payload).length) {
      setForm(toForm(settings));

      setMessage(
        "No changes were necessary."
      );

      return;
    }

    mutate("save", payload);
  }

  // ==========================================
  // UPLOAD CHURCH LOGO
  // ==========================================

  function uploadLogo() {
    if (
      !file ||
      busy ||
      request.current
    ) {
      return;
    }

    const data = new FormData();

    data.append("logo", file);

    mutate("upload", data);
  }

  // ==========================================
  // REMOVE CHURCH LOGO
  // ==========================================

  function removeLogo() {
    if (
      !settings?.logo_url ||
      busy ||
      request.current
    ) {
      return;
    }

    if (
      window.confirm(
        "Remove the saved church logo?"
      )
    ) {
      mutate("remove");
    }
  }

  // ==========================================
  // RESTRICT UNAUTHORIZED USERS
  // ==========================================

  if (!canAccess) {
    return (
      <section className="church-settings-page">
        <div
          className="church-settings-empty"
          role="alert"
        >
          <ShieldCheck size={42} />

          <h2>Access Denied</h2>

          <p>
            Only active administrators can
            manage church settings.
          </p>
        </div>
      </section>
    );
  }

  const fieldProps = {
    form,
    errors,
    onChange: handleChange,
    disabled: busy,
  };

  // ==========================================
  // CHURCH SETTINGS INTERFACE
  // ==========================================

  return (
    <div className="church-settings-page">

      {/* PAGE HEADER */}

      <header className="church-settings-header">
        <div className="church-settings-heading">
          <div className="church-settings-heading-icon">
            <Church size={28} />
          </div>

          <div>
            <h1>Church Settings</h1>

            <p>
              Manage the church profile and
              report branding.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="church-settings-btn-secondary"
          onClick={refresh}
          disabled={
            busy ||
            hasChanges ||
            !!file
          }
        >
          <RefreshCw size={18} />

          Refresh
        </button>
      </header>

      {/* LOADING STATE */}

      {loading && (
        <div
          className="church-settings-loading"
          role="status"
        >
          <Loader2
            size={26}
            className="church-settings-spinner"
          />

          Loading church settings...
        </div>
      )}

      {/* LOAD ERROR */}

      {!loading && loadError && (
        <div
          className="church-settings-alert church-settings-error"
          role="alert"
        >
          <AlertCircle size={20} />

          <span>{loadError}</span>

          <button
            type="button"
            className="church-settings-btn-secondary"
            onClick={refresh}
            disabled={busy}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && settings && (
        <form
          className="church-settings-form"
          onSubmit={saveSettings}
          noValidate
        >

          {/* SUCCESS MESSAGE */}

          {message && (
            <div
              className="church-settings-alert church-settings-success"
              role="status"
            >
              <CheckCircle2 size={20} />

              {message}
            </div>
          )}

          {/* ERROR MESSAGE */}

          {error && (
            <div
              className="church-settings-alert church-settings-error"
              role="alert"
            >
              <AlertCircle size={20} />

              {error}
            </div>
          )}

          {/* CHURCH PROFILE */}

          <section className="church-settings-card">
            <div className="church-settings-card-heading">
              <Church size={23} />

              <h2>Church Profile</h2>
            </div>

            <div className="church-settings-grid">

              <SettingsField
                {...fieldProps}
                name="church_name"
                placeholder="Enter church name"
              />

              <SettingsField
                {...fieldProps}
                name="church_motto"
                placeholder="Enter church motto"
              />

              <SettingsField
                {...fieldProps}
                name="address"
                placeholder="Enter church address"
                fullWidth
              />

              <SettingsField
                {...fieldProps}
                name="phone"
                type="tel"
                placeholder="+233..."
              />

              <SettingsField
                {...fieldProps}
                name="email"
                type="email"
                placeholder="office@example.com"
              />

              <SettingsField
                {...fieldProps}
                name="website"
                type="url"
                placeholder="https://example.com"
                help="Use an official HTTPS website address."
                fullWidth
              />

            </div>
          </section>

          {/* CHURCH LOGO AND REPORT BRANDING */}

          <section className="church-settings-card">
            <div className="church-settings-card-heading">
              <FileText size={23} />

              <h2>Report Branding</h2>
            </div>

            <div className="church-settings-grid">

              <div className="church-settings-logo church-settings-field-full">

                <LogoPreview
                  key={previewSrc}
                  src={previewSrc}
                />

                <div className="church-settings-logo-info">
                  <strong>
                    {file
                      ? "New logo preview"
                      : "Church logo"}
                  </strong>

                  <p>
                    PNG, JPEG or WebP.
                    Maximum file size: 2 MB.
                  </p>

                  <p>
                    {file
                      ? file.name
                      : logoSrc
                      ? "Saved church logo"
                      : "No managed logo configured."}
                  </p>

                  {settings.logo_url &&
                    !logoSrc &&
                    !file && (
                      <p>
                        Replace or remove the
                        previous logo URL to use
                        managed image storage.
                      </p>
                    )}

                  <input
                    ref={fileInput}
                    type="file"
                    accept={LOGO_TYPES.join(",")}
                    onChange={chooseLogo}
                    disabled={busy}
                    hidden
                  />

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >

                    {/* CHOOSE IMAGE */}

                    <button
                      type="button"
                      className="church-settings-btn-secondary"
                      onClick={() =>
                        fileInput.current?.click()
                      }
                      disabled={busy}
                    >
                      <Image size={17} />

                      Choose image
                    </button>

                    {/* UPLOAD AND CANCEL */}

                    {file && (
                      <>
                        <button
                          type="button"
                          className="church-settings-btn-primary"
                          onClick={uploadLogo}
                          disabled={busy}
                        >
                          {operation === "upload" ? (
                            <Loader2
                              size={17}
                              className="church-settings-spinner"
                            />
                          ) : (
                            <Upload size={17} />
                          )}

                          {operation === "upload"
                            ? "Uploading..."
                            : "Upload logo"}
                        </button>

                        <button
                          type="button"
                          className="church-settings-btn-secondary"
                          onClick={() => {
                            setFile(null);
                            clearFeedback();
                          }}
                          disabled={busy}
                        >
                          <X size={17} />

                          Cancel
                        </button>
                      </>
                    )}

                    {/* REMOVE SAVED LOGO */}

                    {settings.logo_url && !file && (
                      <button
                        type="button"
                        className="church-settings-btn-secondary"
                        onClick={removeLogo}
                        disabled={busy}
                      >
                        {operation === "remove" ? (
                          <Loader2
                            size={17}
                            className="church-settings-spinner"
                          />
                        ) : (
                          <Trash2 size={17} />
                        )}

                        {operation === "remove"
                          ? "Removing..."
                          : "Remove logo"}
                      </button>
                    )}

                  </div>

                  <small className="church-settings-help">
                    Logo changes are saved immediately
                    after upload or removal.
                  </small>

                </div>
              </div>

              {/* REPORT FOOTER */}

              <SettingsField
                {...fieldProps}
                name="report_footer"
                placeholder="Enter the footer for generated reports"
                help="Used in generated PDF reports."
                fullWidth
              />

            </div>

            {/* REPORT BRANDING PREVIEW */}

            <div className="church-settings-report-preview">
              <h3>Report branding preview</h3>

              {previewSrc && (
                <LogoPreview
                  key={"report-" + previewSrc}
                  src={previewSrc}
                />
              )}

              <div className="church-settings-report-name">
                {form.church_name.trim() ||
                  "Church name"}
              </div>

              {form.church_motto.trim() && (
                <p>
                  {form.church_motto.trim()}
                </p>
              )}

              <p>
                <strong>
                  Membership Report
                </strong>
              </p>

              <div className="church-settings-preview-divider" />

              {form.report_footer.trim() && (
                <small>
                  {form.report_footer.trim()}
                </small>
              )}
            </div>
          </section>

          {/* SYSTEM CONFIGURATION */}

          <section className="church-settings-card">
            <div className="church-settings-card-heading">
              <Settings2 size={23} />

              <h2>System Configuration</h2>
            </div>

            <div className="church-settings-grid">

              <div className="church-settings-field">
                <label htmlFor="church-settings-currency">
                  Currency
                </label>

                <input
                  id="church-settings-currency"
                  value={settings.currency || ""}
                  readOnly
                  className="church-settings-readonly"
                />

                <small className="church-settings-help">
                  Ghana Cedi (GHS)
                </small>
              </div>

              <div className="church-settings-field">
                <label htmlFor="church-settings-timezone">
                  Timezone
                </label>

                <input
                  id="church-settings-timezone"
                  value={settings.timezone || ""}
                  readOnly
                  className="church-settings-readonly"
                />

                <small className="church-settings-help">
                  Ghana local timezone
                </small>
              </div>

            </div>

            <div className="church-settings-info">
              <ShieldCheck size={19} />

              <span>
                Currency and timezone are fixed
                to preserve financial and reporting
                consistency.
              </span>
            </div>
          </section>

          {/* CONFIGURATION DETAILS */}

          <section className="church-settings-card">
            <div className="church-settings-card-heading">
              <ShieldCheck size={23} />

              <h2>Configuration Details</h2>
            </div>

            <dl className="church-settings-metadata">
              <div>
                <dt>Created</dt>

                <dd>
                  {formatDate(settings.created_at)}
                </dd>
              </div>

              <div>
                <dt>Last updated</dt>

                <dd>
                  {formatDate(settings.updated_at)}
                </dd>
              </div>

              <div>
                <dt>Updated by</dt>

                <dd>
                  {settings.updated_by_name ||
                    "System / not recorded"}
                </dd>
              </div>
            </dl>
          </section>

          {/* SAVE AND DISCARD ACTIONS */}

          <div className="church-settings-actions">
            <p
              className="church-settings-change-status"
              role="status"
            >
              {hasChanges
                ? "You have unsaved profile changes."
                : file
                ? "A logo is waiting to be uploaded."
                : "All changes saved."}
            </p>

            <button
              type="button"
              className="church-settings-btn-secondary"
              onClick={discard}
              disabled={!hasChanges || busy}
            >
              <RotateCcw size={18} />

              Discard changes
            </button>

            <button
              type="submit"
              className="church-settings-btn-primary"
              disabled={!hasChanges || busy}
            >
              {operation === "save" ? (
                <Loader2
                  size={18}
                  className="church-settings-spinner"
                />
              ) : (
                <Save size={18} />
              )}

              {operation === "save"
                ? "Saving..."
                : "Save settings"}
            </button>
          </div>

        </form>
      )}
    </div>
  );
}