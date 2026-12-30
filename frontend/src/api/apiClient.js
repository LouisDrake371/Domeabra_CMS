
import axios from "axios";

// ==========================================
// API CONFIGURATION
// ==========================================

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000/api"
).replace(/\/+$/, "");

const TOKEN_KEY = "domeabra_token";
const USER_KEY = "domeabra_user";

export const AUTH_EVENTS = Object.freeze({
  SESSION_ENDED: "domeabra:session-ended",
  PASSWORD_CHANGE_REQUIRED:
    "domeabra:password-change-required",
});

// ==========================================
// SESSION MANAGEMENT
// ==========================================

export const getAuthToken = () => {
  return sessionStorage.getItem(TOKEN_KEY);
};

export const getStoredUser = () => {
  try {
    const storedUser = sessionStorage.getItem(USER_KEY);

    if (!storedUser) {
      return null;
    }

    const user = JSON.parse(storedUser);

    if (
      !user ||
      typeof user !== "object" ||
      Array.isArray(user)
    ) {
      return null;
    }

    return user;
  } catch {
    return null;
  }
};

export const saveAuthSession = (token, user) => {
  if (
    typeof token !== "string" ||
    !token.trim() ||
    !user ||
    typeof user !== "object" ||
    Array.isArray(user) ||
    !user.id ||
    !user.role ||
    user.is_active !== true
  ) {
    throw new Error("Invalid authentication session.");
  }

  try {
    sessionStorage.setItem(TOKEN_KEY, token);

    sessionStorage.setItem(
      USER_KEY,
      JSON.stringify(user)
    );
  } catch (error) {
    clearAuthSession();
    throw error;
  }
};

export const clearAuthSession = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
};

export const updateStoredUser = (updates) => {
  const currentUser = getStoredUser();

  if (!currentUser) {
    return null;
  }

  const updatedUser = {
    ...currentUser,
    ...updates,
  };

  sessionStorage.setItem(
    USER_KEY,
    JSON.stringify(updatedUser)
  );

  return updatedUser;
};

// ==========================================
// AUTHENTICATION EVENTS
// ==========================================

export const endAuthSession = (
  message = "Please log in again.",
  code = "SESSION_ENDED"
) => {
  clearAuthSession();

  window.dispatchEvent(
    new CustomEvent(AUTH_EVENTS.SESSION_ENDED, {
      detail: {
        message,
        code,
      },
    })
  );
};

const requirePasswordChange = () => {
  updateStoredUser({
    must_change_password: true,
  });

  window.dispatchEvent(
    new CustomEvent(
      AUTH_EVENTS.PASSWORD_CHANGE_REQUIRED,
      {
        detail: {
          code: "PASSWORD_CHANGE_REQUIRED",
          message:
            "You must change your password before continuing.",
        }
      }
    )
  );
};

// ==========================================
// AXIOS INSTANCE
// ==========================================

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

// ==========================================
// REQUEST INTERCEPTOR
// ==========================================

apiClient.interceptors.request.use(
  (config) => {
    // Prevent accidental requests to external URLs.
    const requestUrl = String(config.url || "");

    if (
      /^[a-z][a-z\d+.-]*:/i.test(requestUrl) ||
      requestUrl.startsWith("//") ||
      requestUrl.includes("\\")
    ) {
      throw new Error(
        "API requests must use relative endpoint paths."
      );
    }

    // Keep requests on the configured backend.
    config.baseURL = API_BASE_URL;

    config.headers = config.headers || {};

    // Public endpoints do not require a JWT.
    if (config.skipAuth === true) {
      delete config.headers.Authorization;
      delete config.headers.authorization;

      config._domeabraToken = null;

      return config;
    }

    const token = getAuthToken();

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else {
      delete config.headers.Authorization;
      delete config.headers.authorization;
    }

    // Track the token used for this particular request.
    config._domeabraToken = token;

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// ==========================================
// RESPONSE INTERCEPTOR
// ==========================================

apiClient.interceptors.response.use(
  (response) => {
    return response;
  },

  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;
    const code = data?.code;
    const config = error.config || {};

    // Public authentication errors should be
    // handled by the Login component.
    if (config.skipAuth === true) {
      return Promise.reject(error);
    }

    const currentToken = getAuthToken();
    const requestToken = config._domeabraToken;

    // Ignore authentication errors from an older
    // session or a request sent without a token.
    if (
      !currentToken ||
      !requestToken ||
      currentToken !== requestToken
    ) {
      return Promise.reject(error);
    }

    // ======================================
    // INVALID OR EXPIRED SESSION
    // ======================================

    if (status === 401) {
      endAuthSession(
        data?.message ||
          "Your session has expired. Please log in again.",
        code || "SESSION_INVALID"
      );

      return Promise.reject(error);
    }

    // ======================================
    // DEACTIVATED ACCOUNT
    // ======================================

    if (
      status === 403 &&
      code === "ACCOUNT_DEACTIVATED"
    ) {
      endAuthSession(
        data?.message ||
          "Your account has been deactivated.",
        code
      );

      return Promise.reject(error);
    }

    // ======================================
    // MANDATORY PASSWORD CHANGE
    // ======================================

    if (
      status === 403 &&
      code === "PASSWORD_CHANGE_REQUIRED"
    ) {
      requirePasswordChange();

      return Promise.reject(error);
    }

    // Ordinary permission errors, validation
    // errors and server errors do not end sessions.
    return Promise.reject(error);
  }
);

// ==========================================
// AUTHENTICATION API FUNCTIONS
// ==========================================

export const loginRequest = async (email, password) => {
  const response = await apiClient.post(
    "/auth/login",
    {
      email: email.trim(),
      password,
    },
    {
      skipAuth: true,
    }
  );

  return response.data;
};

export const verifySession = async () => {
  const response = await apiClient.get("/profile");

  return response.data;
};

export const changePasswordRequest = async ({
  current_password,
  new_password,
  confirm_password,
}) => {
  const response = await apiClient.patch(
    "/auth/change-password",
    {
      current_password,
      new_password,
      confirm_password,
    }
  );

  return response.data;
};

// ==========================================
// ERROR MESSAGE UTILITY
// ==========================================

export const getApiErrorMessage = (
  error,
  fallback = "Something went wrong. Please try again."
) => {
  if (error.code === "ECONNABORTED") {
    return "The request timed out. Please try again.";
  }

  if (error.code === "ERR_NETWORK") {
    return (
      "Unable to connect to the server. " +
      "Please check your connection and try again."
    );
  }

  return (
    error.response?.data?.message ||
    error.message ||
    fallback
  );
};

export default apiClient;
