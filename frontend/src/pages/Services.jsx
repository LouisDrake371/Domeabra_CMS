import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  CalendarDays,
  Plus,
  Search,
  RefreshCw,
  X,
  Clock,
  MapPin,
} from "lucide-react";

import apiClient, {
  getApiErrorMessage,
} from "../api/apiClient";

import "./Services.css";

// ==========================================
// EMPTY SERVICE FORM
// ==========================================

const emptyForm = {
  service_name: "",
  service_date: "",
  start_time: "",
  end_time: "",
  location: "",
  description: "",
};

const formatDate = (value) =>
  value ? String(value).slice(0, 10) : "";

// ==========================================
// MAIN SERVICES COMPONENT
// ==========================================

export default function Services() {
  const [services, setServices] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);
  const fetchControllerRef = useRef(null);
  const saveControllerRef = useRef(null);
  const savingRef = useRef(false);

  // ==========================================
  // FETCH SERVICES
  // CENTRALIZED API CLIENT
  // ==========================================

  const fetchServices = useCallback(async () => {
    if (!mountedRef.current) return;

    fetchControllerRef.current?.abort();

    const controller = new AbortController();

    fetchControllerRef.current = controller;

    setLoading(true);
    setError("");

    try {
      const response = await apiClient.get(
        "/services",
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      setServices(
        Array.isArray(response.data.services)
          ? response.data.services
          : []
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        err.code === "ERR_CANCELED"
      ) {
        return;
      }

      setServices([]);

      setError(
        getApiErrorMessage(
          err,
          "Unable to load church services."
        )
      );
    } finally {
      if (
        mountedRef.current &&
        fetchControllerRef.current === controller &&
        !controller.signal.aborted
      ) {
        setLoading(false);
        fetchControllerRef.current = null;
      }
    }
  }, []);

  // ==========================================
  // INITIAL LOAD AND CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    fetchServices();

    return () => {
      mountedRef.current = false;

      fetchControllerRef.current?.abort();
      saveControllerRef.current?.abort();

      fetchControllerRef.current = null;
      saveControllerRef.current = null;
    };
  }, [fetchServices]);

  // ==========================================
  // HANDLE FORM INPUT
  // ==========================================

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ==========================================
  // OPEN CREATE SERVICE FORM
  // ==========================================

  const handleOpenForm = () => {
    if (savingRef.current) return;

    setError("");
    setMessage("");
    setForm({ ...emptyForm });
    setShowForm(true);
  };

  // ==========================================
  // CLOSE CREATE SERVICE FORM
  // ==========================================

  const handleCloseForm = () => {
    if (savingRef.current) return;

    setShowForm(false);
    setError("");
  };

  // ==========================================
  // CREATE CHURCH SERVICE
  // CENTRALIZED API CLIENT
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;

    savingRef.current = true;

    const controller = new AbortController();

    saveControllerRef.current = controller;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await apiClient.post(
        "/services",
        form,
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      setMessage(
        "Church service created successfully."
      );

      setShowForm(false);
      setForm({ ...emptyForm });

      await fetchServices();
    } catch (err) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        err.code === "ERR_CANCELED"
      ) {
        return;
      }

      setError(
        getApiErrorMessage(
          err,
          "Unable to create church service."
        )
      );
    } finally {
      savingRef.current = false;

      if (
        saveControllerRef.current === controller
      ) {
        saveControllerRef.current = null;
      }

      if (
        mountedRef.current &&
        !controller.signal.aborted
      ) {
        setSaving(false);
      }
    }
  };

  // ==========================================
  // SEARCH CHURCH SERVICES
  // ==========================================

  const filteredServices = services.filter(
    (service) => {
      const searchable = [
        service.service_name,
        service.service_date,
        service.location,
        service.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchable.includes(
        search.toLowerCase().trim()
      );
    }
  );

  // ==========================================
  // RENDER SERVICES PAGE
  // ==========================================

  return (
    <div className="services-page">

      {/* PAGE HEADING */}

      <div className="services-heading">

        <div>
          <h1>Church Services</h1>

          <p>
            Schedule and manage church services.
          </p>
        </div>

        <button
          type="button"
          className="services-add-btn"
          onClick={handleOpenForm}
          disabled={saving}
        >
          <Plus size={18} />

          Create Service
        </button>

      </div>

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="services-alert success"
          role="status"
        >
          {message}
        </div>
      )}

      {/* ERROR MESSAGE */}

      {!showForm && error && (
        <div
          className="services-alert error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* SERVICES SUMMARY */}

      <div className="services-summary">

        <CalendarDays size={25} />

        <div>

          <span>
            Total Registered Services
          </span>

          <strong>
            {loading
              ? "..."
              : error && services.length === 0
              ? "—"
              : services.length}
          </strong>

        </div>

      </div>

      {/* SERVICES TABLE */}

      <div className="services-table-card">

        <div className="services-toolbar">

          <div className="services-search">

            <Search size={18} />

            <input
              type="search"
              placeholder="Search church services..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

          </div>

          <button
            type="button"
            className="services-refresh"
            onClick={fetchServices}
            disabled={loading || saving}
          >
            <RefreshCw size={18} />

            Refresh
          </button>

        </div>

        <div className="services-table-wrapper">

          <table className="services-table">

            <thead>

              <tr>
                <th>Service Name</th>
                <th>Date</th>
                <th>Time</th>
                <th>Location</th>
                <th>Description</th>
              </tr>

            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td
                    colSpan={5}
                    className="services-empty"
                  >
                    Loading services...
                  </td>
                </tr>

              ) : error &&
                services.length === 0 ? (

                <tr>
                  <td
                    colSpan={5}
                    className="services-empty"
                  >
                    Church service records are unavailable.
                  </td>
                </tr>

              ) : filteredServices.length === 0 ? (

                <tr>
                  <td
                    colSpan={5}
                    className="services-empty"
                  >
                    No church services found.
                  </td>
                </tr>

              ) : (

                filteredServices.map((service) => (

                  <tr key={service.id}>

                    <td>
                      <strong>
                        {service.service_name}
                      </strong>
                    </td>

                    <td>
                      {formatDate(
                        service.service_date
                      )}
                    </td>

                    <td>

                      <span className="services-inline">

                        <Clock size={15} />

                        {service.start_time?.slice(
                          0,
                          5
                        ) || "—"}

                        {" - "}

                        {service.end_time?.slice(
                          0,
                          5
                        ) || "—"}

                      </span>

                    </td>

                    <td>

                      <span className="services-inline">

                        <MapPin size={15} />

                        {service.location || "—"}

                      </span>

                    </td>

                    <td>
                      {service.description || "—"}
                    </td>

                  </tr>

                ))

              )}

            </tbody>

          </table>

        </div>

      </div>

      {/* CREATE SERVICE MODAL */}

      {showForm && (

        <div className="services-modal-overlay">

          <div
            className="services-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="service-form-title"
          >

            <div className="services-modal-header">

              <h2 id="service-form-title">
                Create Church Service
              </h2>

              <button
                type="button"
                onClick={handleCloseForm}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={22} />
              </button>

            </div>

            {error && (

              <div
                className="services-alert error"
                role="alert"
              >
                {error}
              </div>

            )}

            <form onSubmit={handleSubmit}>

              <div className="services-form-grid">

                {/* SERVICE NAME */}

                <div className="services-form-field">

                  <label htmlFor="service_name">
                    Service Name
                  </label>

                  <input
                    id="service_name"
                    name="service_name"
                    value={form.service_name}
                    onChange={handleChange}
                    maxLength={120}
                    disabled={saving}
                    required
                  />

                </div>

                {/* SERVICE DATE */}

                <div className="services-form-field">

                  <label htmlFor="service_date">
                    Service Date
                  </label>

                  <input
                    id="service_date"
                    name="service_date"
                    type="date"
                    value={form.service_date}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  />

                </div>

                {/* START TIME */}

                <div className="services-form-field">

                  <label htmlFor="start_time">
                    Start Time
                  </label>

                  <input
                    id="start_time"
                    name="start_time"
                    type="time"
                    value={form.start_time}
                    onChange={handleChange}
                    disabled={saving}
                  />

                </div>

                {/* END TIME */}

                <div className="services-form-field">

                  <label htmlFor="end_time">
                    End Time
                  </label>

                  <input
                    id="end_time"
                    name="end_time"
                    type="time"
                    value={form.end_time}
                    onChange={handleChange}
                    disabled={saving}
                  />

                </div>

                {/* LOCATION */}

                <div className="services-form-field">

                  <label htmlFor="location">
                    Location
                  </label>

                  <input
                    id="location"
                    name="location"
                    value={form.location}
                    onChange={handleChange}
                    maxLength={150}
                    disabled={saving}
                  />

                </div>

                {/* DESCRIPTION */}

                <div className="services-form-field">

                  <label htmlFor="description">
                    Description
                  </label>

                  <textarea
                    id="description"
                    name="description"
                    rows={3}
                    value={form.description}
                    onChange={handleChange}
                    disabled={saving}
                  />

                </div>

              </div>

              {/* FORM ACTIONS */}

              <div className="services-form-actions">

                <button
                  type="button"
                  className="services-cancel-btn"
                  onClick={handleCloseForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="services-add-btn"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : "Create Service"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  );
}