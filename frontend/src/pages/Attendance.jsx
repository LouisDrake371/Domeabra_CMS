import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  ClipboardCheck,
  Users,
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

import "./Attendance.css";

// ==========================================
// CONSTANTS AND HELPERS
// ==========================================

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const ATTENDANCE_STATUSES = [
  "present",
  "absent",
  "excused",
];

const getDate = (value) =>
  value ? String(value).slice(0, 10) : "";

const isCancelled = (error, controller) =>
  controller.signal.aborted ||
  error?.code === "ERR_CANCELED";

// ==========================================
// MAIN ATTENDANCE COMPONENT
// ==========================================

export default function Attendance() {
  const [services, setServices] = useState([]);
  const [members, setMembers] = useState([]);
  const [serviceId, setServiceId] = useState("");
  const [attendance, setAttendance] = useState({});
  const [search, setSearch] = useState("");

  const [initialLoading, setInitialLoading] =
    useState(true);

  const [attendanceLoading, setAttendanceLoading] =
    useState(false);

  const [attendanceReady, setAttendanceReady] =
    useState(false);

  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);

  const initialControllerRef = useRef(null);

  const attendanceControllerRef = useRef(null);

  const saveControllerRef = useRef(null);

  const savingRef = useRef(false);

  const selectedServiceRef = useRef("");

  const loadedServiceRef = useRef("");

  // ==========================================
  // ROLE-BASED ACCESS CONTROL
  // ==========================================

  const user = getStoredUser();

  const canAccess = ALLOWED_ROLES.includes(
    user?.role
  );

  const loading =
    initialLoading || attendanceLoading;

  // ==========================================
  // LOAD SERVICES AND MEMBERS
  // ==========================================

  const loadInitialData = useCallback(async () => {
    if (
      !mountedRef.current ||
      !canAccess ||
      savingRef.current
    ) {
      return;
    }

    initialControllerRef.current?.abort();

    attendanceControllerRef.current?.abort();

    const controller = new AbortController();

    initialControllerRef.current = controller;

    loadedServiceRef.current = "";

    setInitialLoading(true);
    setAttendanceLoading(false);
    setAttendanceReady(false);
    setAttendance({});
    setError("");
    setMessage("");

    try {
      const [
        servicesResponse,
        membersResponse,
      ] = await Promise.all([
        apiClient.get("/services", {
          signal: controller.signal,
        }),

        apiClient.get("/members", {
          signal: controller.signal,
        }),
      ]);

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      const serviceList =
        servicesResponse.data.services;

      const memberList =
        membersResponse.data.members;

      if (
        !Array.isArray(serviceList) ||
        !Array.isArray(memberList)
      ) {
        throw new Error(
          "Invalid services or members response."
        );
      }

      setServices(serviceList);
      setMembers(memberList);

      const previousServiceId =
        selectedServiceRef.current;

      const nextServiceId = serviceList.some(
        (service) =>
          String(service.id) === previousServiceId
      )
        ? previousServiceId
        : String(serviceList[0]?.id || "");

      selectedServiceRef.current =
        nextServiceId;

      setServiceId(nextServiceId);

      // Force attendance to reload even when
      // the selected service has not changed.

      setRefreshVersion(
        (previous) => previous + 1
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      setServices([]);
      setMembers([]);
      setAttendance({});
      setAttendanceReady(false);

      selectedServiceRef.current = "";
      loadedServiceRef.current = "";

      setServiceId("");

      setError(
        getApiErrorMessage(
          err,
          "Unable to load services and members."
        )
      );

      controller.abort();
    } finally {
      if (
        mountedRef.current &&
        initialControllerRef.current === controller
      ) {
        setInitialLoading(false);

        initialControllerRef.current = null;
      }
    }
  }, [canAccess]);

  // ==========================================
  // INITIAL LOAD AND COMPONENT CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    if (canAccess) {
      loadInitialData();
    } else {
      setInitialLoading(false);
    }

    return () => {
      mountedRef.current = false;

      initialControllerRef.current?.abort();

      attendanceControllerRef.current?.abort();

      saveControllerRef.current?.abort();

      initialControllerRef.current = null;

      attendanceControllerRef.current = null;

      saveControllerRef.current = null;
    };
  }, [canAccess, loadInitialData]);

  // ==========================================
  // LOAD ATTENDANCE FOR SELECTED SERVICE
  // ==========================================

  useEffect(() => {
    if (!canAccess || initialLoading) {
      return;
    }

    if (!serviceId) {
      loadedServiceRef.current = "";

      setAttendance({});
      setAttendanceReady(false);
      setAttendanceLoading(false);

      return;
    }

    attendanceControllerRef.current?.abort();

    const controller = new AbortController();

    attendanceControllerRef.current =
      controller;

    const requestedServiceId = serviceId;

    loadedServiceRef.current = "";

    setAttendanceLoading(true);
    setAttendanceReady(false);
    setAttendance({});
    setError("");

    const loadAttendance = async () => {
      try {
        const response = await apiClient.get(
          `/attendance/services/${requestedServiceId}`,
          {
            signal: controller.signal,
          }
        );

        if (
          !mountedRef.current ||
          controller.signal.aborted ||
          selectedServiceRef.current !==
            requestedServiceId
        ) {
          return;
        }

        const records =
          response.data.attendance;

        if (!Array.isArray(records)) {
          throw new Error(
            "Invalid attendance response."
          );
        }

        const attendanceMap = {};

        for (const record of records) {
          if (
            ATTENDANCE_STATUSES.includes(
              record.attendance_status
            )
          ) {
            attendanceMap[
              String(record.member_id)
            ] = record.attendance_status;
          }
        }

        loadedServiceRef.current =
          requestedServiceId;

        setAttendance(attendanceMap);

        setAttendanceReady(true);
      } catch (err) {
        if (
          !mountedRef.current ||
          isCancelled(err, controller) ||
          selectedServiceRef.current !==
            requestedServiceId
        ) {
          return;
        }

        loadedServiceRef.current = "";

        setAttendance({});
        setAttendanceReady(false);

        setError(
          getApiErrorMessage(
            err,
            "Unable to load attendance."
          )
        );
      } finally {
        if (
          mountedRef.current &&
          attendanceControllerRef.current ===
            controller &&
          !controller.signal.aborted
        ) {
          setAttendanceLoading(false);

          attendanceControllerRef.current =
            null;
        }
      }
    };

    loadAttendance();

    return () => {
      controller.abort();
    };
  }, [
    serviceId,
    refreshVersion,
    initialLoading,
    canAccess,
  ]);

  // ==========================================
  // HANDLE SERVICE SELECTION
  // ==========================================

  const handleServiceChange = (event) => {
    if (
      savingRef.current ||
      initialLoading ||
      !canAccess
    ) {
      return;
    }

    const nextServiceId = event.target.value;

    if (nextServiceId === serviceId) {
      return;
    }

    attendanceControllerRef.current?.abort();

    selectedServiceRef.current =
      nextServiceId;

    loadedServiceRef.current = "";

    setAttendance({});
    setAttendanceReady(false);

    setAttendanceLoading(
      Boolean(nextServiceId)
    );

    setError("");
    setMessage("");

    setServiceId(nextServiceId);
  };

  // ==========================================
  // RECORD MEMBER ATTENDANCE
  // ==========================================

  const handleMarkAttendance = async (
    memberId,
    status
  ) => {
    if (!canAccess) {
      setError(
        "You do not have permission to record attendance."
      );

      return;
    }

    if (
      !serviceId ||
      loading ||
      !attendanceReady ||
      savingRef.current ||
      loadedServiceRef.current !== serviceId ||
      selectedServiceRef.current !== serviceId
    ) {
      return;
    }

    if (!ATTENDANCE_STATUSES.includes(status)) {
      setError("Invalid attendance status.");

      return;
    }

    const requestedServiceId = serviceId;

    const requestedMemberId =
      String(memberId);

    savingRef.current = true;

    const controller = new AbortController();

    saveControllerRef.current = controller;

    setSavingId(requestedMemberId);

    setError("");
    setMessage("");

    try {
      await apiClient.post(
        "/attendance",
        {
          service_id: requestedServiceId,

          member_id: memberId,

          attendance_status: status,
        },
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        selectedServiceRef.current !==
          requestedServiceId
      ) {
        return;
      }

      setAttendance((previous) => ({
        ...previous,

        [requestedMemberId]: status,
      }));

      setMessage(
        "Attendance saved successfully."
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      setError(
        getApiErrorMessage(
          err,
          "Unable to save attendance."
        )
      );
    } finally {
      if (
        saveControllerRef.current ===
        controller
      ) {
        savingRef.current = false;

        saveControllerRef.current = null;

        if (mountedRef.current) {
          setSavingId(null);
        }
      }
    }
  };

  // ==========================================
  // SELECTED CHURCH SERVICE
  // ==========================================

  const selectedService = services.find(
    (service) =>
      String(service.id) === serviceId
  );

  // ==========================================
  // SEARCH MEMBERS
  // ==========================================

  const filteredMembers = members.filter(
    (member) => {
      const text = [
        member.membership_number,
        member.first_name,
        member.last_name,
        member.other_names,
        member.phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return text.includes(
        search.toLowerCase().trim()
      );
    }
  );

  // ==========================================
  // ATTENDANCE STATISTICS
  // ==========================================

  const summary = {
    total: members.length,

    present: Object.values(attendance).filter(
      (status) => status === "present"
    ).length,

    absent: Object.values(attendance).filter(
      (status) => status === "absent"
    ).length,

    excused: Object.values(attendance).filter(
      (status) => status === "excused"
    ).length,
  };

  const statistics = [
    {
      title: "Total Members",
      value: summary.total,
      icon: Users,
    },
    {
      title: "Present",
      value: summary.present,
      icon: CheckCircle,
    },
    {
      title: "Absent",
      value: summary.absent,
      icon: XCircle,
    },
    {
      title: "Excused",
      value: summary.excused,
      icon: Clock,
    },
  ];

  // ==========================================
  // UNAUTHORIZED ACCESS
  // ==========================================

  if (!canAccess) {
    return (
      <div className="attendance-page">

        <div className="attendance-heading">
          <div>
            <h1>Attendance Management</h1>

            <p>
              Record and manage church service
              attendance.
            </p>
          </div>
        </div>

        <div
          className="attendance-alert error"
          role="alert"
        >
          You do not have permission to access
          the Attendance Management module.
        </div>

      </div>
    );
  }

  // ==========================================
  // RENDER ATTENDANCE PAGE
  // ==========================================

  return (
    <div className="attendance-page">

      {/* PAGE HEADING */}

      <div className="attendance-heading">

        <div>
          <h1>Attendance Management</h1>

          <p>
            Record and manage church service
            attendance.
          </p>
        </div>

        <button
          type="button"
          className="attendance-refresh"
          onClick={loadInitialData}
          disabled={
            loading || savingId !== null
          }
        >
          <RefreshCw size={18} />

          Refresh
        </button>

      </div>

      {/* ERROR MESSAGE */}

      {error && (
        <div
          className="attendance-alert error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="attendance-alert success"
          role="status"
        >
          {message}
        </div>
      )}

      {/* SERVICE SELECTION */}

      <div className="attendance-service-card">

        <label htmlFor="attendance-service">
          Select Church Service
        </label>

        <select
          id="attendance-service"
          value={serviceId}
          onChange={handleServiceChange}
          disabled={
            initialLoading ||
            savingId !== null ||
            services.length === 0
          }
        >

          {services.length === 0 && (
            <option value="">
              {initialLoading
                ? "Loading services..."
                : "No services available"}
            </option>
          )}

          {services.map((service) => (

            <option
              key={service.id}
              value={String(service.id)}
            >
              {service.service_name} —{" "}

              {getDate(service.service_date)}
            </option>

          ))}

        </select>

        {selectedService && (
          <p>
            {selectedService.location ||
              "Location not specified"}

            {" • "}

            {getDate(
              selectedService.service_date
            )}
          </p>
        )}

      </div>

      {/* ATTENDANCE STATISTICS */}

      <div className="attendance-stats">

        {statistics.map((item) => {
          const Icon = item.icon;

          return (
            <div
              className="attendance-stat-card"
              key={item.title}
            >

              <Icon size={23} />

              <span>{item.title}</span>

              <strong>
                {loading
                  ? "..."
                  : item.title === "Total Members"
                  ? error && members.length === 0
                    ? "—"
                    : item.value
                  : !attendanceReady
                  ? "—"
                  : item.value}
              </strong>

            </div>
          );
        })}

      </div>

      {/* ATTENDANCE TABLE */}

      <div className="attendance-table-card">

        <div className="attendance-toolbar">

          <h3>
            <ClipboardCheck size={20} />

            Member Attendance
          </h3>

          <div className="attendance-search">

            <Search size={18} />

            <input
              type="search"
              placeholder="Search members..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

          </div>

        </div>

        <div className="attendance-table-wrapper">

          <table className="attendance-table">

            <thead>

              <tr>
                <th>Membership No.</th>
                <th>Member Name</th>
                <th>Attendance Status</th>
                <th>Mark Attendance</th>
              </tr>

            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td
                    colSpan={4}
                    className="attendance-empty"
                  >
                    Loading attendance...
                  </td>
                </tr>

              ) : !serviceId ? (

                <tr>
                  <td
                    colSpan={4}
                    className="attendance-empty"
                  >
                    No church service selected.
                  </td>
                </tr>

              ) : !attendanceReady ? (

                <tr>
                  <td
                    colSpan={4}
                    className="attendance-empty"
                  >
                    Attendance records are
                    unavailable. Please refresh
                    and try again.
                  </td>
                </tr>

              ) : filteredMembers.length === 0 ? (

                <tr>
                  <td
                    colSpan={4}
                    className="attendance-empty"
                  >
                    No members found.
                  </td>
                </tr>

              ) : (

                filteredMembers.map((member) => {
                  const status =
                    attendance[
                      String(member.id)
                    ] || "not recorded";

                  const saving =
                    savingId ===
                    String(member.id);

                  return (
                    <tr key={member.id}>

                      <td>
                        {member.membership_number}
                      </td>

                      <td>
                        {[
                          member.first_name,
                          member.other_names,
                          member.last_name,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      </td>

                      <td>

                        <span
                          className={`attendance-status ${
                            status === "not recorded"
                              ? "pending"
                              : status
                          }`}
                        >
                          {status}
                        </span>

                      </td>

                      <td>

                        <div className="attendance-actions">

                          {ATTENDANCE_STATUSES.map(
                            (option) => (

                              <button
                                type="button"
                                key={option}
                                className={`attendance-action ${
                                  status === option
                                    ? "selected"
                                    : ""
                                }`}
                                disabled={
                                  savingId !== null ||
                                  loading ||
                                  !serviceId ||
                                  !attendanceReady ||
                                  !canAccess
                                }
                                onClick={() =>
                                  handleMarkAttendance(
                                    member.id,
                                    option
                                  )
                                }
                              >
                                {saving
                                  ? "Saving..."
                                  : option}
                              </button>

                            )
                          )}

                        </div>

                      </td>

                    </tr>
                  );
                })

              )}

            </tbody>

          </table>

        </div>

      </div>

    </div>
  );
}