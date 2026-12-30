
import "dotenv/config";
import pool from "../config/db.js";
import { createAuditLog } from "./auditLogger.js";

const testAuditLogger = async () => {
  try {
    const result = await createAuditLog({
      userId: 1,
      action: "AUDIT_TEST",
      tableName: "audit_logs",
      recordId: null,
      details: {
        message: "Domeabra audit logging test",
        module: "System",
        status: "success",
      },
    });

    console.log("Audit log created successfully.");
    console.log(result);

  } catch (error) {
    console.error("Audit logger test failed:", error.message);
    process.exitCode = 1;

  } finally {
    await pool.end();
  }
};

testAuditLogger();
