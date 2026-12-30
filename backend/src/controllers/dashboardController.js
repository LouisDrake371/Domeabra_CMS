
import pool from "../config/db.js";

// GET /api/dashboard/stats
export const getDashboardStats = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)::int AS total_members,
        COUNT(*) FILTER (
          WHERE membership_status = 'active'
        )::int AS active_members,
        COUNT(*) FILTER (
          WHERE membership_status = 'inactive'
        )::int AS inactive_members,
        COUNT(*) FILTER (
          WHERE membership_status = 'transferred'
        )::int AS transferred_members,
        COUNT(*) FILTER (
          WHERE membership_status = 'deceased'
        )::int AS deceased_members
      FROM members
    `);

    return res.status(200).json({
      success: true,
      stats: result.rows[0],
    });
  } catch (error) {
    console.error("Dashboard stats error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve dashboard statistics.",
    });
  }
};
