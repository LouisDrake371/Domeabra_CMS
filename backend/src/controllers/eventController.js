
import pool from "../config/db.js";

const validDate = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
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

const validTime = (value) =>
  typeof value === "string" &&
  /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const validId = (value) => {
  const text = String(value ?? "");

  return (
    /^\d+$/.test(text) &&
    BigInt(text) > 0n &&
    BigInt(text) <= 9223372036854775807n
  );
};

// GET /api/events
export const getEvents = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        event_name,
        description,
        event_date,
        start_time,
        end_time,
        location,
        created_by,
        created_at
      FROM events
      ORDER BY event_date DESC, start_time ASC NULLS LAST
    `);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      events: result.rows,
    });
  } catch (error) {
    console.error("Get events error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve church events.",
    });
  }
};

// GET /api/events/:id
export const getEventById = async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID.",
      });
    }

    const result = await pool.query(
      `
      SELECT
        id,
        event_name,
        description,
        event_date,
        start_time,
        end_time,
        location,
        created_by,
        created_at
      FROM events
      WHERE id = $1
      `,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Event not found.",
      });
    }

    return res.status(200).json({
      success: true,
      event: result.rows[0],
    });
  } catch (error) {
    console.error("Get event error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve event details.",
    });
  }
};

// POST /api/events
export const createEvent = async (req, res) => {
  try {
    const {
      event_name,
      description,
      event_date,
      start_time,
      end_time,
      location,
    } = req.body || {};

    if (
      typeof event_name !== "string" ||
      !event_name.trim() ||
      event_name.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Event name is required (max 150 characters).",
      });
    }

    if (!validDate(event_date)) {
      return res.status(400).json({
        success: false,
        message: "A valid event date (YYYY-MM-DD) is required.",
      });
    }

    if (
      start_time != null &&
      start_time !== "" &&
      !validTime(start_time)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid start time. Use HH:MM format.",
      });
    }

    if (
      end_time != null &&
      end_time !== "" &&
      !validTime(end_time)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid end time. Use HH:MM format.",
      });
    }

    if (
      start_time &&
      end_time &&
      end_time <= start_time
    ) {
      return res.status(400).json({
        success: false,
        message: "End time must be later than start time.",
      });
    }

    if (
      location != null &&
      (typeof location !== "string" ||
        location.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Location must be text (max 150 characters).",
      });
    }

    if (
      description != null &&
      typeof description !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Description must be text.",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO events (
        event_name,
        description,
        event_date,
        start_time,
        end_time,
        location
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
      `,
      [
        event_name.trim(),
        description?.trim() || null,
        event_date,
        start_time || null,
        end_time || null,
        location?.trim() || null,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Church event created successfully.",
      event: result.rows[0],
    });
  } catch (error) {
    console.error("Create event error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create church event.",
    });
  }
};
