import multer from "multer";
import sharp from "sharp";

// ======================================================
// CHURCH LOGO UPLOAD CONFIGURATION
// ======================================================

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const MAX_REQUEST_BYTES =
  MAX_LOGO_BYTES + 64 * 1024;

const MAX_INPUT_DIMENSION = 4096;
const MAX_INPUT_PIXELS = 16000000;

const MAX_OUTPUT_DIMENSION = 512;

const MAX_CONCURRENT_UPLOADS = 2;

const MIME_FORMATS = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpeg"],
  ["image/webp", "webp"],
]);

// Restrict simultaneous uploads per Node.js process.
// Each administrator can have one active upload.

const activeUploads = new Set();

// ======================================================
// CUSTOM UPLOAD ERROR
// ======================================================

class LogoUploadError extends Error {
  constructor(status, message) {
    super(message);

    this.status = status;
  }
}

// ======================================================
// MULTER UPLOAD CONFIGURATION
// ======================================================

const receiveLogo = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_LOGO_BYTES,

    files: 1,

    fields: 0,

    parts: 2,

    fieldNameSize: 32,

    fieldSize: 1,

    fieldNestingDepth: 0,

    fieldArrayIndexLimit: 0,

    headerPairs: 32,
  },

  // Preliminary MIME type validation.
  // Actual file contents are validated separately.

  fileFilter: (req, file, callback) => {
    if (!MIME_FORMATS.has(file.mimetype)) {
      return callback(
        new LogoUploadError(
          415,
          "Only PNG, JPEG and WebP images are accepted."
        )
      );
    }

    return callback(null, true);
  },
}).single("logo");

// ======================================================
// PARSE MULTIPART UPLOAD
// ======================================================

const parseLogo = (req, res) =>
  new Promise((resolve, reject) => {
    const onClose = () => {
      reject(
        new LogoUploadError(
          400,
          "Upload connection closed."
        )
      );
    };

    res.once("close", onClose);

    try {
      receiveLogo(req, res, (error) => {
        res.removeListener(
          "close",
          onClose
        );

        if (error) {
          return reject(error);
        }

        resolve();
      });

    } catch (error) {
      res.removeListener(
        "close",
        onClose
      );

      reject(error);
    }
  });

// ======================================================
// VERIFY IMAGE FILE SIGNATURE
// ======================================================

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

const detectImageFormat = (buffer) => {
  if (!Buffer.isBuffer(buffer)) {
    return null;
  }

  // PNG signature

  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(PNG_SIGNATURE)
  ) {
    return "png";
  }

  // JPEG signature

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpeg";
  }

  // WebP signature

  if (
    buffer.length >= 12 &&
    buffer.toString(
      "ascii",
      0,
      4
    ) === "RIFF" &&

    buffer.toString(
      "ascii",
      8,
      12
    ) === "WEBP"
  ) {
    return "webp";
  }

  return null;
};

// ======================================================
// VALIDATE AND PROCESS CHURCH LOGO
// ======================================================

export const normalizeChurchLogo = async (
  file
) => {
  // Ensure a file was uploaded.

  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0
  ) {
    throw new LogoUploadError(
      400,
      "Please select a church logo."
    );
  }

  // Verify file size.

  if (
    file.buffer.length > MAX_LOGO_BYTES
  ) {
    throw new LogoUploadError(
      413,
      "Church logo must not exceed 2 MB."
    );
  }

  // Verify actual image format.

  const format = detectImageFormat(
    file.buffer
  );

  if (
    !format ||
    MIME_FORMATS.get(file.mimetype) !== format
  ) {
    throw new LogoUploadError(
      415,
      "The file content does not match an approved image type."
    );
  }

  try {
    // Only process the approved memory buffer.
    // Never load arbitrary file paths or external URLs.

    const image = sharp(file.buffer, {
      failOn: "warning",

      limitInputPixels:
        MAX_INPUT_PIXELS,

      animated: false,

      unlimited: false,
    });

    // Read image metadata.

    const metadata = await image.metadata();

    // Validate decoded image format and dimensions.

    if (
      metadata.format !== format ||

      !Number.isInteger(metadata.width) ||

      !Number.isInteger(metadata.height) ||

      metadata.width < 1 ||

      metadata.height < 1
    ) {
      throw new LogoUploadError(
        422,
        "Invalid or unreadable image."
      );
    }

    // Restrict input dimensions and pixel count.

    if (
      metadata.width > MAX_INPUT_DIMENSION ||

      metadata.height > MAX_INPUT_DIMENSION ||

      metadata.width * metadata.height >
        MAX_INPUT_PIXELS
    ) {
      throw new LogoUploadError(
        422,
        "Logo dimensions are too large. Use an image up to 4096 pixels per side and 16 megapixels."
      );
    }

    // Reject multiple frames reported by the decoder.

    if ((metadata.pages ?? 1) > 1) {
      throw new LogoUploadError(
        422,
        "Please upload a static image, not an animated image."
      );
    }

    // ==============================================
    // RESIZE AND CONVERT IMAGE TO PNG
    // ==============================================

    const { data, info } = await image
      .autoOrient()

      .resize({
        width: MAX_OUTPUT_DIMENSION,

        height: MAX_OUTPUT_DIMENSION,

        fit: "inside",

        withoutEnlargement: true,
      })

      .png({
        compressionLevel: 6,
      })

      .toBuffer({
        resolveWithObject: true,
      });

    // ==============================================
    // VERIFY PROCESSED IMAGE
    // ==============================================

    if (
      info.format !== "png" ||

      !Number.isInteger(info.width) ||

      !Number.isInteger(info.height) ||

      info.width < 1 ||

      info.height < 1 ||

      info.width > MAX_OUTPUT_DIMENSION ||

      info.height > MAX_OUTPUT_DIMENSION ||

      !Buffer.isBuffer(data) ||

      data.length === 0 ||

      data.length > MAX_LOGO_BYTES ||

      detectImageFormat(data) !== "png"
    ) {
      throw new LogoUploadError(
        422,
        "Unable to prepare a valid church logo."
      );
    }

    // Return only the processed image.
    // Do not retain the original filename.

    return {
      buffer: data,

      mimetype: "image/png",

      extension: ".png",

      size: data.length,

      width: info.width,

      height: info.height,
    };

  } catch (error) {
    if (error instanceof LogoUploadError) {
      throw error;
    }

    throw new LogoUploadError(
      422,
      "The image could not be processed. Choose a valid, undamaged image within the upload limits."
    );
  }
};

// ======================================================
// SAFE UPLOAD ERROR HANDLING
// ======================================================

const sendUploadError = (res, error) => {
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

  // Handle validation errors.

  if (error instanceof LogoUploadError) {
    return res.status(error.status).json({
      success: false,

      message: error.message,
    });
  }

  // Handle Multer upload errors.

  if (error instanceof multer.MulterError) {
    const tooLarge =
      error.code === "LIMIT_FILE_SIZE";

    return res
      .status(tooLarge ? 413 : 400)
      .json({
        success: false,

        message: tooLarge
          ? "Church logo must not exceed 2 MB."
          : "Send exactly one image using the logo field, without additional form fields.",
      });
  }

  console.error(
    "Logo upload error:",

    error?.code ||
      error?.name ||
      "UNKNOWN_ERROR"
  );

  return res.status(400).json({
    success: false,

    message:
      "Unable to read the logo upload.",
  });
};

// ======================================================
// ADMINISTRATOR-ONLY LOGO UPLOAD MIDDLEWARE
// ======================================================

// Mount this middleware after protect
// and authorize("admin").

export const uploadChurchLogo = async (
  req,
  res,
  next
) => {
  res.set(
    "Cache-Control",
    "private, no-store"
  );

  // ==============================================
  // VERIFY AUTHENTICATION
  // ==============================================

  if (!req.user?.id) {
    return res.status(401).json({
      success: false,

      message:
        "Authentication required.",
    });
  }

  // ==============================================
  // VERIFY ADMINISTRATOR ROLE
  // ==============================================

  if (req.user.role !== "admin") {
    return res.status(403).json({
      success: false,

      message:
        "Only administrators can upload church logos.",
    });
  }

  // ==============================================
  // VERIFY REQUEST CONTENT TYPE
  // ==============================================

  if (!req.is("multipart/form-data")) {
    return res.status(415).json({
      success: false,

      message:
        "Use multipart/form-data to upload a logo.",
    });
  }

  // ==============================================
  // VERIFY DECLARED REQUEST SIZE
  // ==============================================

  const length =
    req.headers["content-length"];

  if (
    length !== undefined &&

    (
      !/^\d+$/.test(length) ||

      Number(length) > MAX_REQUEST_BYTES
    )
  ) {
    return res.status(413).json({
      success: false,

      message:
        "Logo upload exceeds the permitted request size.",
    });
  }

  // ==============================================
  // LIMIT CONCURRENT LOGO UPLOADS
  // ==============================================

  const key = String(req.user.id);

  if (
    activeUploads.has(key) ||

    activeUploads.size >=
      MAX_CONCURRENT_UPLOADS
  ) {
    return res.status(429).json({
      success: false,

      message:
        "An upload is already being processed. Please try again shortly.",
    });
  }

  activeUploads.add(key);

  // ==============================================
  // PROCESS THE UPLOADED IMAGE
  // ==============================================

  try {
    await parseLogo(req, res);

    if (
      res.destroyed ||
      req.aborted
    ) {
      return;
    }

    req.churchLogo =
      await normalizeChurchLogo(
        req.file
      );

  } catch (error) {
    return sendUploadError(
      res,
      error
    );

  } finally {
    // Remove the original upload reference
    // and release the upload slot.

    delete req.file;

    activeUploads.delete(key);
  }

  // Do not proceed after the connection closes.

  if (
    res.destroyed ||
    req.aborted
  ) {
    delete req.churchLogo;

    return;
  }

  // Pass the validated PNG to the controller.

  return next();
};

// ======================================================
// DEFAULT EXPORT
// ======================================================

export default uploadChurchLogo;

// ======================================================
// END OF UPLOAD MIDDLEWARE
// ======================================================