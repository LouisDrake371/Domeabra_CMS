import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  X,
  Users,
  UserPlus,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  Search,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
} from "../api/apiClient";

import "./EventRegistrations.css";

// ==========================================
// CONSTANTS AND HELPERS
// ==========================================

const MANAGEMENT_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const statuses = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "excused", label: "Excused" },
  { value: "pending", label: "Pending" },
];

const isCancelled = (error, controller) =>
  controller.signal.aborted ||
  error?.code === "ERR_CANCELED";

// ==========================================
// MAIN EVENT REGISTRATION COMPONENT
// ==========================================

export default function EventRegistrations({
  event,
  onClose,
}) {
  const [registrations, setRegistrations] =
    useState([]);

  const [members, setMembers] = useState([]);

  const [summary, setSummary] = useState(null);

  const [memberId, setMemberId] = useState("");

  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);

  const [dataReady, setDataReady] =
    useState(false);

  const [saving, setSaving] = useState(false);

  const [updatingId, setUpdatingId] =
    useState(null);

  const [error, setError] = useState("");

  const [message, setMessage] = useState("");

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);

  const loadControllerRef = useRef(null);

  const mutationControllerRef = useRef(null);

  const mutationLockRef = useRef(false);

  const loadingRef = useRef(true);

  const eventId = String(event.id);

  // ==========================================
  // ROLE-BASED ACCESS CONTROL
  // ==========================================

  const currentUser = getStoredUser();

  const canManageRegistrations =
    MANAGEMENT_ROLES.includes(
      currentUser?.role
    );

  const busy =
    loading ||
    saving ||
    updatingId !== null;

  // ==========================================
  // LOAD REGISTRATIONS, SUMMARY AND MEMBERS
  // ==========================================

  const loadData = useCallback(async () => {
    if (
      !mountedRef.current ||
      !canManageRegistrations
    ) {
      return false;
    }

    loadControllerRef.current?.abort();

    const controller = new AbortController();

    loadControllerRef.current = controller;

    loadingRef.current = true;

    setLoading(true);
    setDataReady(false);
    setError("");

    try {
      const [
        registrationsResponse,
        summaryResponse,
        membersResponse,
      ] = await Promise.all([
        apiClient.get(
          `/event-registrations/events/${eventId}`,
          {
            signal: controller.signal,
          }
        ),

        apiClient.get(
          `/event-registrations/events/${eventId}/summary`,
          {
            signal: controller.signal,
          }
        ),

        apiClient.get("/members", {
          signal: controller.signal,
        }),
      ]);

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        loadControllerRef.current !== controller
      ) {
        return false;
      }

      const registrationList =
        registrationsResponse.data.registrations;

      const registrationSummary =
        summaryResponse.data.summary;

      const memberList =
        membersResponse.data.members;

      // Validate backend response structures.

      if (!Array.isArray(registrationList)) {
        throw new Error(
          "Invalid event registrations response."
        );
      }

      if (!Array.isArray(memberList)) {
        throw new Error(
          "Invalid church members response."
        );
      }

      if (
        !registrationSummary ||
        typeof registrationSummary !== "object" ||
        Array.isArray(registrationSummary)
      ) {
        throw new Error(
          "Invalid registration summary response."
        );
      }

      setRegistrations(registrationList);

      setSummary(registrationSummary);

      setMembers(memberList);

      setDataReady(true);

      // Clear a selected member if they are
      // already registered or no longer available.

      setMemberId((previous) => {
        const exists = memberList.some(
          (member) =>
            String(member.id) === previous
        );

        const alreadyRegistered =
          registrationList.some(
            (registration) =>
              String(registration.member_id) ===
              previous
          );

        return exists && !alreadyRegistered
          ? previous
          : "";
      });

      return true;
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller) ||
        loadControllerRef.current !== controller
      ) {
        return false;
      }

      setRegistrations([]);
      setMembers([]);
      setSummary(null);
      setDataReady(false);

      setError(
        getApiErrorMessage(
          err,
          "Unable to load event registration details."
        )
      );

      controller.abort();

      return false;
    } finally {
      if (
        mountedRef.current &&
        loadControllerRef.current === controller
      ) {
        loadingRef.current = false;

        setLoading(false);

        loadControllerRef.current = null;
      }
    }
  }, [eventId, canManageRegistrations]);

  // ==========================================
  // INITIAL LOAD AND COMPONENT CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    mutationLockRef.current = false;

    setSaving(false);
    setUpdatingId(null);
    setMemberId("");
    setSearch("");
    setMessage("");
    setRegistrations([]);
    setMembers([]);
    setSummary(null);
    setDataReady(false);

    if (canManageRegistrations) {
      loadData();
    } else {
      loadingRef.current = false;

      setLoading(false);
    }

    return () => {
      mountedRef.current = false;

      loadControllerRef.current?.abort();

      mutationControllerRef.current?.abort();

      loadControllerRef.current = null;

      mutationControllerRef.current = null;

      mutationLockRef.current = false;
    };
  }, [
    eventId,
    canManageRegistrations,
    loadData,
  ]);

  // ==========================================
  // REFRESH REGISTRATION DATA
  // ==========================================

  const handleRefresh = () => {
    if (
      mutationLockRef.current ||
      loadingRef.current ||
      !canManageRegistrations
    ) {
      return;
    }

    setMessage("");

    loadData();
  };

  // ==========================================
  // CLOSE REGISTRATION MODAL
  // ==========================================

  const handleClose = () => {
    if (mutationLockRef.current) return;

    onClose?.();
  };

  // ==========================================
  // AVAILABLE CHURCH MEMBERS
  // ==========================================

  const registeredIds = new Set(
    registrations.map(
      (registration) =>
        String(registration.member_id)
    )
  );

  const availableMembers = members.filter(
    (member) =>
      !registeredIds.has(String(member.id))
  );

  // ==========================================
  // REGISTER CHURCH MEMBER
  // ==========================================

  const handleRegister = async (e) => {
    e.preventDefault();

    if (
      mutationLockRef.current ||
      loadingRef.current ||
      !dataReady
    ) {
      return;
    }

    if (!canManageRegistrations) {
      setError(
        "You do not have permission to register members."
      );

      return;
    }

    if (!memberId) {
      setError(
        "Please select a church member."
      );

      return;
    }

    // Prevent duplicate registrations.

    if (registeredIds.has(String(memberId))) {
      setError(
        "This member is already registered for the event."
      );

      return;
    }

    const validMember = availableMembers.some(
      (member) =>
        String(member.id) === String(memberId)
    );

    if (!validMember) {
      setError(
        "The selected member is no longer available."
      );

      return;
    }

    mutationLockRef.current = true;

    const controller = new AbortController();

    mutationControllerRef.current = controller;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await apiClient.post(
        "/event-registrations",
        {
          event_id: eventId,

          member_id: memberId,
        },
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        mutationControllerRef.current !==
          controller
      ) {
        return;
      }

      setMemberId("");

      setMessage(
        "Member registered successfully."
      );

      // Reload registrations and statistics.

      await loadData();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      if (
        !err.response ||
        err.response.status >= 500
      ) {
        setDataReady(false);

        setError(
          "Unable to confirm whether the member was registered. Refresh registrations before attempting again."
        );
      } else if (err.response.status === 409) {
        setDataReady(false);

        setError(
          getApiErrorMessage(
            err,
            "This member may already be registered. Please refresh registrations."
          )
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to register member."
          )
        );
      }
    } finally {
      if (
        mutationControllerRef.current ===
        controller
      ) {
        mutationLockRef.current = false;

        mutationControllerRef.current = null;

        if (mountedRef.current) {
          setSaving(false);
        }
      }
    }
  };

  // ==========================================
  // UPDATE EVENT ATTENDANCE
  // ==========================================

  const handleAttendance = async (
    registrationId,
    status
  ) => {
    if (
      mutationLockRef.current ||
      loadingRef.current ||
      !dataReady
    ) {
      return;
    }

    if (!canManageRegistrations) {
      setError(
        "You do not have permission to update attendance."
      );

      return;
    }

    const validStatus = statuses.some(
      (item) => item.value === status
    );

    if (!validStatus) {
      setError("Invalid attendance status.");

      return;
    }

    const registration = registrations.find(
      (item) =>
        String(item.id) ===
        String(registrationId)
    );

    if (!registration) {
      setError(
        "Registration record not found."
      );

      return;
    }

    // Avoid unnecessary updates.

    if (
      registration.attendance_status === status
    ) {
      return;
    }

    mutationLockRef.current = true;

    const controller = new AbortController();

    mutationControllerRef.current = controller;

    setUpdatingId(String(registrationId));

    setError("");
    setMessage("");

    try {
      await apiClient.patch(
        `/event-registrations/${registrationId}/attendance`,
        {
          attendance_status: status,
        },
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        mutationControllerRef.current !==
          controller
      ) {
        return;
      }

      setMessage(
        "Attendance updated successfully."
      );

      // Reload records and attendance statistics.

      await loadData();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      if (
        !err.response ||
        err.response.status >= 500
      ) {
        setDataReady(false);

        setError(
          "Unable to confirm whether attendance was updated. Refresh registrations before attempting again."
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to update attendance."
          )
        );
      }
    } finally {
      if (
        mutationControllerRef.current ===
        controller
      ) {
        mutationLockRef.current = false;

        mutationControllerRef.current = null;

        if (mountedRef.current) {
          setUpdatingId(null);
        }
      }
    }
  };

  // ==========================================
  // SEARCH REGISTERED MEMBERS
  // ==========================================

  const filteredRegistrations =
    registrations.filter((registration) => {
      const text = [
        registration.membership_number,
        registration.first_name,
        registration.last_name,
        registration.phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return text.includes(
        search.toLowerCase().trim()
      );
    });

  // ==========================================
  // REGISTRATION STATISTICS
  // ==========================================

  const stats = [
    {
      label: "Registered",
      value: summary?.total_registered ?? 0,
      icon: Users,
    },
    {
      label: "Present",
      value: summary?.present ?? 0,
      icon: CheckCircle,
    },
    {
      label: "Absent",
      value: summary?.absent ?? 0,
      icon: XCircle,
    },
    {
      label: "Pending",
      value: summary?.pending ?? 0,
      icon: Clock,
    },
    {
      label: "Excused",
      value: summary?.excused ?? 0,
      icon: Clock,
    },
  ];

  // ==========================================
  // UNAUTHORIZED ACCESS
  // ==========================================

  if (!canManageRegistrations) {
    return (
      <div className="event-reg-overlay">

        <div
          className="event-reg-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-reg-denied-title"
        >

          <div className="event-reg-header">

            <div>
              <h2 id="event-reg-denied-title">
                Access Denied
              </h2>

              <p>{event.event_name}</p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close registrations"
            >
              <X size={22} />
            </button>

          </div>

          <div
            className="event-reg-alert error"
            role="alert"
          >
            You do not have permission to manage
            event registrations or attendance.
          </div>

        </div>

      </div>
    );
  }

  // ==========================================
  // RENDER REGISTRATION MODAL
  // ==========================================

  return (
    <div className="event-reg-overlay">

      <div
        className="event-reg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-reg-title"
      >

        {/* MODAL HEADER */}

        <div className="event-reg-header">

          <div>

            <h2 id="event-reg-title">
              Event Registration & Attendance
            </h2>

            <p>{event.event_name}</p>

          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={
              saving || updatingId !== null
            }
            aria-label="Close registrations"
          >
            <X size={22} />
          </button>

        </div>

        {/* ERROR MESSAGE */}

        {error && (
          <div
            className="event-reg-alert error"
            role="alert"
          >
            {error}
          </div>
        )}

        {/* SUCCESS MESSAGE */}

        {message && (
          <div
            className="event-reg-alert success"
            role="status"
          >
            {message}
          </div>
        )}

        {/* REGISTRATION STATISTICS */}

        <div className="event-reg-stats">

          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <div
                className="event-reg-stat"
                key={stat.label}
              >

                <Icon size={20} />

                <span>{stat.label}</span>

                <strong>
                  {loading
                    ? "..."
                    : !dataReady
                    ? "—"
                    : stat.value}
                </strong>

              </div>
            );
          })}

        </div>

        {/* MEMBER REGISTRATION FORM */}

        <div className="event-reg-section">

          <h3>Register Church Member</h3>

          <form
            className="event-reg-form"
            onSubmit={handleRegister}
          >

            <select
              value={memberId}
              onChange={(e) =>
                setMemberId(e.target.value)
              }
              disabled={
                busy || !dataReady
              }
              aria-label="Select church member"
              required
            >

              <option value="">
                {loading
                  ? "Loading members..."
                  : "Select a member"}
              </option>

              {availableMembers.map((member) => (

                <option
                  key={member.id}
                  value={String(member.id)}
                >
                  {member.membership_number}
                  {" — "}
                  {member.first_name}
                  {" "}
                  {member.last_name}
                </option>

              ))}

            </select>

            <button
              type="submit"
              disabled={
                busy ||
                !dataReady ||
                !memberId
              }
            >

              <UserPlus size={18} />

              {saving
                ? "Registering..."
                : "Register"}

            </button>

          </form>

          {!loading &&
            dataReady &&
            availableMembers.length === 0 && (

              <p className="event-reg-muted">
                No unregistered members available.
              </p>

            )}

          {!loading && !dataReady && (

            <p className="event-reg-muted">
              Registration data is unavailable.
              Please refresh before making changes.
            </p>

          )}

        </div>

        {/* REGISTERED MEMBERS SECTION */}

        <div className="event-reg-section">

          <div className="event-reg-toolbar">

            <h3>Registered Members</h3>

            <div className="event-reg-tools">

              {/* SEARCH MEMBERS */}

              <div className="event-reg-search">

                <Search size={17} />

                <input
                  type="search"
                  placeholder="Search members..."
                  value={search}
                  onChange={(e) =>
                    setSearch(e.target.value)
                  }
                />

              </div>

              {/* REFRESH REGISTRATIONS */}

              <button
                type="button"
                className="event-reg-refresh"
                onClick={handleRefresh}
                disabled={busy}
                title="Refresh registrations"
                aria-label="Refresh registrations"
              >
                <RefreshCw size={18} />
              </button>

            </div>

          </div>

          {/* REGISTRATION TABLE */}

          <div className="event-reg-table-wrapper">

            <table className="event-reg-table">

              <thead>

                <tr>
                  <th>Membership No.</th>
                  <th>Member Name</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Mark Attendance</th>
                </tr>

              </thead>

              <tbody>

                {loading ? (

                  <tr>
                    <td
                      colSpan={5}
                      className="event-reg-empty"
                    >
                      Loading registrations...
                    </td>
                  </tr>

                ) : !dataReady ? (

                  <tr>
                    <td
                      colSpan={5}
                      className="event-reg-empty"
                    >
                      Registration records are
                      unavailable. Please refresh
                      and try again.
                    </td>
                  </tr>

                ) : filteredRegistrations.length === 0 ? (

                  <tr>
                    <td
                      colSpan={5}
                      className="event-reg-empty"
                    >
                      No registered members found.
                    </td>
                  </tr>

                ) : (

                  filteredRegistrations.map(
                    (registration) => (

                      <tr key={registration.id}>

                        <td>
                          {registration.membership_number}
                        </td>

                        <td>
                          {registration.first_name}
                          {" "}
                          {registration.last_name}
                        </td>

                        <td>
                          {registration.phone || "—"}
                        </td>

                        {/* ATTENDANCE STATUS */}

                        <td>

                          <span
                            className={`event-reg-status ${
                              registration.attendance_status
                            }`}
                          >
                            {registration.attendance_status}
                          </span>

                        </td>

                        {/* UPDATE ATTENDANCE */}

                        <td>

                          <select
                            value={
                              registration.attendance_status
                            }
                            disabled={
                              busy || !dataReady
                            }
                            onChange={(e) =>
                              handleAttendance(
                                registration.id,
                                e.target.value
                              )
                            }
                            aria-label={`Attendance for ${registration.first_name} ${registration.last_name}`}
                          >

                            {statuses.map((status) => (

                              <option
                                key={status.value}
                                value={status.value}
                              >
                                {status.label}
                              </option>

                            ))}

                          </select>

                          {updatingId ===
                            String(registration.id) && (

                              <span
                                className="event-reg-muted"
                                role="status"
                              >
                                Updating...
                              </span>

                            )}

                        </td>

                      </tr>

                    )
                  )

                )}

              </tbody>

            </table>

          </div>

        </div>

      </div>

    </div>
  );
}