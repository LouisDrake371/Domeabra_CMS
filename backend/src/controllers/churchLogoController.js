import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import * as fs from "node:fs/promises";

import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// ======================================================
// CHURCH LOGO STORAGE CONFIGURATION
// ======================================================

const LOGO_DIRECTORY = fileURLToPath(
  new URL(
    "../../uploads/church-logos/",
    import.meta.url
  )
);

const LOGO_PREFIX = "/uploads/church-logos/";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const MAX_DIMENSION = 512;

const FILENAME_PATTERN =
  /^logo-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/;

const PNG_SIGNATURE = Buffer.from([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
]);

// ======================================================
// CUSTOM ERROR HANDLER
// ======================================================

class LogoError extends Error {
  constructor(status, message, code) {
    super(message);

    this.status = status;
    this.code = code;
  }
}

// ======================================================
// VALIDATE MANAGED LOGO PATH
// ======================================================

const managedFilename = (url) => {
  if (
    typeof url !== "string" ||
    !url.startsWith(LOGO_PREFIX)
  ) {
    return null;
  }

  const filename = url.slice(
    LOGO_PREFIX.length
  );

  return FILENAME_PATTERN.test(filename)
    ? filename
    : null;
};

const isPng = (buffer) =>
  Buffer.isBuffer(buffer) &&

  buffer.length >= PNG_SIGNATURE.length &&

  buffer
    .subarray(0, PNG_SIGNATURE.length)
    .equals(PNG_SIGNATURE);

// ======================================================
// VERIFY LOGO STORAGE DIRECTORY
// ======================================================

const ensureStorageDirectory = async (
  create = false
) => {
  if (create) {
    await fs.mkdir(LOGO_DIRECTORY, {
      recursive: true,
      mode: 0o700,
    });
  }

  // Reject symbolic links and invalid directories.

  for (const directory of [
    path.dirname(
      path.resolve(LOGO_DIRECTORY)
    ),

    LOGO_DIRECTORY,
  ]) {
    const stat = await fs.lstat(
      path.resolve(directory)
    );

    if (
      stat.isSymbolicLink() ||
      !stat.isDirectory()
    ) {
      throw new Error(
        "Invalid church logo storage directory."
      );
    }
  }
};

// ======================================================
// DELETE PREVIOUS MANAGED LOGO
// ======================================================

const deleteManagedLogo = async (url) => {
  const filename = managedFilename(url);

  if (!filename) {
    return;
  }

  try {
    await ensureStorageDirectory();

    const filePath = path.join(
      LOGO_DIRECTORY,
      filename
    );

    const stat = await fs.lstat(filePath);

    if (
      !stat.isFile() ||
      stat.isSymbolicLink()
    ) {
      console.error(
        "Unexpected church logo storage entry."
      );

      return;
    }

    await fs.unlink(filePath);

  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error(
        "Church logo cleanup failed:",

        error.code ||
          error.name ||
          "UNKNOWN_ERROR"
      );
    }
  }
};

// ======================================================
// SAVE VALIDATED CHURCH LOGO
// ======================================================

const saveManagedLogo = async (buffer) => {
  await ensureStorageDirectory(true);

  // Generate a unique server-controlled filename.

  const filename =
    `logo-${randomUUID()}.png`;

  const url = LOGO_PREFIX + filename;

  const filePath = path.join(
    LOGO_DIRECTORY,
    filename
  );

  let handle;
  let created = false;

  try {
    // Exclusive file creation prevents overwriting
    // an existing image.

    handle = await fs.open(
      filePath,
      "wx",
      0o600
    );

    created = true;

    await handle.writeFile(buffer);

    await handle.sync();

    await handle.close();

    handle = undefined;

    return url;

  } catch (error) {
    if (handle) {
      try {
        await handle.close();

      } catch {
        console.error(
          "Church logo file close failed."
        );
      }
    }

    // Remove partially written files.

    if (created) {
      await deleteManagedLogo(url);
    }

    throw error;
  }
};

// ======================================================
// READ LOCALLY MANAGED CHURCH LOGO
// ======================================================

// This function will also be used during
// PDF report logo integration.

export const readManagedChurchLogo = async (
  url
) => {
  const filename = managedFilename(url);

  if (!filename) {
    return null;
  }

  let handle;

  try {
    await ensureStorageDirectory();

    const filePath = path.join(
      LOGO_DIRECTORY,
      filename
    );

    const before = await fs.lstat(
      filePath
    );

    if (
      !before.isFile() ||
      before.isSymbolicLink()
    ) {
      return null;
    }

    // O_NOFOLLOW is unavailable on Windows.

    const noFollow =
      process.platform === "win32"
        ? 0
        : (fsConstants.O_NOFOLLOW ?? 0);

    handle = await fs.open(
      filePath,

      fsConstants.O_RDONLY | noFollow
    );

    const stat = await handle.stat();

    if (
      !stat.isFile() ||

      stat.size < PNG_SIGNATURE.length ||

      stat.size > MAX_LOGO_BYTES
    ) {
      return null;
    }

    // Limit the read size even if the file changes
    // after obtaining its size.

    const buffer = Buffer.alloc(
      stat.size + 1
    );

    let offset = 0;

    while (offset < buffer.length) {
      const { bytesRead } =
        await handle.read(
          buffer,

          offset,

          buffer.length - offset,

          offset
        );

      if (bytesRead === 0) {
        break;
      }

      offset += bytesRead;
    }

    if (offset !== stat.size) {
      return null;
    }

    const image = buffer.subarray(
      0,
      offset
    );

    return isPng(image)
      ? image
      : null;

  } catch (error) {
    if (
      [
        "ENOENT",
        "ENOTDIR",
        "ELOOP",
      ].includes(error.code)
    ) {
      return null;
    }

    throw error;

  } finally {
    if (handle) {
      await handle.close();
    }
  }
};

// ======================================================
// CHURCH SETTINGS DATABASE QUERY
// ======================================================

const SETTINGS_SELECT = `
  SELECT
    cs.id,
    cs.church_name,
    cs.address,
    cs.phone,
    cs.email,
    cs.website,
    cs.church_motto,
    cs.logo_url,
    cs.report_footer,
    cs.currency,
    cs.timezone,
    cs.created_at,
    cs.updated_at,
    cs.updated_by,

    u.full_name AS updated_by_name

  FROM public.church_settings cs

  LEFT JOIN public.users u
    ON u.id = cs.updated_by

  WHERE cs.singleton_key = TRUE
`;

const getSettings = async (
  db,
  lock = false
) => {
  const { rows } = await db.query(
    SETTINGS_SELECT +
      (lock ? " FOR UPDATE OF cs" : "")
  );

  if (rows.length !== 1) {
    throw new LogoError(
      404,
      "Church settings have not been initialized."
    );
  }

  return rows[0];
};

// ======================================================
// VALIDATE DATABASE IDENTIFIER
// ======================================================

const validId = (value) => {
  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value)
  ) {
    return false;
  }

  const text = String(value ?? "");

  return (
    /^[1-9]\d{0,18}$/.test(text) &&

    BigInt(text) <=
      9223372036854775807n
  );
};

// ======================================================
// VERIFY CURRENT ADMINISTRATOR ACCOUNT
// ======================================================

const getCurrentAdmin = async (
  db,
  req
) => {
  if (!validId(req.user?.id)) {
    throw new LogoError(
      401,
      "Authentication required."
    );
  }

  const { rows } = await db.query(
    `
    SELECT
      id,
      role,
      is_active,
      must_change_password,
      token_version

    FROM public.users

    WHERE id = $1

    FOR SHARE
    `,

    [req.user.id]
  );

  const user = rows[0];

  if (!user) {
    throw new LogoError(
      401,
      "User account no longer exists."
    );
  }

  if (user.is_active !== true) {
    throw new LogoError(
      403,
      "Your account has been deactivated.",
      "ACCOUNT_DEACTIVATED"
    );
  }

  // Verify current JWT session version.

  if (
    req.user.token_version == null ||

    String(user.token_version) !==
      String(req.user.token_version)
  ) {
    throw new LogoError(
      401,
      "Your session has expired. Please log in again."
    );
  }

  if (user.must_change_password === true) {
    throw new LogoError(
      403,
      "You must change your password first.",
      "PASSWORD_CHANGE_REQUIRED"
    );
  }

  if (user.role !== "admin") {
    throw new LogoError(
      403,
      "Only administrators can manage church logos."
    );
  }

  return user;
};

// ======================================================
// VERIFY PROCESSED LOGO FROM UPLOAD MIDDLEWARE
// ======================================================

const validateProcessedLogo = (logo) => {
  // The processed image must originate from
  // uploadMiddleware.js, not req.body.

  if (
    !logo ||

    !isPng(logo.buffer) ||

    logo.mimetype !== "image/png" ||

    logo.extension !== ".png" ||

    logo.size !== logo.buffer.length ||

    logo.size > MAX_LOGO_BYTES ||

    !Number.isInteger(logo.width) ||

    !Number.isInteger(logo.height) ||

    logo.width < 1 ||

    logo.height < 1 ||

    logo.width > MAX_DIMENSION ||

    logo.height > MAX_DIMENSION
  ) {
    throw new LogoError(
      400,
      "A validated church logo is required."
    );
  }

  return logo;
};

// ======================================================
// SEND SAFE ERROR RESPONSE
// ======================================================

const sendError = (res, error) => {
  if (
    res.destroyed ||
    res.headersSent
  ) {
    return;
  }

  res.set(
    "Cache-Control",
    "private, no-store"
  );

  if (error instanceof LogoError) {
    return res.status(error.status).json({
      success: false,

      message: error.message,

      ...(error.code
        ? { code: error.code }
        : {}),
    });
  }

  if (
    [
      "40001",
      "55P03",
      "40P01",
    ].includes(error.code)
  ) {
    return res.status(409).json({
      success: false,

      message:
        "Church settings are busy. Please try again.",
    });
  }

  console.error(
    "Church logo error:",

    error.code ||
      error.name ||
      "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,

    message:
      "Unable to process the church logo. Please try again.",
  });
};

// ======================================================
// CENTRAL CHURCH LOGO MANAGEMENT TRANSACTION
// ======================================================

const changeChurchLogo = async (
  req,
  res,
  remove = false
) => {
  let db;

  let createdUrl = null;

  let commitAttempted = false;

  let committed = false;

  let discardConnection;

  try {
    db = await pool.connect();

    await db.query("BEGIN");

    await db.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    await db.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    // ==============================================
    // VERIFY CURRENT ADMINISTRATOR
    // ==============================================

    const user = await getCurrentAdmin(
      db,
      req
    );

    // Lock the singleton church settings record.

    const existing = await getSettings(
      db,
      true
    );

    const previousUrl =
      existing.logo_url;

    let newUrl = null;

    let logo = null;

    // ==============================================
    // SAVE NEW CHURCH LOGO
    // ==============================================

    if (!remove) {
      logo = validateProcessedLogo(
        req.churchLogo
      );

      // Save the image before updating its
      // reference in PostgreSQL.

      createdUrl = await saveManagedLogo(
        logo.buffer
      );

      newUrl = createdUrl;
    }

    const changed =
      previousUrl !== newUrl;

    let settings = existing;

    // ==============================================
    // UPDATE CHURCH SETTINGS
    // ==============================================

    if (changed) {
      const update = await db.query(
        `
        UPDATE public.church_settings

        SET
          logo_url = $1,

          updated_by = $2

        WHERE id = $3

          AND singleton_key = TRUE

        RETURNING id
        `,

        [
          newUrl,
          user.id,
          existing.id,
        ]
      );

      if (update.rowCount !== 1) {
        throw new LogoError(
          404,
          "Church settings record not found."
        );
      }

      // Retrieve the updated settings.

      settings = await getSettings(db);

      // ============================================
      // DETERMINE AUDIT LOG ACTION
      // ============================================

      const action = remove

        ? "CHURCH_LOGO_REMOVED"

        : previousUrl

          ? "CHURCH_LOGO_REPLACED"

          : "CHURCH_LOGO_UPLOADED";

      // ============================================
      // RECORD CHURCH LOGO ACTIVITY
      // ============================================

      const auditResult =
        await createAuditLog({
          userId: user.id,

          action,

          tableName: "church_settings",

          recordId: settings.id,

          details: {
            role: user.role,

            changed_fields: [
              "logo_url",
            ],

            ...(logo
              ? {
                  file_size_bytes:
                    logo.size,

                  width:
                    logo.width,

                  height:
                    logo.height,
                }
              : {}),

            status: "success",
          },

          db,
        });

      if (auditResult === false) {
        throw new Error(
          "Unable to create church logo audit log."
        );
      }
    }

    // ==============================================
    // COMMIT DATABASE TRANSACTION
    // ==============================================

    commitAttempted = true;

    const commit = await db.query(
      "COMMIT"
    );

    if (commit.command !== "COMMIT") {

      // A confirmed rollback means the new
      // file is not referenced in the database.

      if (commit.command === "ROLLBACK") {
        commitAttempted = false;
      }

      throw new Error(
        "Church logo transaction did not commit."
      );
    }

    committed = true;

    // ==============================================
    // REMOVE THE OLD LOGO AFTER SUCCESSFUL COMMIT
    // ==============================================

    if (changed && previousUrl) {
      await deleteManagedLogo(
        previousUrl
      );
    }

    // ==============================================
    // RETURN UPDATED CHURCH SETTINGS
    // ==============================================

    res.set(
      "Cache-Control",
      "private, no-store"
    );

    return res
      .status(remove ? 200 : 201)
      .json({
        success: true,

        message: remove

          ? changed

            ? "Church logo removed successfully."

            : "No church logo was configured."

          : "Church logo saved successfully.",

        settings,

        changed_fields: changed
          ? ["logo_url"]
          : [],
      });

  } catch (error) {
    // ==============================================
    // ROLLBACK FAILED TRANSACTION
    // ==============================================

    if (db && !committed) {
      try {
        await db.query("ROLLBACK");

      } catch (rollbackError) {
        discardConnection =
          rollbackError;

        console.error(
          "Church logo transaction rollback failed."
        );
      }
    }

    // ==============================================
    // CLEAN UP UNSAVED NEW LOGO
    // ==============================================

    if (createdUrl && !committed) {
      if (!commitAttempted) {

        await deleteManagedLogo(
          createdUrl
        );

      } else {

        // If the commit result is uncertain,
        // retain the image rather than risk
        // deleting the active church logo.

        console.error(
          "Church logo commit outcome uncertain; new file retained."
        );
      }
    }

    if (commitAttempted && !committed) {
      discardConnection =
        discardConnection || error;
    }

    return sendError(res, error);

  } finally {
    // Release the processed upload reference.

    delete req.churchLogo;

    if (db) {
      db.release(discardConnection);
    }
  }
};

// ======================================================
// UPLOAD OR REPLACE CHURCH LOGO
// ======================================================

export const saveChurchLogo = (
  req,
  res
) =>
  changeChurchLogo(
    req,
    res,
    false
  );

// ======================================================
// REMOVE CHURCH LOGO
// ======================================================

export const removeChurchLogo = (
  req,
  res
) =>
  changeChurchLogo(
    req,
    res,
    true
  );

// ======================================================
// GET PUBLIC CHURCH BRANDING
// FOR LOGIN AND DASHBOARD
// ======================================================

export const getPublicChurchBranding =
  async (req, res) => {
    try {
      const { rows } = await pool.query(
        `
        SELECT
          church_name,

          logo_url

        FROM public.church_settings

        WHERE singleton_key = TRUE
        `
      );

      const settings = rows[0];

      res.set(
        "Cache-Control",
        "no-store"
      );

      // Expose only the approved public branding.
      // No contact details or private settings.

      return res.status(200).json({
        success: true,

        branding: {
          church_name:
            settings?.church_name ||
            "Domeabra Church",

          logo_url:
            managedFilename(
              settings?.logo_url
            )

              ? settings.logo_url

              : null,
        },
      });

    } catch (error) {
      return sendError(res, error);
    }
  };

// ======================================================
// SERVE CURRENT PUBLIC CHURCH LOGO
//
// GET /uploads/church-logos/:filename
// ======================================================

export const serveChurchLogo = async (
  req,
  res
) => {
  try {
    const filename = req.params.filename;

    // Reject unapproved filenames and paths.

    if (
      typeof filename !== "string" ||

      !FILENAME_PATTERN.test(filename)
    ) {
      throw new LogoError(
        404,
        "Church logo not found."
      );
    }

    const url =
      LOGO_PREFIX + filename;

    // Only allow access to the currently
    // configured church logo.

    const { rows } = await pool.query(
      `
      SELECT 1

      FROM public.church_settings

      WHERE singleton_key = TRUE

        AND logo_url = $1
      `,

      [url]
    );

    if (rows.length !== 1) {
      throw new LogoError(
        404,
        "Church logo not found."
      );
    }

    const buffer =
      await readManagedChurchLogo(url);

    if (!buffer) {
      throw new LogoError(
        404,
        "Church logo not found."
      );
    }

    // ==============================================
    // SECURE PUBLIC IMAGE RESPONSE
    // ==============================================

    res.set({
      "Content-Type":
        "image/png",

      "Content-Length":
        String(buffer.length),

      "Content-Disposition":
        "inline",

      "X-Content-Type-Options":
        "nosniff",

      "Cross-Origin-Resource-Policy":
        "cross-origin",

      "Cache-Control":
        "no-store",
    });

    return res
      .status(200)
      .send(buffer);

  } catch (error) {
    return sendError(res, error);
  }
};

// ======================================================
// END OF CHURCH LOGO CONTROLLER
// ======================================================