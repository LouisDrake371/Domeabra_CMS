import {
  useEffect,
  useMemo,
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
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Users,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
} from "../api/apiClient";

import EventRegistrations from "./EventRegistrations";
import "./Events.css";

// ==========================================
// CONSTANTS AND HELPERS
// ==========================================

const MANAGEMENT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const todayLocal = () => {
  const date = new Date();

  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const emptyForm = () => ({
  event_name: "",
  description: "",
  event_date: todayLocal(),
  start_time: "",
  end_time: "",
  location: "",
});

const dateOnly = (value) =>
  value ? String(value).slice(0, 10) : "";

const formatDate = (value) => {
  const date = dateOnly(value);

  if (!date) return "—";

  const [year, month, day] =
    date.split("-").map(Number);

  return new Date(
    year,
    month - 1,
    day
  ).toLocaleDateString("en-GH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatTime = (value) =>
  value ? String(value).slice(0, 5) : "—";

const isCancelled = (error, controller) =>
  controller.signal.aborted ||
  error?.code === "ERR_CANCELED";

// ==========================================
// MAIN EVENTS COMPONENT
// ==========================================

export default function Events() {
  const [events, setEvents] = useState([]);

  const [search, setSearch] = useState("");

  const [filter, setFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState(emptyForm);

  const [selectedEvent, setSelectedEvent] =
    useState(null);

  const [calendarMonth, setCalendarMonth] =
    useState(new Date().getMonth());

  const [calendarYear, setCalendarYear] =
    useState(new Date().getFullYear());

  const [selectedDate, setSelectedDate] =
    useState("");

  const [loading, setLoading] = useState(true);

  const [eventsReady, setEventsReady] =
    useState(false);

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
  // ROLE-BASED ACCESS CONTROL
  // ==========================================

  const currentUser = getStoredUser();

  const canManageEvents =
    MANAGEMENT_ROLES.includes(
      currentUser?.role
    );

  // ==========================================
  // FETCH CHURCH EVENTS
  // ==========================================

  const fetchEvents = useCallback(async () => {
    if (!mountedRef.current) return;

    fetchControllerRef.current?.abort();

    const controller = new AbortController();

    fetchControllerRef.current = controller;

    setLoading(true);
    setError("");

    try {
      const response = await apiClient.get(
        "/events",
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

      if (!Array.isArray(response.data.events)) {
        throw new Error(
          "Invalid events response."
        );
      }

      setEvents(response.data.events);

      setEventsReady(true);
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      setEvents([]);

      setEventsReady(false);

      setError(
        getApiErrorMessage(
          err,
          "Unable to load church events."
        )
      );
    } finally {
      if (
        mountedRef.current &&
        fetchControllerRef.current === controller
      ) {
        setLoading(false);

        fetchControllerRef.current = null;
      }
    }
  }, []);

  // ==========================================
  // INITIAL LOAD AND COMPONENT CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    fetchEvents();

    return () => {
      mountedRef.current = false;

      fetchControllerRef.current?.abort();

      saveControllerRef.current?.abort();

      fetchControllerRef.current = null;

      saveControllerRef.current = null;

      savingRef.current = false;
    };
  }, [fetchEvents]);

  // ==========================================
  // REFRESH EVENTS
  // ==========================================

  const handleRefresh = () => {
    if (savingRef.current) return;

    setMessage("");

    fetchEvents();
  };

  // ==========================================
  // HANDLE EVENT FORM CHANGES
  // ==========================================

  const handleChange = (event) => {
    if (savingRef.current) return;

    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,

      [name]: value,
    }));
  };

  // ==========================================
  // OPEN EVENT CREATION FORM
  // ==========================================

  const openCreateForm = () => {
    if (
      !canManageEvents ||
      savingRef.current
    ) {
      return;
    }

    setError("");
    setMessage("");

    setForm(emptyForm());

    setShowForm(true);
  };

  // ==========================================
  // CLOSE EVENT CREATION FORM
  // ==========================================

  const handleCloseForm = () => {
    if (savingRef.current) return;

    setShowForm(false);

    setError("");
  };

  // ==========================================
  // CREATE CHURCH EVENT
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;

    if (!canManageEvents) {
      setError(
        "You do not have permission to create events."
      );

      return;
    }

    const eventName = form.event_name.trim();

    if (
      !eventName ||
      eventName.length > 150
    ) {
      setError(
        "Enter an event name of up to 150 characters."
      );

      return;
    }

    if (!form.event_date) {
      setError(
        "Please select an event date."
      );

      return;
    }

    if (form.location.trim().length > 150) {
      setError(
        "Location must not exceed 150 characters."
      );

      return;
    }

    if (
      form.start_time &&
      form.end_time &&
      form.end_time <= form.start_time
    ) {
      setError(
        "End time must be later than start time."
      );

      return;
    }

    // Prevent overlapping event submissions.

    savingRef.current = true;

    const controller = new AbortController();

    saveControllerRef.current = controller;

    setSaving(true);

    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,

        event_name: eventName,

        description: form.description.trim(),

        location: form.location.trim(),
      };

      await apiClient.post(
        "/events",
        payload,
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

      setShowForm(false);

      setForm(emptyForm());

      setMessage(
        "Church event created successfully."
      );

      await fetchEvents();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      if (!err.response) {
        setError(
          "Unable to confirm whether the event was created. Close the form and refresh events before submitting again."
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to create church event."
          )
        );
      }
    } finally {
      if (
        saveControllerRef.current === controller
      ) {
        savingRef.current = false;

        saveControllerRef.current = null;

        if (mountedRef.current) {
          setSaving(false);
        }
      }
    }
  };

  // ==========================================
  // EVENT STATISTICS
  // ==========================================

  const today = todayLocal();

  const upcomingCount = events.filter(
    (event) =>
      dateOnly(event.event_date) >= today
  ).length;

  const pastCount = events.filter(
    (event) =>
      dateOnly(event.event_date) < today
  ).length;

  const statistics = [
    {
      title: "Total Events",
      value: events.length,
    },
    {
      title: "Upcoming Events",
      value: upcomingCount,
    },
    {
      title: "Past Events",
      value: pastCount,
    },
  ];

  // ==========================================
  // SEARCH AND FILTER EVENTS
  // ==========================================

  const filteredEvents = useMemo(() => {
    return events
      .filter((event) => {
        const date = dateOnly(
          event.event_date
        );

        const matchesFilter =
          filter === "all" ||
          (
            filter === "upcoming" &&
            date >= today
          ) ||
          (
            filter === "past" &&
            date < today
          );

        const searchable = [
          event.event_name,
          event.description,
          event.location,
          date,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        const matchesSearch =
          searchable.includes(
            search.toLowerCase().trim()
          );

        const matchesDate =
          !selectedDate ||
          selectedDate === date;

        return (
          matchesFilter &&
          matchesSearch &&
          matchesDate
        );
      })
      .sort((a, b) => {
        const dateA = dateOnly(
          a.event_date
        );

        const dateB = dateOnly(
          b.event_date
        );

        return dateB.localeCompare(dateA);
      });
  }, [
    events,
    filter,
    search,
    selectedDate,
    today,
  ]);

  // ==========================================
  // GENERATE CALENDAR DAYS
  // ==========================================

  const calendarDays = useMemo(() => {
    const firstDay = new Date(
      calendarYear,
      calendarMonth,
      1
    ).getDay();

    const daysInMonth = new Date(
      calendarYear,
      calendarMonth + 1,
      0
    ).getDate();

    const cells = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push(null);
    }

    for (
      let day = 1;
      day <= daysInMonth;
      day++
    ) {
      cells.push(day);
    }

    return cells;
  }, [
    calendarMonth,
    calendarYear,
  ]);

  // ==========================================
  // DATES CONTAINING EVENTS
  // ==========================================

  const eventDates = useMemo(() => {
    return new Set(
      events.map((event) =>
        dateOnly(event.event_date)
      )
    );
  }, [events]);

  // ==========================================
  // CALENDAR MONTH LABEL
  // ==========================================

  const monthLabel = new Date(
    calendarYear,
    calendarMonth,
    1
  ).toLocaleDateString("en-GH", {
    month: "long",
    year: "numeric",
  });

  // ==========================================
  // CHANGE CALENDAR MONTH
  // ==========================================

  const changeMonth = (offset) => {
    const date = new Date(
      calendarYear,
      calendarMonth + offset,
      1
    );

    setCalendarYear(date.getFullYear());

    setCalendarMonth(date.getMonth());
  };

  // ==========================================
  // SELECT CALENDAR DATE
  // ==========================================

  const selectCalendarDay = (day) => {
    const month = String(
      calendarMonth + 1
    ).padStart(2, "0");

    const dayText = String(day).padStart(
      2,
      "0"
    );

    const value =
      `${calendarYear}-${month}-${dayText}`;

    setSelectedDate((previous) =>
      previous === value ? "" : value
    );
  };

  // ==========================================
  // OPEN EVENT REGISTRATIONS
  // ==========================================

  const openRegistrations = (event) => {
    if (!canManageEvents) {
      setError(
        "You do not have permission to manage event registrations."
      );

      return;
    }

    if (
      savingRef.current ||
      loading ||
      !eventsReady
    ) {
      return;
    }

    setError("");
    setMessage("");

    setSelectedEvent(event);
  };

  // ==========================================
  // RENDER EVENTS PAGE
  // ==========================================

  return (
    <div className="events-page">

      {/* PAGE HEADING */}

      <div className="events-heading">

        <div>

          <h1>Church Events</h1>

          <p>
            Schedule, organize, register members,
            and track event attendance.
          </p>

        </div>

        {canManageEvents && (
          <button
            type="button"
            className="events-primary-btn"
            onClick={openCreateForm}
            disabled={saving}
          >
            <Plus size={18} />

            Create Event
          </button>
        )}

      </div>

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="events-alert success"
          role="status"
        >
          {message}
        </div>
      )}

      {/* ERROR MESSAGE */}

      {!showForm && error && (
        <div
          className="events-alert error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* EVENT STATISTICS */}

      <div className="events-stats">

        {statistics.map((stat) => (

          <div
            className="events-stat-card"
            key={stat.title}
          >

            <CalendarDays size={24} />

            <span>{stat.title}</span>

            <strong>
              {loading
                ? "..."
                : !eventsReady
                ? "—"
                : stat.value}
            </strong>

          </div>

        ))}

      </div>

      {/* CALENDAR AND EVENTS LIST */}

      <div className="events-main-grid">

        {/* INTERACTIVE CALENDAR */}

        <section className="events-calendar-card">

          <div className="events-calendar-header">

            <h2>{monthLabel}</h2>

            <div>

              <button
                type="button"
                onClick={() =>
                  changeMonth(-1)
                }
                aria-label="Previous month"
              >
                <ChevronLeft size={19} />
              </button>

              <button
                type="button"
                onClick={() =>
                  changeMonth(1)
                }
                aria-label="Next month"
              >
                <ChevronRight size={19} />
              </button>

            </div>

          </div>

          <div className="events-calendar-grid">

            {[
              "Sun",
              "Mon",
              "Tue",
              "Wed",
              "Thu",
              "Fri",
              "Sat",
            ].map((day) => (

              <div
                key={day}
                className="events-weekday"
              >
                {day}
              </div>

            ))}

            {calendarDays.map((day, index) => {

              if (!day) {
                return (
                  <div
                    key={`empty-${index}`}
                    className="events-calendar-empty"
                  />
                );
              }

              const date =
                `${calendarYear}-${String(
                  calendarMonth + 1
                ).padStart(2, "0")}-${String(
                  day
                ).padStart(2, "0")}`;

              return (

                <button
                  type="button"
                  key={date}
                  onClick={() =>
                    selectCalendarDay(day)
                  }
                  className={[
                    "events-calendar-day",

                    date === today
                      ? "today"
                      : "",

                    eventDates.has(date)
                      ? "has-event"
                      : "",

                    selectedDate === date
                      ? "selected"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={`Select ${date}`}
                  aria-pressed={
                    selectedDate === date
                  }
                >

                  {day}

                  {eventDates.has(date) && (
                    <span className="events-day-dot" />
                  )}

                </button>

              );
            })}

          </div>

          <p className="events-calendar-hint">
            Select a date to filter events.
            Select it again to clear.
          </p>

          {selectedDate && (
            <button
              type="button"
              className="events-clear-date"
              onClick={() =>
                setSelectedDate("")
              }
            >
              Clear date filter
            </button>
          )}

        </section>

        {/* EVENTS LIST */}

        <section className="events-list-card">

          {/* SEARCH AND FILTERS */}

          <div className="events-toolbar">

            <div className="events-search">

              <Search size={18} />

              <input
                type="search"
                placeholder="Search events..."
                value={search}
                onChange={(event) =>
                  setSearch(
                    event.target.value
                  )
                }
              />

            </div>

            <select
              value={filter}
              onChange={(event) =>
                setFilter(
                  event.target.value
                )
              }
              aria-label="Filter events"
            >

              <option value="all">
                All Events
              </option>

              <option value="upcoming">
                Upcoming Events
              </option>

              <option value="past">
                Past Events
              </option>

            </select>

            <button
              type="button"
              className="events-refresh"
              onClick={handleRefresh}
              disabled={loading || saving}
              title="Refresh events"
              aria-label="Refresh events"
            >
              <RefreshCw size={18} />
            </button>

          </div>

          {/* EVENT ITEMS */}

          <div className="events-list">

            {loading ? (

              <p className="events-empty">
                Loading events...
              </p>

            ) : !eventsReady ? (

              <p className="events-empty">
                Events are unavailable.
                Please refresh and try again.
              </p>

            ) : filteredEvents.length === 0 ? (

              <p className="events-empty">
                No events found.
              </p>

            ) : (

              filteredEvents.map((event) => (

                <article
                  className="events-list-item"
                  key={event.id}
                >

                  <div className="events-item-icon">

                    <CalendarDays size={22} />

                  </div>

                  <div className="events-item-content">

                    <h3>
                      {event.event_name}
                    </h3>

                    <p>
                      {event.description ||
                        "No description provided."}
                    </p>

                    {/* EVENT DETAILS */}

                    <div className="events-item-meta">

                      <span>

                        <CalendarDays size={15} />

                        {formatDate(
                          event.event_date
                        )}

                      </span>

                      <span>

                        <Clock size={15} />

                        {formatTime(
                          event.start_time
                        )}

                        {" - "}

                        {formatTime(
                          event.end_time
                        )}

                      </span>

                      <span>

                        <MapPin size={15} />

                        {event.location || "—"}

                      </span>

                    </div>

                    {/* EVENT REGISTRATIONS */}

                    {canManageEvents && (

                      <button
                        type="button"
                        className="events-primary-btn"
                        style={{
                          marginTop: "14px",
                        }}
                        disabled={saving}
                        onClick={() =>
                          openRegistrations(event)
                        }
                      >

                        <Users size={17} />

                        Manage Registrations

                      </button>

                    )}

                  </div>

                </article>

              ))

            )}

          </div>

        </section>

      </div>

      {/* CREATE EVENT MODAL */}

      {showForm && canManageEvents && (

        <div className="events-modal-overlay">

          <div
            className="events-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="events-form-title"
          >

            <div className="events-modal-header">

              <h2 id="events-form-title">
                Create Church Event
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
                className="events-alert error"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit}>

              <div className="events-form-grid">

                {/* EVENT NAME */}

                <div className="events-form-field full-width">

                  <label htmlFor="event_name">
                    Event Name
                  </label>

                  <input
                    id="event_name"
                    name="event_name"
                    value={form.event_name}
                    onChange={handleChange}
                    maxLength={150}
                    disabled={saving}
                    required
                  />

                </div>

                {/* EVENT DATE */}

                <div className="events-form-field">

                  <label htmlFor="event_date">
                    Event Date
                  </label>

                  <input
                    id="event_date"
                    name="event_date"
                    type="date"
                    value={form.event_date}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  />

                </div>

                {/* EVENT LOCATION */}

                <div className="events-form-field">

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

                {/* START TIME */}

                <div className="events-form-field">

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

                <div className="events-form-field">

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

                {/* EVENT DESCRIPTION */}

                <div className="events-form-field full-width">

                  <label htmlFor="description">
                    Description
                  </label>

                  <textarea
                    id="description"
                    name="description"
                    rows={4}
                    value={form.description}
                    onChange={handleChange}
                    disabled={saving}
                  />

                </div>

              </div>

              {/* FORM ACTIONS */}

              <div className="events-form-actions">

                <button
                  type="button"
                  className="events-cancel-btn"
                  onClick={handleCloseForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="events-primary-btn"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : "Create Event"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

      {/* EVENT REGISTRATION AND ATTENDANCE MODAL */}

      {selectedEvent && canManageEvents && (

        <EventRegistrations
          key={selectedEvent.id}
          event={selectedEvent}
          onClose={() =>
            setSelectedEvent(null)
          }
        />

      )}

    </div>
  );
}