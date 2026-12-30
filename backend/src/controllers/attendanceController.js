
import pool from "../config/db.js";

const allowedStatuses = ["present", "absent", "excused"];

const validId = (value) =>
  typeof value === "string" &&
  /^\d+$/.test(value) &&
  BigInt(value) > 0n &&
  BigInt(value) <= 9223372036854775807n;

// GET /api/attendance/services/:serviceId
export const getServiceAttendance = async (req, res) => {
  try {
    const { serviceId } = req.params;

    if (!validId(serviceId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid service ID.",
      });
    }

    const service = await pool.query(
      "SELECT id FROM services WHERE id = $1",
      [serviceId]
    );

    if (service.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        a.id,
        a.service_id,
        a.member_id,
        a.attendance_status,
        a.recorded_at,
        m.membership_number,
        m.first_name,
        m.last_name,
        m.other_names
      FROM attendance a
      JOIN members m ON m.id = a.member_id
      WHERE a.service_id = $1
      ORDER BY m.first_name, m.last_name
      `,
      [serviceId]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      attendance: result.rows,
    });
  } catch (error) {
    console.error("Get attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve attendance.",
    });
  }
};

// POST /api/attendance
export const recordAttendance = async (req, res) => {
  try {
    const {
      service_id,
      member_id,
      attendance_status = "present",
    } = req.body || {};

    if (
      !validId(String(service_id ?? "")) ||
      !validId(String(member_id ?? ""))
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid service_id and member_id are required.",
      });
    }

    if (!allowedStatuses.includes(attendance_status)) {
      return res.status(400).json({
        success: false,
        message:
          "Attendance status must be present, absent, or excused.",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO attendance (
        service_id,
        member_id,
        attendance_status
      )
      VALUES ($1, $2, $3)
      ON CONFLICT (service_id, member_id)
      DO UPDATE SET
        attendance_status = EXCLUDED.attendance_status,
        recorded_at = CURRENT_TIMESTAMP
      RETURNING *
      `,
      [service_id, member_id, attendance_status]
    );

    return res.status(200).json({
      success: true,
      message: "Attendance recorded successfully.",
      attendance: result.rows[0],
    });
  } catch (error) {
    console.error("Record attendance error:", error);

    if (error.code === "23503") {
      return res.status(400).json({
        success: false,
        message: "Service or member does not exist.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to record attendance.",
    });
  }
};

// GET /api/attendance/services/:serviceId/summary
export const getAttendanceSummary = async (req, res) => {
  try {
    const { serviceId } = req.params;

    if (!validId(serviceId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid service ID.",
      });
    }

    const service = await pool.query(
      "SELECT id FROM services WHERE id = $1",
      [serviceId]
    );

    if (service.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        COUNT(*)::int AS total_recorded,
        COUNT(*) FILTER (
          WHERE attendance_status = 'present'
        )::int AS present,
        COUNT(*) FILTER (
          WHERE attendance_status = 'absent'
        )::int AS absent,
        COUNT(*) FILTER (
          WHERE attendance_status = 'excused'
        )::int AS excused
      FROM attendance
      WHERE service_id = $1
      `,
      [serviceId]
    );

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });
  } catch (error) {
    console.error("Attendance summary error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve attendance summary.",
    });
  }
};
