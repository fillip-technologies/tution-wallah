import axios, { AxiosError } from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { store } from "@/store/index";
import { clearAuth } from "@/store/authSlice";

// ─── Environment URL Toggle (true = test locally, false = live server) ────────
const USE_LOCAL_BACKEND = false;
const LOCAL_IP = "192.168.0.113";

// Live server URL:
export const BASE_URL = USE_LOCAL_BACKEND
  ? `http://${LOCAL_IP}:8001/api`
  : "https://tutionwalah.com/api";

console.log(`[API Config] Active BASE_URL: ${BASE_URL}`);

// ─── Single authenticated axios instance ──────────────────────────────────────
const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
  validateStatus: (status) => status >= 200 && status < 400,
});

// Attaches Bearer token to every request (GET and POST)
apiClient.interceptors.request.use(async (config) => {
  try {
    // 1. Ensure Accept header is always present
    if (config.headers) {
      if (typeof (config.headers as any).set === "function") {
        (config.headers as any).set("Accept", "application/json");
      } else {
        config.headers["Accept"] = "application/json";
      }
    }

    // 2. Skip token lookup for public endpoints (login / register) to send immediately (0ms delay)
    const isPublicAuthRoute =
      config.url?.includes("/log") ||
      config.url?.includes("/reg") ||
      config.url?.includes("/login") ||
      config.url?.includes("/register");

    if (isPublicAuthRoute) {
      return config;
    }

    // 3. Check in-memory Redux first (instant 0ms, no disk wait)
    const state = store.getState();
    let token: string | null =
      state?.auth?.studentToken || state?.auth?.instituteToken || null;

    // 4. Only read flash storage if memory store doesn't have it yet
    if (!token) {
      const stored = await AsyncStorage.getItem("auth");
      if (stored) {
        const parsed = JSON.parse(stored);
        token = parsed?.token || null;
      }
    }

    if (token && config.headers) {
      if (typeof (config.headers as any).set === "function") {
        (config.headers as any).set("Authorization", `Bearer ${token}`);
      } else {
        config.headers["Authorization"] = `Bearer ${token}`;
      }
    }
  } catch (error) {
    console.warn("Failed to retrieve auth token for request:", error);
  }
  return config;
});

// Intercepts 401 Unauthorized responses to clean up expired credentials
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      try {
        await AsyncStorage.removeItem("auth");
        store.dispatch(clearAuth());
      } catch (storageError) {
        console.warn("Error clearing auth storage on 401:", storageError);
      }
    }
    return Promise.reject(error);
  }
);

// ─── POST ─────────────────────────────────────────────────────────────────────
export const postData = async <T, D = unknown>(
  endpoint: string,
  data: D,
  config?: Record<string, any>
): Promise<T> => {
  const fullUrl = `${BASE_URL.replace(/\/+$/, "")}/${endpoint.replace(/^\/+/, "")}`;
  try {
    console.log(`[API POST Request] ${fullUrl}`, data);
    const response = await apiClient.post<T>(endpoint, data, config);
    return response.data;
  } catch (error) {
    const axiosError = error as AxiosError;
    const status = axiosError.response?.status;
    const message =
      (axiosError.response?.data as any)?.message ||
      (axiosError.response?.data as any)?.error ||
      axiosError.message;
    console.warn(`[API POST ${endpoint}] ${status ? `(${status}) ` : ""}${message} (URL: ${fullUrl})`);
    throw axiosError;
  }
};

// ─── GET ──────────────────────────────────────────────────────────────────────
export const fetchData = async <T>(endpoint: string): Promise<T> => {
  const fullUrl = `${BASE_URL.replace(/\/+$/, "")}/${endpoint.replace(/^\/+/, "")}`;
  try {
    console.log(`[API GET Request] ${fullUrl}`);
    const response = await apiClient.get<T>(endpoint);
    return response.data;
  } catch (error) {
    const axiosError = error as AxiosError;
    const status = axiosError.response?.status;
    const message =
      (axiosError.response?.data as any)?.message ||
      (axiosError.response?.data as any)?.error ||
      axiosError.message;
    console.warn(`[API GET ${endpoint}] ${status ? `(${status}) ` : ""}${message} (URL: ${fullUrl})`);
    throw axiosError;
  }
};

