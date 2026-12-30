
import pool from "../config/db.js";

const validId = (value) => {
  const text = String(value ?? "");

  return (
    /^\d+$/.test(text) &&
    BigInt(text) > 0n &&
    BigInt(text) <= 9223372036854775807n
  );
};

const allowedStatuses = [
  "pending",
  "present",
  "absent",
  "excused",
];

const eventExists = async (eventId) => {
  const result = await pool.query(
    "SELECT id FROM events WHERE id = $1",
    [eventId]
  );

  return result.rowCount > 0;
};

// GET /api/event-registrations/events/:eventId
export const getEventRegistrations = async (req, res) => {
  try {
    const { eventId } = req.params;

    if (!validId(eventId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID.",
      });
    }

    if (!(await eventExists(eventId))) {
      return res.status(404).json({
        success: false,
        message: "Event not found.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        er.id,
        er.event_id,
        er.member_id,
        er.registration_date,
        er.attendance_status,
        m.membership_number,
        m.first_name,
        m.last_name,
        m.phone,
        m.email
      FROM event_registrations er
      JOIN members m ON m.id = er.member_id
      WHERE er.event_id = $1
      ORDER BY er.registration_date DESC, er.id DESC
      `,
      [eventId]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      registrations: result.rows,
    });
  } catch (error) {
    console.error("Get event registrations:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve event registrations.",
    });
  }
};

// POST /api/event-registrations
export const registerMemberForEvent = async (req, res) => {
  try {
    const { event_id, member_id } = req.body || {};

    if (!validId(event_id) || !validId(member_id)) {
      return res.status(400).json({
        success: false,
        message: "Valid event and member IDs are required.",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO event_registrations (
        event_id,
        member_id
      )
      VALUES ($1, $2)
      ON CONFLICT (event_id, member_id) DO NOTHING
      RETURNING *
      `,
      [event_id, member_id]
    );

    if (result.rowCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Member is already registered for this event.",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Member registered successfully.",
      registration: result.rows[0],
    });
  } catch (error) {
    console.error("Register event member:", error);

    if (error.code === "23503") {
      return res.status(404).json({
        success: false,
        message: "Event or member not found.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to register member.",
    });
  }
};

// PATCH /api/event-registrations/:id/attendance
export const updateEventAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { attendance_status } = req.body || {};

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration ID.",
      });
    }

    if (!allowedStatuses.includes(attendance_status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance status.",
      });
    }

    const result = await pool.query(
      `
      UPDATE event_registrations
      SET attendance_status = $1
      WHERE id = $2
      RETURNING *
      `,
      [attendance_status, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Registration not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Event attendance updated successfully.",
      registration: result.rows[0],
    });
  } catch (error) {
    console.error("Update event attendance:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update event attendance.",
    });
  }
};

// GET /api/event-registrations/events/:eventId/summary
export const getEventRegistrationSummary = async (req, res) => {
  try {
    const { eventId } = req.params;

    if (!validId(eventId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID.",
      });
    }

    if (!(await eventExists(eventId))) {
      return res.status(404).json({
        success: false,
        message: "Event not found.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        COUNT(*)::int AS total_registered,
        COUNT(*) FILTER (
          WHERE attendance_status = 'present'
        )::int AS present,
        COUNT(*) FILTER (
          WHERE attendance_status = 'absent'
        )::int AS absent,
        COUNT(*) FILTER (
          WHERE attendance_status = 'excused'
        )::int AS excused,
        COUNT(*) FILTER (
          WHERE attendance_status = 'pending'
        )::int AS pending
      FROM event_registrations
      WHERE event_id = $1
      `,
      [eventId]
    );

    return res.status(200).json({
      success: true,
      summary: result.rows[0],
    });
  } catch (error) {
    console.error("Event registration summary:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve event summary.",
    });
  }
};
