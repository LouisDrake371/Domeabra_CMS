
import pool from "../config/db.js";
import { createAuditLog } from "../utils/auditLogger.js";

// =====================================================
// DOMEABRA - DEPARTMENTS MANAGEMENT CONTROLLER
// =====================================================


// ==================== CONSTANTS ====================

const ALLOWED_ROLES = [
  "admin",
  "pastor",
  "accountant",
  "secretary",
  "worker",
];

const MANAGEMENT_ROLES = [
  "admin",
  "pastor",
];

const MEMBERSHIP_ROLES = [
  "admin",
  "pastor",
  "secretary",
];

const MAX_BIGINT = 9223372036854775807n;
const MAX_PAGE_SIZE = 100;
const MAX_DESCRIPTION_LENGTH = 5000;
const DEPARTMENT_LOCK = 74001;


// ==================== COMMON SELECT ====================

const departmentSelect = `
  SELECT
    d.id,
    d.department_name,
    d.description,
    d.leader_id,
    d.is_active,
    d.created_at,
    d.updated_at,

    CASE
      WHEN m.id IS NOT NULL
      THEN CONCAT_WS(
        ' ',
        m.first_name,
        m.last_name
      )
      ELSE NULL
    END AS leader_name,

    m.membership_number
      AS leader_membership_number,

    m.membership_status
      AS leader_membership_status,

    (
      SELECT COUNT(*)::integer
      FROM public.member_departments md
      WHERE md.department_id = d.id
    ) AS total_members,

    (
      SELECT COUNT(*)::integer
      FROM public.member_departments md
      JOIN public.members dm
        ON dm.id = md.member_id
      WHERE md.department_id = d.id
        AND dm.membership_status = 'active'
    ) AS active_members

  FROM public.departments d

  LEFT JOIN public.members m
    ON m.id = d.leader_id
`;


// ==================== ERROR HANDLING ====================

const createError = (
  message,
  statusCode = 400,
  responseCode = null
) => {
  const error = new Error(message);

  error.statusCode = statusCode;
  error.responseCode = responseCode;

  return error;
};

const handleError = (res, error) => {
  if (error.code === "23505") {
    return res.status(409).json({
      success: false,
      message:
        "A department or membership record already exists.",
    });
  }

  if (error.code === "23503") {
    return res.status(409).json({
      success: false,
      message:
        "The referenced member or department is unavailable.",
    });
  }

  if (
    error.code === "55P03" ||
    error.code === "57014" ||
    error.code === "40001" ||
    error.code === "40P01"
  ) {
    return res.status(503).json({
      success: false,
      message:
        "The database is temporarily busy. Please try again.",
    });
  }

  if (
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,

      ...(error.responseCode
        ? { code: error.responseCode }
        : {}),
    });
  }

  console.error(
    "Departments controller error:",
    error.code || "UNKNOWN_ERROR"
  );

  return res.status(500).json({
    success: false,
    message:
      "An unexpected departments management error occurred.",
  });
};


// ==================== VALIDATION ====================

const validId = (value) => {
  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    return false;
  }

  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value)
  ) {
    return false;
  }

  const text = String(value);

  if (
    !/^[1-9]\d{0,18}$/.test(text)
  ) {
    return false;
  }

  try {
    const id = BigInt(text);

    return id > 0n && id <= MAX_BIGINT;
  } catch {
    return false;
  }
};

const requireValidId = (
  value,
  label = "ID"
) => {
  if (!validId(value)) {
    throw createError(
      `Invalid ${label}.`
    );
  }

  return String(value);
};

const validateBody = (
  body,
  allowedFields
) => {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw createError(
      "A valid request body is required."
    );
  }

  const invalidFields =
    Object.keys(body).filter(
      (field) =>
        !allowedFields.includes(field)
    );

  if (invalidFields.length > 0) {
    throw createError(
      "The request contains unsupported fields."
    );
  }
};

const normalizeDepartmentName = (
  value
) => {
  if (typeof value !== "string") {
    throw createError(
      "Department name is required."
    );
  }

  const name = value.trim();

  if (
    name.length < 1 ||
    name.length > 120
  ) {
    throw createError(
      "Department name must contain between 1 and 120 characters."
    );
  }

  return name;
};

const normalizeDescription = (
  value
) => {
  if (
    value === undefined ||
    value === null
  ) {
    return null;
  }

  if (typeof value !== "string") {
    throw createError(
      "Description must be text."
    );
  }

  const description = value.trim();

  if (
    description.length >
    MAX_DESCRIPTION_LENGTH
  ) {
    throw createError(
      "Description cannot exceed 5000 characters."
    );
  }

  return description || null;
};

const parsePositiveInteger = (
  value,
  fallback,
  maximum,
  label
) => {
  if (value === undefined) {
    return fallback;
  }

  if (
    typeof value !== "string" ||
    !/^[1-9]\d*$/.test(value)
  ) {
    throw createError(
      `Invalid ${label}.`
    );
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number < 1 ||
    number > maximum
  ) {
    throw createError(
      `Invalid ${label}.`
    );
  }

  return number;
};

const parsePagination = (query) => {
  const page = parsePositiveInteger(
    query.page,
    1,
    1000000,
    "page number"
  );

  const limit = parsePositiveInteger(
    query.limit,
    20,
    MAX_PAGE_SIZE,
    "page size"
  );

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
};

const parseSearch = (value) => {
  if (value === undefined) {
    return "";
  }

  if (
    typeof value !== "string" ||
    value.length > 150
  ) {
    throw createError(
      "Invalid search value."
    );
  }

  return value.trim();
};

const parseBooleanFilter = (
  value,
  label
) => {
  if (
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  throw createError(
    `Invalid ${label} filter.`
  );
};


// ==================== AUTHORIZATION ====================

const requireRole = (
  req,
  roles = ALLOWED_ROLES
) => {
  if (
    !req.user ||
    !validId(req.user.id)
  ) {
    throw createError(
      "Authentication required.",
      401
    );
  }

  if (req.user.is_active !== true) {
    throw createError(
      "Your account is inactive.",
      403,
      "ACCOUNT_DEACTIVATED"
    );
  }

  if (
    req.user.must_change_password === true
  ) {
    throw createError(
      "You must change your password.",
      403,
      "PASSWORD_CHANGE_REQUIRED"
    );
  }

  if (!roles.includes(req.user.role)) {
    throw createError(
      "You do not have permission to perform this action.",
      403
    );
  }
};


// ==================== TRANSACTION HELPER ====================

const withTransaction = async (
  callback,
  readOnly = false
) => {
  const client = await pool.connect();

  let discardClient = false;

  try {
    if (readOnly) {
      await client.query(
        "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
      );
    } else {
      await client.query("BEGIN");
    }

    await client.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    await client.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    const result = await callback(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discardClient = true;
    }

    throw error;
  } finally {
    client.release(discardClient);
  }
};


// ==================== MUTATION SECURITY ====================

const lockAuthorizedUser = async (
  client,
  req,
  roles
) => {
  requireRole(req, roles);

  // Serialize department mutations.
  await client.query(
    `
      SELECT pg_advisory_xact_lock(
        $1::bigint
      )
    `,
    [DEPARTMENT_LOCK]
  );

  const result = await client.query(
    `
      SELECT
        id,
        role,
        is_active,
        token_version,
        must_change_password
      FROM public.users
      WHERE id = $1
      FOR SHARE
    `,
    [req.user.id]
  );

  if (result.rowCount === 0) {
    throw createError(
      "Your account is unavailable.",
      401
    );
  }

  const user = result.rows[0];

  if (!user.is_active) {
    throw createError(
      "Your account has been deactivated.",
      403,
      "ACCOUNT_DEACTIVATED"
    );
  }

  if (
    user.token_version !==
    req.user.token_version
  ) {
    throw createError(
      "Your session has been revoked.",
      401,
      "SESSION_REVOKED"
    );
  }

  if (user.must_change_password) {
    throw createError(
      "You must change your password.",
      403,
      "PASSWORD_CHANGE_REQUIRED"
    );
  }

  if (!roles.includes(user.role)) {
    throw createError(
      "Insufficient permissions.",
      403
    );
  }

  return user;
};


// ==================== DEPARTMENT HELPERS ====================

const getDepartmentRecord = async (
  db,
  departmentId
) => {
  const result = await db.query(
    `
      ${departmentSelect}
      WHERE d.id = $1
    `,
    [departmentId]
  );

  if (result.rowCount === 0) {
    throw createError(
      "Department not found.",
      404
    );
  }

  return result.rows[0];
};

const lockDepartment = async (
  client,
  departmentId
) => {
  const result = await client.query(
    `
      SELECT
        id,
        department_name,
        description,
        leader_id,
        is_active
      FROM public.departments
      WHERE id = $1
      FOR UPDATE
    `,
    [departmentId]
  );

  if (result.rowCount === 0) {
    throw createError(
      "Department not found.",
      404
    );
  }

  return result.rows[0];
};

const ensureDepartmentActive = (
  department
) => {
  if (!department.is_active) {
    throw createError(
      "This department is inactive.",
      409
    );
  }
};

const ensureNameAvailable = async (
  client,
  departmentName,
  excludeId = null
) => {
  const result = await client.query(
    `
      SELECT id
      FROM public.departments
      WHERE LOWER(TRIM(department_name))
        = LOWER(TRIM($1))
        AND (
          $2::bigint IS NULL
          OR id <> $2::bigint
        )
      LIMIT 1
    `,
    [departmentName, excludeId]
  );

  if (result.rowCount > 0) {
    throw createError(
      "A department with this name already exists.",
      409
    );
  }
};


// ==================== MEMBER HELPERS ====================

const lockMember = async (
  client,
  memberId
) => {
  const result = await client.query(
    `
      SELECT
        id,
        membership_number,
        first_name,
        last_name,
        membership_status
      FROM public.members
      WHERE id = $1
      FOR SHARE
    `,
    [memberId]
  );

  if (result.rowCount === 0) {
    throw createError(
      "Church member not found.",
      404
    );
  }

  return result.rows[0];
};

const ensureMemberActive = (
  member
) => {
  if (
    member.membership_status !== "active"
  ) {
    throw createError(
      "Only active church members are eligible for this action.",
      409
    );
  }
};

const getMembership = async (
  client,
  departmentId,
  memberId
) => {
  const result = await client.query(
    `
      SELECT
        id,
        member_id,
        department_id,
        joined_at
      FROM public.member_departments
      WHERE department_id = $1
        AND member_id = $2
      FOR UPDATE
    `,
    [departmentId, memberId]
  );

  return result.rows[0] || null;
};


// ==================== AUDIT LOGGING ====================

const logDepartmentActivity = async (
  client,
  req,
  action,
  tableName,
  recordId,
  details = {}
) => {
  await createAuditLog({
    userId: req.user.id,
    action,
    tableName,
    recordId,

    details: {
      role: req.user.role,
      ...details,
      status: "success",
    },

    db: client,
  });
};


// =====================================================
// 1. GET ALL DEPARTMENTS
// =====================================================

export const getDepartments = async (
  req,
  res
) => {
  try {
    requireRole(req);

    const {
      page,
      limit,
      offset,
    } = parsePagination(req.query);

    const search = parseSearch(
      req.query.search
    );

    const isActive = parseBooleanFilter(
      req.query.is_active,
      "department status"
    );

    const hasLeader = parseBooleanFilter(
      req.query.has_leader,
      "leadership"
    );

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);

      const index = values.length;

      conditions.push(`
        (
          d.department_name ILIKE $${index}
          OR COALESCE(
            d.description, ''
          ) ILIKE $${index}
          OR CONCAT_WS(
            ' ',
            m.first_name,
            m.last_name
          ) ILIKE $${index}
        )
      `);
    }

    if (isActive !== null) {
      values.push(isActive);

      conditions.push(
        `d.is_active = $${values.length}`
      );
    }

    if (hasLeader !== null) {
      conditions.push(
        hasLeader
          ? "d.leader_id IS NOT NULL"
          : "d.leader_id IS NULL"
      );
    }

    const whereClause =
      conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const result = await withTransaction(
      async (client) => {
        const countResult =
          await client.query(
            `
              SELECT COUNT(*)::integer
                AS total
              FROM public.departments d
              LEFT JOIN public.members m
                ON m.id = d.leader_id
              ${whereClause}
            `,
            values
          );

        const total =
          countResult.rows[0].total;

        const departmentsResult =
          await client.query(
            `
              ${departmentSelect}
              ${whereClause}

              ORDER BY
                d.created_at DESC,
                d.id DESC

              LIMIT $${values.length + 1}
              OFFSET $${values.length + 2}
            `,
            [...values, limit, offset]
          );

        return {
          total,
          departments:
            departmentsResult.rows,
        };
      },
      true
    );

    return res.status(200).json({
      success: true,

      count: result.departments.length,

      pagination: {
        page,
        limit,
        total: result.total,

        total_pages: Math.ceil(
          result.total / limit
        ),
      },

      departments: result.departments,
    });
  } catch (error) {
    return handleError(res, error);
  }
};


// =====================================================
// 2. GET DEPARTMENTS SUMMARY
// =====================================================

export const getDepartmentsSummary =
  async (req, res) => {
    try {
      requireRole(req);

      const summary = await withTransaction(
        async (client) => {
          const departmentsResult =
            await client.query(`
              SELECT
                COUNT(*)::integer
                  AS total_departments,

                COUNT(*) FILTER (
                  WHERE is_active = TRUE
                )::integer
                  AS active_departments,

                COUNT(*) FILTER (
                  WHERE is_active = FALSE
                )::integer
                  AS inactive_departments,

                COUNT(*) FILTER (
                  WHERE leader_id IS NOT NULL
                )::integer
                  AS departments_with_leaders,

                COUNT(*) FILTER (
                  WHERE leader_id IS NULL
                )::integer
                  AS departments_without_leaders

              FROM public.departments
            `);

          const membershipResult =
            await client.query(`
              SELECT
                COUNT(*)::integer
                  AS total_enrollments,

                COUNT(
                  DISTINCT md.member_id
                )::integer
                  AS enrolled_members,

                COUNT(*) FILTER (
                  WHERE d.is_active = TRUE
                    AND m.membership_status
                      = 'active'
                )::integer
                  AS active_enrollments,

                COUNT(
                  DISTINCT md.member_id
                ) FILTER (
                  WHERE d.is_active = TRUE
                    AND m.membership_status
                      = 'active'
                )::integer
                  AS active_enrolled_members

              FROM public.member_departments md

              JOIN public.departments d
                ON d.id = md.department_id

              JOIN public.members m
                ON m.id = md.member_id
            `);

          const unassignedResult =
            await client.query(`
              SELECT COUNT(*)::integer
                AS unassigned_members

              FROM public.members m

              WHERE
                m.membership_status = 'active'

                AND NOT EXISTS (
                  SELECT 1

                  FROM public.member_departments md

                  JOIN public.departments d
                    ON d.id = md.department_id

                  WHERE md.member_id = m.id
                    AND d.is_active = TRUE
                )
            `);

          return {
            ...departmentsResult.rows[0],
            ...membershipResult.rows[0],
            ...unassignedResult.rows[0],
          };
        },
        true
      );

      return res.status(200).json({
        success: true,
        summary,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 3. GET DEPARTMENT BY ID
// =====================================================

export const getDepartmentById =
  async (req, res) => {
    try {
      requireRole(req);

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      const department =
        await getDepartmentRecord(
          pool,
          departmentId
        );

      return res.status(200).json({
        success: true,
        department,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 4. CREATE DEPARTMENT
// =====================================================

export const createDepartment =
  async (req, res) => {
    try {
      requireRole(
        req,
        MANAGEMENT_ROLES
      );

      validateBody(req.body, [
        "department_name",
        "description",
      ]);

      const departmentName =
        normalizeDepartmentName(
          req.body.department_name
        );

      const description =
        normalizeDescription(
          req.body.description
        );

      const department =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              MANAGEMENT_ROLES
            );

            await ensureNameAvailable(
              client,
              departmentName
            );

            const result =
              await client.query(
                `
                  INSERT INTO public.departments (
                    department_name,
                    description,
                    is_active
                  )
                  VALUES ($1, $2, TRUE)
                  RETURNING id
                `,
                [
                  departmentName,
                  description,
                ]
              );

            const departmentId =
              result.rows[0].id;

            await logDepartmentActivity(
              client,
              req,
              "DEPARTMENT_CREATED",
              "departments",
              departmentId,
              {
                is_active: true,
              }
            );

            return getDepartmentRecord(
              client,
              departmentId
            );
          }
        );

      return res.status(201).json({
        success: true,
        message:
          "Department created successfully.",
        department,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 5. UPDATE DEPARTMENT
// =====================================================

export const updateDepartment =
  async (req, res) => {
    try {
      requireRole(
        req,
        MANAGEMENT_ROLES
      );

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      validateBody(req.body, [
        "department_name",
        "description",
      ]);

      if (
        Object.keys(req.body).length === 0
      ) {
        throw createError(
          "No update fields were provided."
        );
      }

      const result =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              MANAGEMENT_ROLES
            );

            const department =
              await lockDepartment(
                client,
                departmentId
              );

            const departmentName =
              req.body.department_name !==
              undefined
                ? normalizeDepartmentName(
                    req.body.department_name
                  )
                : department.department_name;

            const description =
              req.body.description !==
              undefined
                ? normalizeDescription(
                    req.body.description
                  )
                : department.description;

            const updatedFields = [];

            if (
              departmentName !==
              department.department_name
            ) {
              await ensureNameAvailable(
                client,
                departmentName,
                departmentId
              );

              updatedFields.push(
                "department_name"
              );
            }

            if (
              description !==
              department.description
            ) {
              updatedFields.push(
                "description"
              );
            }

            if (
              updatedFields.length === 0
            ) {
              return {
                changed: false,

                department:
                  await getDepartmentRecord(
                    client,
                    departmentId
                  ),
              };
            }

            await client.query(
              `
                UPDATE public.departments

                SET
                  department_name = $1,
                  description = $2

                WHERE id = $3
              `,
              [
                departmentName,
                description,
                departmentId,
              ]
            );

            await logDepartmentActivity(
              client,
              req,
              "DEPARTMENT_UPDATED",
              "departments",
              departmentId,
              {
                updated_fields:
                  updatedFields,
              }
            );

            return {
              changed: true,

              department:
                await getDepartmentRecord(
                  client,
                  departmentId
                ),
            };
          }
        );

      return res.status(200).json({
        success: true,

        message: result.changed
          ? "Department updated successfully."
          : "No department changes were required.",

        ...result,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 6. ACTIVATE OR DEACTIVATE DEPARTMENT
// =====================================================

export const updateDepartmentStatus =
  async (req, res) => {
    try {
      requireRole(req, ["admin"]);

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      validateBody(req.body, [
        "is_active",
      ]);

      if (
        typeof req.body.is_active !==
        "boolean"
      ) {
        throw createError(
          "Department status must be true or false."
        );
      }

      const isActive =
        req.body.is_active;

      const result =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              ["admin"]
            );

            const department =
              await lockDepartment(
                client,
                departmentId
              );

            if (
              department.is_active ===
              isActive
            ) {
              return {
                changed: false,

                department:
                  await getDepartmentRecord(
                    client,
                    departmentId
                  ),
              };
            }

            // Validate existing leadership
            // before reactivating a department.

            if (
              isActive &&
              department.leader_id
            ) {
              const leader =
                await lockMember(
                  client,
                  department.leader_id
                );

              const membership =
                await getMembership(
                  client,
                  departmentId,
                  department.leader_id
                );

              if (
                leader.membership_status !==
                  "active" ||
                !membership
              ) {
                throw createError(
                  "Remove the ineligible department leader before reactivation.",
                  409
                );
              }
            }

            await client.query(
              `
                UPDATE public.departments
                SET is_active = $1
                WHERE id = $2
              `,
              [
                isActive,
                departmentId,
              ]
            );

            await logDepartmentActivity(
              client,
              req,

              isActive
                ? "DEPARTMENT_ACTIVATED"
                : "DEPARTMENT_DEACTIVATED",

              "departments",
              departmentId,

              {
                previous_status:
                  department.is_active,

                new_status: isActive,

                memberships_preserved:
                  true,
              }
            );

            return {
              changed: true,

              department:
                await getDepartmentRecord(
                  client,
                  departmentId
                ),
            };
          }
        );

      return res.status(200).json({
        success: true,

        message: !result.changed
          ? "Department status is unchanged."
          : isActive
            ? "Department activated successfully."
            : "Department deactivated successfully.",

        ...result,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 7. ASSIGN OR REMOVE DEPARTMENT LEADER
// =====================================================

export const assignDepartmentLeader =
  async (req, res) => {
    try {
      requireRole(
        req,
        MANAGEMENT_ROLES
      );

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      validateBody(req.body, [
        "leader_id",
      ]);

      if (
        req.body.leader_id === undefined
      ) {
        throw createError(
          "Leader ID is required. Use null to remove the current leader."
        );
      }

      const leaderId =
        req.body.leader_id === null
          ? null
          : requireValidId(
              req.body.leader_id,
              "leader ID"
            );

      const result =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              MANAGEMENT_ROLES
            );

            const department =
              await lockDepartment(
                client,
                departmentId
              );

            if (leaderId !== null) {
              ensureDepartmentActive(
                department
              );

              const leader =
                await lockMember(
                  client,
                  leaderId
                );

              ensureMemberActive(leader);

              const membership =
                await getMembership(
                  client,
                  departmentId,
                  leaderId
                );

              if (!membership) {
                throw createError(
                  "The selected leader must first be enrolled in this department.",
                  409
                );
              }
            }

            const previousLeaderId =
              department.leader_id === null
                ? null
                : String(
                    department.leader_id
                  );

            if (
              previousLeaderId === leaderId
            ) {
              return {
                changed: false,

                department:
                  await getDepartmentRecord(
                    client,
                    departmentId
                  ),
              };
            }

            await client.query(
              `
                UPDATE public.departments
                SET leader_id = $1
                WHERE id = $2
              `,
              [
                leaderId,
                departmentId,
              ]
            );

            await logDepartmentActivity(
              client,
              req,

              leaderId === null
                ? "DEPARTMENT_LEADER_REMOVED"
                : "DEPARTMENT_LEADER_ASSIGNED",

              "departments",
              departmentId,

              {
                previous_leader_id:
                  previousLeaderId,

                new_leader_id:
                  leaderId,
              }
            );

            return {
              changed: true,

              department:
                await getDepartmentRecord(
                  client,
                  departmentId
                ),
            };
          }
        );

      return res.status(200).json({
        success: true,

        message: !result.changed
          ? "Department leadership is unchanged."
          : leaderId === null
            ? "Department leader removed successfully."
            : "Department leader assigned successfully.",

        ...result,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 8. GET DEPARTMENT MEMBERS
// =====================================================

export const getDepartmentMembers =
  async (req, res) => {
    try {
      requireRole(req);

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      const {
        page,
        limit,
        offset,
      } = parsePagination(req.query);

      const search = parseSearch(
        req.query.search
      );

      const values = [departmentId];

      const conditions = [
        "md.department_id = $1",
      ];

      if (search) {
        values.push(`%${search}%`);

        const index = values.length;

        conditions.push(`
          (
            m.membership_number
              ILIKE $${index}

            OR CONCAT_WS(
              ' ',
              m.first_name,
              m.last_name,
              m.other_names
            ) ILIKE $${index}
          )
        `);
      }

      const membershipStatus =
        req.query.membership_status;

      if (
        membershipStatus !== undefined &&
        membershipStatus !== ""
      ) {
        if (
          typeof membershipStatus !==
            "string" ||
          ![
            "active",
            "inactive",
            "transferred",
          ].includes(membershipStatus)
        ) {
          throw createError(
            "Invalid membership status."
          );
        }

        values.push(membershipStatus);

        conditions.push(
          `m.membership_status = $${values.length}`
        );
      }

      const whereClause =
        `WHERE ${conditions.join(" AND ")}`;

      const result =
        await withTransaction(
          async (client) => {
            const department =
              await getDepartmentRecord(
                client,
                departmentId
              );

            const countResult =
              await client.query(
                `
                  SELECT COUNT(*)::integer
                    AS total

                  FROM public.member_departments md

                  JOIN public.members m
                    ON m.id = md.member_id

                  ${whereClause}
                `,
                values
              );

            const membersResult =
              await client.query(
                `
                  SELECT
                    md.id
                      AS enrollment_id,

                    md.member_id,
                    md.department_id,
                    md.joined_at,

                    m.membership_number,
                    m.first_name,
                    m.last_name,
                    m.other_names,
                    m.membership_status,

                    COALESCE(
                      d.leader_id = m.id,
                      FALSE
                    ) AS is_leader

                  FROM public.member_departments md

                  JOIN public.members m
                    ON m.id = md.member_id

                  JOIN public.departments d
                    ON d.id = md.department_id

                  ${whereClause}

                  ORDER BY
                    is_leader DESC,
                    m.first_name ASC,
                    m.last_name ASC,
                    m.id ASC

                  LIMIT $${values.length + 1}
                  OFFSET $${values.length + 2}
                `,
                [
                  ...values,
                  limit,
                  offset,
                ]
              );

            return {
              department,

              total:
                countResult.rows[0].total,

              members:
                membersResult.rows,
            };
          },
          true
        );

      return res.status(200).json({
        success: true,

        department: result.department,

        count: result.members.length,

        pagination: {
          page,
          limit,
          total: result.total,

          total_pages: Math.ceil(
            result.total / limit
          ),
        },

        members: result.members,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 9. GET ELIGIBLE MEMBERS FOR ENROLLMENT
// =====================================================

export const getEligibleMembers =
  async (req, res) => {
    try {
      requireRole(
        req,
        MEMBERSHIP_ROLES
      );

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      const {
        page,
        limit,
        offset,
      } = parsePagination(req.query);

      const search = parseSearch(
        req.query.search
      );

      const values = [departmentId];

      const conditions = [
        "m.membership_status = 'active'",

        `
          NOT EXISTS (
            SELECT 1

            FROM public.member_departments md

            WHERE md.member_id = m.id
              AND md.department_id = $1
          )
        `,
      ];

      if (search) {
        values.push(`%${search}%`);

        const index = values.length;

        conditions.push(`
          (
            m.membership_number
              ILIKE $${index}

            OR CONCAT_WS(
              ' ',
              m.first_name,
              m.last_name,
              m.other_names
            ) ILIKE $${index}
          )
        `);
      }

      const whereClause =
        `WHERE ${conditions.join(" AND ")}`;

      const result =
        await withTransaction(
          async (client) => {
            const department =
              await getDepartmentRecord(
                client,
                departmentId
              );

            ensureDepartmentActive(
              department
            );

            const countResult =
              await client.query(
                `
                  SELECT COUNT(*)::integer
                    AS total

                  FROM public.members m

                  ${whereClause}
                `,
                values
              );

            const membersResult =
              await client.query(
                `
                  SELECT
                    m.id,
                    m.membership_number,
                    m.first_name,
                    m.last_name,
                    m.other_names,
                    m.membership_status

                  FROM public.members m

                  ${whereClause}

                  ORDER BY
                    m.first_name ASC,
                    m.last_name ASC,
                    m.id ASC

                  LIMIT $${values.length + 1}
                  OFFSET $${values.length + 2}
                `,
                [
                  ...values,
                  limit,
                  offset,
                ]
              );

            return {
              total:
                countResult.rows[0].total,

              members:
                membersResult.rows,
            };
          },
          true
        );

      return res.status(200).json({
        success: true,

        count: result.members.length,

        pagination: {
          page,
          limit,
          total: result.total,

          total_pages: Math.ceil(
            result.total / limit
          ),
        },

        members: result.members,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 10. ENROLL MEMBER IN DEPARTMENT
// =====================================================

export const addDepartmentMember =
  async (req, res) => {
    try {
      requireRole(
        req,
        MEMBERSHIP_ROLES
      );

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      validateBody(req.body, [
        "member_id",
      ]);

      const memberId =
        requireValidId(
          req.body.member_id,
          "member ID"
        );

      const membership =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              MEMBERSHIP_ROLES
            );

            const department =
              await lockDepartment(
                client,
                departmentId
              );

            ensureDepartmentActive(
              department
            );

            const member =
              await lockMember(
                client,
                memberId
              );

            ensureMemberActive(member);

            const existingMembership =
              await getMembership(
                client,
                departmentId,
                memberId
              );

            if (existingMembership) {
              throw createError(
                "This member is already enrolled in the department.",
                409
              );
            }

            const result =
              await client.query(
                `
                  INSERT INTO public.member_departments (
                    member_id,
                    department_id
                  )

                  VALUES ($1, $2)

                  RETURNING
                    id,
                    member_id,
                    department_id,
                    joined_at
                `,
                [
                  memberId,
                  departmentId,
                ]
              );

            const enrollment =
              result.rows[0];

            await logDepartmentActivity(
              client,
              req,
              "DEPARTMENT_MEMBER_ADDED",
              "member_departments",
              enrollment.id,
              {
                department_id:
                  departmentId,

                member_id:
                  memberId,
              }
            );

            return enrollment;
          }
        );

      return res.status(201).json({
        success: true,

        message:
          "Member enrolled successfully.",

        membership,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 11. REMOVE MEMBER FROM DEPARTMENT
// =====================================================

export const removeDepartmentMember =
  async (req, res) => {
    try {
      requireRole(
        req,
        MEMBERSHIP_ROLES
      );

      const departmentId =
        requireValidId(
          req.params.id,
          "department ID"
        );

      const memberId =
        requireValidId(
          req.params.memberId,
          "member ID"
        );

      await withTransaction(
        async (client) => {
          await lockAuthorizedUser(
            client,
            req,
            MEMBERSHIP_ROLES
          );

          const department =
            await lockDepartment(
              client,
              departmentId
            );

          const membership =
            await getMembership(
              client,
              departmentId,
              memberId
            );

          if (!membership) {
            throw createError(
              "Department membership not found.",
              404
            );
          }

          if (
            department.leader_id !== null &&
            String(department.leader_id) ===
              memberId
          ) {
            throw createError(
              "Remove or replace this member as department leader before removing their enrollment.",
              409
            );
          }

          await client.query(
            `
              DELETE FROM public.member_departments
              WHERE id = $1
            `,
            [membership.id]
          );

          await logDepartmentActivity(
            client,
            req,
            "DEPARTMENT_MEMBER_REMOVED",
            "member_departments",
            membership.id,
            {
              department_id:
                departmentId,

              member_id:
                memberId,
            }
          );
        }
      );

      return res.status(200).json({
        success: true,

        message:
          "Member removed from the department successfully.",
      });
    } catch (error) {
      return handleError(res, error);
    }
  };


// =====================================================
// 12. TRANSFER MEMBER BETWEEN DEPARTMENTS
// =====================================================

export const transferDepartmentMember =
  async (req, res) => {
    try {
      requireRole(
        req,
        MEMBERSHIP_ROLES
      );

      const sourceDepartmentId =
        requireValidId(
          req.params.id,
          "source department ID"
        );

      validateBody(req.body, [
        "member_id",
        "target_department_id",
      ]);

      const memberId =
        requireValidId(
          req.body.member_id,
          "member ID"
        );

      const targetDepartmentId =
        requireValidId(
          req.body.target_department_id,
          "target department ID"
        );

      if (
        sourceDepartmentId ===
        targetDepartmentId
      ) {
        throw createError(
          "Source and target departments must be different."
        );
      }

      const result =
        await withTransaction(
          async (client) => {
            await lockAuthorizedUser(
              client,
              req,
              MEMBERSHIP_ROLES
            );

            const departmentIds = [
              sourceDepartmentId,
              targetDepartmentId,
            ].sort((a, b) =>
              BigInt(a) < BigInt(b)
                ? -1
                : BigInt(a) > BigInt(b)
                  ? 1
                  : 0
            );

            const lockedDepartments =
              new Map();

            for (
              const id of departmentIds
            ) {
              const department =
                await lockDepartment(
                  client,
                  id
                );

              lockedDepartments.set(
                id,
                department
              );
            }

            const sourceDepartment =
              lockedDepartments.get(
                sourceDepartmentId
              );

            const targetDepartment =
              lockedDepartments.get(
                targetDepartmentId
              );

            ensureDepartmentActive(
              targetDepartment
            );

            const member =
              await lockMember(
                client,
                memberId
              );

            ensureMemberActive(member);

            const sourceMembership =
              await getMembership(
                client,
                sourceDepartmentId,
                memberId
              );

            if (!sourceMembership) {
              throw createError(
                "The member is not enrolled in the source department.",
                404
              );
            }

            if (
              sourceDepartment.leader_id !==
                null &&
              String(
                sourceDepartment.leader_id
              ) === memberId
            ) {
              throw createError(
                "Remove or replace the member as department leader before transferring them.",
                409
              );
            }

            const targetMembership =
              await getMembership(
                client,
                targetDepartmentId,
                memberId
              );

            if (targetMembership) {
              throw createError(
                "The member is already enrolled in the target department.",
                409
              );
            }

            const transferResult =
              await client.query(
                `
                  UPDATE public.member_departments

                  SET
                    department_id = $1,
                    joined_at = CURRENT_TIMESTAMP

                  WHERE id = $2

                  RETURNING
                    id,
                    member_id,
                    department_id,
                    joined_at
                `,
                [
                  targetDepartmentId,
                  sourceMembership.id,
                ]
              );

            const membership =
              transferResult.rows[0];

            await logDepartmentActivity(
              client,
              req,
              "DEPARTMENT_MEMBER_TRANSFERRED",
              "member_departments",
              membership.id,
              {
                member_id:
                  memberId,

                source_department_id:
                  sourceDepartmentId,

                target_department_id:
                  targetDepartmentId,

                previous_joined_at:
                  sourceMembership.joined_at,
              }
            );

            return {
              membership,

              source_department: {
                id: sourceDepartment.id,

                department_name:
                  sourceDepartment.department_name,
              },

              target_department: {
                id: targetDepartment.id,

                department_name:
                  targetDepartment.department_name,
              },
            };
          }
        );

      return res.status(200).json({
        success: true,

        message:
          "Member transferred successfully.",

        ...result,
      });
    } catch (error) {
      return handleError(res, error);
    }
  };
