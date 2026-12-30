
import pool from "../config/db.js";

// =============================================
// HELPER FUNCTIONS
// =============================================

const allowedGenders = ["male", "female", "other"];

const allowedStatuses = [
  "active",
  "inactive",
  "transferred",
  "deceased",
];

const allowedFields = [
  "membership_number",
  "first_name",
  "last_name",
  "other_names",
  "gender",
  "date_of_birth",
  "phone",
  "email",
  "address",
  "occupation",
  "marital_status",
  "membership_status",
  "joined_date",
];

const requiredFields = [
  "membership_number",
  "first_name",
  "last_name",
];

const maxLengths = {
  membership_number: 30,
  first_name: 80,
  last_name: 80,
  other_names: 100,
  gender: 20,
  phone: 30,
  email: 150,
  occupation: 100,
  marital_status: 30,
  membership_status: 30,
};

const dateFields = ["date_of_birth", "joined_date"];

const isValidDate = (value) => {
  if (typeof value !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const validateMemberField = (field, value) => {
  if (value === null || value === "") {
    if (requiredFields.includes(field)) {
      return `${field} is required.`;
    }

    if (field === "membership_status") {
      return "Membership status cannot be empty.";
    }

    return null;
  }

  if (typeof value !== "string") {
    return `${field} must be a string.`;
  }

  if (
    maxLengths[field] &&
    value.length > maxLengths[field]
  ) {
    return `${field} exceeds the maximum allowed length.`;
  }

  if (
    field === "gender" &&
    !allowedGenders.includes(value)
  ) {
    return "Invalid gender value.";
  }

  if (
    field === "membership_status" &&
    !allowedStatuses.includes(value)
  ) {
    return "Invalid membership status.";
  }

  if (dateFields.includes(field) && !isValidDate(value)) {
    return `${field} must be a valid date in YYYY-MM-DD format.`;
  }

  return null;
};

const normalizeMemberInput = (body) => {
  const data = {};

  for (const field of allowedFields) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) {
      continue;
    }

    const value = body[field];

    data[field] =
      typeof value === "string" ? value.trim() : value;
  }

  return data;
};

const handleDatabaseError = (error, res, action) => {
  console.error(`${action} member error:`, error);

  if (
    error.code === "23505" &&
    error.constraint === "members_membership_number_key"
  ) {
    return res.status(409).json({
      success: false,
      message: "This membership number already exists.",
    });
  }

  if (
    ["23514", "22001", "22007", "22008", "22P02"].includes(
      error.code
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid member information.",
    });
  }

  return res.status(500).json({
    success: false,
    message: `Unable to ${action} member.`,
  });
};

// =============================================
// GET ALL MEMBERS
// GET /api/members
// =============================================

export const getMembers = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
        id,
        membership_number,
        first_name,
        last_name,
        other_names,
        gender,
        date_of_birth,
        phone,
        email,
        address,
        occupation,
        marital_status,
        membership_status,
        joined_date,
        created_at,
        updated_at
       FROM members
       ORDER BY created_at DESC, id DESC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      members: result.rows,
    });
  } catch (error) {
    return handleDatabaseError(error, res, "retrieve");
  }
};

// =============================================
// REGISTER NEW MEMBER
// POST /api/members
// =============================================

export const createMember = async (req, res) => {
  try {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body)
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid member information object is required.",
      });
    }

    const data = normalizeMemberInput(req.body);

    for (const field of requiredFields) {
      if (!data[field]) {
        return res.status(400).json({
          success: false,
          message: `${field} is required.`,
        });
      }
    }

    for (const [field, value] of Object.entries(data)) {
      const error = validateMemberField(field, value);

      if (error) {
        return res.status(400).json({
          success: false,
          message: error,
        });
      }
    }

    const result = await pool.query(
      `INSERT INTO members (
        membership_number,
        first_name,
        last_name,
        other_names,
        gender,
        date_of_birth,
        phone,
        email,
        address,
        occupation,
        marital_status,
        membership_status,
        joined_date
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13
      )
      RETURNING *`,
      [
        data.membership_number,
        data.first_name,
        data.last_name,
        data.other_names || null,
        data.gender || null,
        data.date_of_birth || null,
        data.phone || null,
        data.email || null,
        data.address || null,
        data.occupation || null,
        data.marital_status || null,
        data.membership_status || "active",
        data.joined_date || new Date().toISOString().slice(0, 10),
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Church member registered successfully.",
      member: result.rows[0],
    });
  } catch (error) {
    return handleDatabaseError(error, res, "register");
  }
};

// =============================================
// UPDATE EXISTING MEMBER
// PUT /api/members/:id
// =============================================

export const updateMember = async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id) || BigInt(id) < 1n) {
      return res.status(400).json({
        success: false,
        message: "Invalid member ID.",
      });
    }

    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body)
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid member information object is required.",
      });
    }

    const data = normalizeMemberInput(req.body);

    const updates = [];
    const values = [];

    for (const field of allowedFields) {
      if (
        !Object.prototype.hasOwnProperty.call(data, field)
      ) {
        continue;
      }

      let value = data[field];

      const error = validateMemberField(field, value);

      if (error) {
        return res.status(400).json({
          success: false,
          message: error,
        });
      }

      if (value === "") {
        value = null;
      }

      values.push(value);

      updates.push(`${field} = $${values.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided for updating.",
      });
    }

    values.push(id);

    const result = await pool.query(
      `UPDATE members
       SET ${updates.join(", ")},
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Member not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Member updated successfully.",
      member: result.rows[0],
    });
  } catch (error) {
    return handleDatabaseError(error, res, "update");
  }
};
