
import pool from "../config/db.js";

// GET /api/services
export const getServices = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        service_name,
        service_date,
        start_time,
        end_time,
        location,
        description
      FROM services
      ORDER BY service_date DESC, start_time DESC NULLS LAST
    `);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      services: result.rows,
    });
  } catch (error) {
    console.error("Get services error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve church services.",
    });
  }
};


// POST /api/services
export const createService = async (req, res) => {
  try {
    const {
      service_name,
      service_date,
      start_time,
      end_time,
      location,
      description,
    } = req.body || {};

    if (
      typeof service_name !== "string" ||
      !service_name.trim() ||
      typeof service_date !== "string" ||
      !service_date.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Service name and date are required.",
      });
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    if (
      !datePattern.test(service_date) ||
      Number.isNaN(Date.parse(service_date))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid service date.",
      });
    }

    if (service_name.trim().length > 120) {
      return res.status(400).json({
        success: false,
        message: "Service name is too long.",
      });
    }

    if (
      location &&
      (typeof location !== "string" || location.length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid service location.",
      });
    }

    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (
      (start_time && !timePattern.test(start_time)) ||
      (end_time && !timePattern.test(end_time))
    ) {
      return res.status(400).json({
        success: false,
        message: "Time must use HH:MM format.",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO services (
        service_name,
        service_date,
        start_time,
        end_time,
        location,
        description
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
      `,
      [
        service_name.trim(),
        service_date,
        start_time || null,
        end_time || null,
        location?.trim() || null,
        description?.trim() || null,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Church service created successfully.",
      service: result.rows[0],
    });
  } catch (error) {
    console.error("Create service error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create church service.",
    });
  }
};
