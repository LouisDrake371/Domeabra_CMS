import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  Users,
  Search,
  Plus,
  X,
  RefreshCw,
  Eye,
  Pencil,
} from "lucide-react";

import apiClient, {
  getStoredUser,
  getApiErrorMessage,
} from "../api/apiClient";

import "./Members.css";

// ==========================================
// EMPTY MEMBER FORM
// ==========================================

const createEmptyForm = () => ({
  membership_number: "",
  first_name: "",
  last_name: "",
  other_names: "",
  gender: "",
  date_of_birth: "",
  phone: "",
  email: "",
  address: "",
  occupation: "",
  marital_status: "",
  membership_status: "active",
  joined_date: new Date().toLocaleDateString("en-CA"),
});

const formatDate = (value) => {
  if (!value) return "";
  return String(value).slice(0, 10);
};

// ==========================================
// MEMBER FORM FIELDS
// ==========================================

const formFields = [
  {
    name: "membership_number",
    label: "Membership Number",
    type: "text",
    required: true,
    maxLength: 30,
  },
  {
    name: "first_name",
    label: "First Name",
    type: "text",
    required: true,
    maxLength: 80,
  },
  {
    name: "last_name",
    label: "Last Name",
    type: "text",
    required: true,
    maxLength: 80,
  },
  {
    name: "other_names",
    label: "Other Names",
    type: "text",
    maxLength: 100,
  },
  {
    name: "date_of_birth",
    label: "Date of Birth",
    type: "date",
  },
  {
    name: "phone",
    label: "Phone Number",
    type: "tel",
    maxLength: 30,
  },
  {
    name: "email",
    label: "Email Address",
    type: "email",
    maxLength: 150,
  },
  {
    name: "address",
    label: "Residential Address",
    type: "text",
  },
  {
    name: "occupation",
    label: "Occupation",
    type: "text",
    maxLength: 100,
  },
  {
    name: "joined_date",
    label: "Date Joined",
    type: "date",
  },
];

// ==========================================
// MAIN MEMBERS COMPONENT
// ==========================================

export default function Members() {
  const [members, setMembers] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(createEmptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingMember, setEditingMember] =
    useState(null);
  const [viewingMember, setViewingMember] =
    useState(null);

  // ==========================================
  // REQUEST AND COMPONENT REFERENCES
  // ==========================================

  const mountedRef = useRef(false);
  const fetchControllerRef = useRef(null);
  const saveControllerRef = useRef(null);
  const savingRef = useRef(false);

  // ==========================================
  // ROLE-BASED ACCESS CONTROL
  // ==========================================

  const user = getStoredUser();

  const canEdit =
    user?.role === "admin" ||
    user?.role === "secretary";

  // ==========================================
  // FETCH MEMBERS
  // CENTRALIZED API CLIENT
  // ==========================================

  const fetchMembers = useCallback(async () => {
    if (!mountedRef.current) return;

    // Cancel any previous member-list request.

    fetchControllerRef.current?.abort();

    const controller = new AbortController();

    fetchControllerRef.current = controller;

    setLoading(true);
    setError("");

    try {
      const response = await apiClient.get(
        "/members",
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

      setMembers(
        Array.isArray(response.data.members)
          ? response.data.members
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

      setMembers([]);

      setError(
        getApiErrorMessage(
          err,
          "Unable to load church members."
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

    fetchMembers();

    return () => {
      mountedRef.current = false;

      fetchControllerRef.current?.abort();
      saveControllerRef.current?.abort();

      fetchControllerRef.current = null;
      saveControllerRef.current = null;
    };
  }, [fetchMembers]);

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
  // OPEN ADD MEMBER FORM
  // ==========================================

  const handleAdd = () => {
    if (!canEdit || savingRef.current) return;

    setError("");
    setMessage("");
    setEditingMember(null);
    setForm(createEmptyForm());
    setShowForm(true);
  };

  // ==========================================
  // OPEN EDIT MEMBER FORM
  // ==========================================

  const handleEdit = (member) => {
    if (
      !canEdit ||
      !member ||
      savingRef.current
    ) {
      return;
    }

    setError("");
    setMessage("");
    setEditingMember(member);

    setForm({
      membership_number:
        member.membership_number || "",

      first_name:
        member.first_name || "",

      last_name:
        member.last_name || "",

      other_names:
        member.other_names || "",

      gender:
        member.gender || "",

      date_of_birth:
        formatDate(member.date_of_birth),

      phone:
        member.phone || "",

      email:
        member.email || "",

      address:
        member.address || "",

      occupation:
        member.occupation || "",

      marital_status:
        member.marital_status || "",

      membership_status:
        member.membership_status || "active",

      joined_date:
        formatDate(member.joined_date),
    });

    setShowForm(true);
  };

  // ==========================================
  // CLOSE MEMBER FORM
  // ==========================================

  const handleCloseForm = () => {
    if (savingRef.current) return;

    setShowForm(false);
    setEditingMember(null);
    setError("");
  };

  // ==========================================
  // REGISTER OR UPDATE MEMBER
  // CENTRALIZED API CLIENT
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;

    if (!canEdit) {
      setError(
        "You do not have permission to save church members."
      );
      return;
    }

    savingRef.current = true;

    const controller = new AbortController();

    saveControllerRef.current = controller;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      if (editingMember) {
        await apiClient.put(
          `/members/${editingMember.id}`,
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
          "Church member updated successfully."
        );
      } else {
        await apiClient.post(
          "/members",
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
          "Church member registered successfully."
        );
      }

      setShowForm(false);
      setEditingMember(null);
      setForm(createEmptyForm());

      await fetchMembers();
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
          "Unable to save church member."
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
  // SEARCH MEMBERS
  // ==========================================

  const filteredMembers = members.filter(
    (member) => {
      const searchableText = [
        member.membership_number,
        member.first_name,
        member.last_name,
        member.other_names,
        member.phone,
        member.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(
        search.toLowerCase().trim()
      );
    }
  );

  // ==========================================
  // RENDER MEMBERS PAGE
  // ==========================================

  return (
    <div className="members-page">

      {/* PAGE HEADING */}

      <div className="members-heading">
        <div>
          <h1>Church Members</h1>

          <p>
            Manage Domeabra Church membership
            records.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            className="members-add-btn"
            onClick={handleAdd}
            disabled={saving}
          >
            <Plus size={18} />

            Add Member
          </button>
        )}
      </div>

      {/* MEMBERSHIP SUMMARY */}

      <div className="members-summary">

        <div className="members-summary-icon">
          <Users size={26} />
        </div>

        <div>
          <span>
            Total Registered Members
          </span>

          <h2>
            {loading
              ? "..."
              : error && members.length === 0
              ? "—"
              : members.length}
          </h2>
        </div>

      </div>

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="members-alert success"
          role="status"
        >
          {message}
        </div>
      )}

      {/* ERROR MESSAGE */}

      {!showForm && error && (
        <div
          className="members-alert error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* MEMBERS TABLE */}

      <div className="members-table-card">

        <div className="members-toolbar">

          <div className="members-search">

            <Search size={19} />

            <input
              type="search"
              placeholder="Search members..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

          </div>

          <button
            type="button"
            className="members-refresh"
            onClick={fetchMembers}
            disabled={loading || saving}
          >
            <RefreshCw size={18} />

            Refresh
          </button>

        </div>

        <div className="members-table-wrapper">

          <table className="members-table">

            <thead>
              <tr>
                <th>Membership No.</th>
                <th>Full Name</th>
                <th>Gender</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Joined Date</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td
                    colSpan={7}
                    className="members-empty"
                  >
                    Loading members...
                  </td>
                </tr>

              ) : error &&
                members.length === 0 ? (

                <tr>
                  <td
                    colSpan={7}
                    className="members-empty"
                  >
                    Member records are unavailable.
                  </td>
                </tr>

              ) : filteredMembers.length === 0 ? (

                <tr>
                  <td
                    colSpan={7}
                    className="members-empty"
                  >
                    No members found.
                  </td>
                </tr>

              ) : (

                filteredMembers.map((member) => (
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
                      {member.gender || "—"}
                    </td>

                    <td>
                      {member.phone || "—"}
                    </td>

                    <td>
                      <span
                        className={`member-status ${
                          member.membership_status
                        }`}
                      >
                        {member.membership_status ||
                          "—"}
                      </span>
                    </td>

                    <td>
                      {formatDate(
                        member.joined_date
                      ) || "—"}
                    </td>

                    <td>

                      <div className="member-actions">

                        <button
                          type="button"
                          className="member-view-btn"
                          onClick={() =>
                            setViewingMember(member)
                          }
                        >
                          <Eye size={16} />

                          View
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            className="member-edit-btn"
                            onClick={() =>
                              handleEdit(member)
                            }
                            disabled={saving}
                          >
                            <Pencil size={16} />

                            Edit
                          </button>
                        )}

                      </div>

                    </td>

                  </tr>
                ))

              )}

            </tbody>

          </table>

        </div>

      </div>

      {/* ADD / EDIT MEMBER MODAL */}

      {showForm && canEdit && (

        <div className="member-modal-overlay">

          <div
            className="member-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-form-title"
          >

            <div className="member-modal-header">

              <h2 id="member-form-title">
                {editingMember
                  ? "Edit Church Member"
                  : "Register Church Member"}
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
                className="members-alert error"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit}>

              <div className="member-form-grid">

                {formFields.map((field) => (

                  <div
                    className="member-form-field"
                    key={field.name}
                  >

                    <label htmlFor={field.name}>
                      {field.label}
                    </label>

                    <input
                      id={field.name}
                      name={field.name}
                      type={field.type}
                      value={form[field.name]}
                      onChange={handleChange}
                      required={
                        field.required || false
                      }
                      maxLength={field.maxLength}
                      disabled={saving}
                    />

                  </div>

                ))}

                {/* GENDER */}

                <div className="member-form-field">

                  <label htmlFor="gender">
                    Gender
                  </label>

                  <select
                    id="gender"
                    name="gender"
                    value={form.gender}
                    onChange={handleChange}
                    disabled={saving}
                  >
                    <option value="">
                      Select Gender
                    </option>

                    <option value="male">
                      Male
                    </option>

                    <option value="female">
                      Female
                    </option>

                    <option value="other">
                      Other
                    </option>

                  </select>

                </div>

                {/* MARITAL STATUS */}

                <div className="member-form-field">

                  <label htmlFor="marital_status">
                    Marital Status
                  </label>

                  <select
                    id="marital_status"
                    name="marital_status"
                    value={form.marital_status}
                    onChange={handleChange}
                    disabled={saving}
                  >

                    <option value="">
                      Select Status
                    </option>

                    <option value="single">
                      Single
                    </option>

                    <option value="married">
                      Married
                    </option>

                    <option value="divorced">
                      Divorced
                    </option>

                    <option value="widowed">
                      Widowed
                    </option>

                  </select>

                </div>

                {/* MEMBERSHIP STATUS */}

                <div className="member-form-field">

                  <label htmlFor="membership_status">
                    Membership Status
                  </label>

                  <select
                    id="membership_status"
                    name="membership_status"
                    value={form.membership_status}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  >

                    <option value="active">
                      Active
                    </option>

                    <option value="inactive">
                      Inactive
                    </option>

                    <option value="transferred">
                      Transferred
                    </option>

                    <option value="deceased">
                      Deceased
                    </option>

                  </select>

                </div>

              </div>

              {/* FORM ACTIONS */}

              <div className="member-form-actions">

                <button
                  type="button"
                  className="member-cancel-btn"
                  onClick={handleCloseForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="members-add-btn"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingMember
                    ? "Save Changes"
                    : "Register Member"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

      {/* VIEW MEMBER PROFILE MODAL */}

      {viewingMember && (

        <div className="member-modal-overlay">

          <div
            className="member-modal member-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-profile-title"
          >

            <div className="member-modal-header">

              <h2 id="member-profile-title">
                Member Profile
              </h2>

              <button
                type="button"
                onClick={() =>
                  setViewingMember(null)
                }
                aria-label="Close profile"
              >
                <X size={22} />
              </button>

            </div>

            <div className="member-profile-grid">

              {[
                [
                  "Membership Number",
                  viewingMember.membership_number,
                ],
                [
                  "Full Name",
                  [
                    viewingMember.first_name,
                    viewingMember.other_names,
                    viewingMember.last_name,
                  ]
                    .filter(Boolean)
                    .join(" "),
                ],
                [
                  "Gender",
                  viewingMember.gender,
                ],
                [
                  "Date of Birth",
                  formatDate(
                    viewingMember.date_of_birth
                  ),
                ],
                [
                  "Phone",
                  viewingMember.phone,
                ],
                [
                  "Email",
                  viewingMember.email,
                ],
                [
                  "Address",
                  viewingMember.address,
                ],
                [
                  "Occupation",
                  viewingMember.occupation,
                ],
                [
                  "Marital Status",
                  viewingMember.marital_status,
                ],
                [
                  "Membership Status",
                  viewingMember.membership_status,
                ],
                [
                  "Date Joined",
                  formatDate(
                    viewingMember.joined_date
                  ),
                ],
              ].map(([label, value]) => (

                <div
                  className="member-profile-field"
                  key={label}
                >

                  <span>{label}</span>

                  <strong>
                    {value || "—"}
                  </strong>

                </div>

              ))}

            </div>

            {/* PROFILE ACTIONS */}

            <div className="member-form-actions">

              <button
                type="button"
                className="member-cancel-btn"
                onClick={() =>
                  setViewingMember(null)
                }
              >
                Close
              </button>

              {canEdit && (
                <button
                  type="button"
                  className="members-add-btn"
                  disabled={saving}
                  onClick={() => {
                    const member = viewingMember;

                    setViewingMember(null);

                    handleEdit(member);
                  }}
                >
                  <Pencil size={17} />

                  Edit Member
                </button>
              )}

            </div>

          </div>

        </div>

      )}

    </div>
  );
}