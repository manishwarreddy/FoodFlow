import type {
  AnalyticsData,
  DeliveryAddress,
  MenuItem,
  Order,
  OrderContact,
  OrderStatus,
  Pagination,
  Promotion,
  Restaurant,
  Role,
  User,
} from "../types";

function normalizeApiBaseUrl(raw?: string) {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed || trimmed === "/api") {
    return "/api";
  }
  // Remove any duplicate trailing /api segments, then append exactly one /api.
  const withoutTrailingApi = trimmed.replace(/(?:\/api)+$/i, "");
  return withoutTrailingApi ? `${withoutTrailingApi}/api` : "/api";
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

const parseJsonResponse = async <T>(response: Response): Promise<T> => {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(text);
  if (looksLikeHtml || (contentType && !contentType.includes("json"))) {
    throw new ApiError(
      "The API returned an unexpected non-JSON response. Verify VITE_API_BASE_URL points to your Render backend URL ending with /api (not the Vercel frontend domain).",
      response.status,
    );
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(
      "The API returned an invalid JSON response. Please try again shortly.",
      response.status,
    );
  }
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const readToken = () => {
  try {
    return sessionStorage.getItem("foodflow.token");
  } catch {
    return null;
  }
};

const readErrorMessage = async (response: Response) => {
  try {
    const body: unknown = await response.json();
    if (
      body &&
      typeof body === "object" &&
      "message" in body &&
      typeof body.message === "string"
    ) {
      return body.message;
    }
  } catch {
    // The API may return an empty or non-JSON error body.
  }
  return `Request failed (${response.status}).`;
};

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = readToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body = options.body;
  if (body instanceof FormData) {
    // The browser must supply the multipart boundary itself.
  } else if (typeof body === "string") {
    headers.set("Content-Type", "application/json");
  } else if (body) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      body,
    });
  } catch {
    throw new ApiError(
      "FoodFlow could not reach the API. Check that the backend is running.",
      0,
    );
  }

  if (response.status === 401) {
    try {
      sessionStorage.removeItem("foodflow.token");
      sessionStorage.removeItem("foodflow.user");
    } catch {
      // The request still reports the authorization failure if storage is unavailable.
    }
    window.dispatchEvent(new Event("foodflow:unauthorized"));
  }

  if (!response.ok) {
    throw new ApiError(await readErrorMessage(response), response.status);
  }

  if (response.status === 204) return undefined as T;
  return parseJsonResponse<T>(response);
}

export async function apiBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  const token = readToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers });
  } catch {
    throw new ApiError(
      "FoodFlow could not reach the API. Check that the backend is running.",
      0,
    );
  }

  if (response.status === 401) {
    try {
      sessionStorage.removeItem("foodflow.token");
      sessionStorage.removeItem("foodflow.user");
    } catch {
      // Preserve the API error response.
    }
    window.dispatchEvent(new Event("foodflow:unauthorized"));
  }
  if (!response.ok) {
    throw new ApiError(await readErrorMessage(response), response.status);
  }
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("text/html")) {
    throw new ApiError(
      "Expected a file download but received HTML. Verify VITE_API_BASE_URL points to your Render backend URL ending with /api.",
      response.status,
    );
  }
  return response.blob();
}

export function imageUrl(image?: string) {
  if (!image) return "";
  if (/^https?:\/\//i.test(image)) return image;
  const apiOrigin = /^https?:\/\//i.test(API_BASE_URL)
    ? new URL(API_BASE_URL).origin
    : window.location.origin;
  return new URL(image, apiOrigin).toString();
}

export function uploadImageWithProgress<T>(
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);

    const token = readToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status === 401) {
        try {
          sessionStorage.removeItem("foodflow.token");
          sessionStorage.removeItem("foodflow.user");
        } catch {
          // Still surface the 401 error.
        }
        window.dispatchEvent(new Event("foodflow:unauthorized"));
      }

      const contentType = (xhr.getResponseHeader("content-type") || "").toLowerCase();
      const rawText = xhr.responseText || "";
      const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(rawText);

      let body: unknown = null;
      if (!looksLikeHtml && rawText) {
        try {
          body = JSON.parse(rawText);
        } catch {
          // Non-JSON response body handled below.
        }
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (looksLikeHtml || (contentType && !contentType.includes("json"))) {
          reject(
            new ApiError(
              "The API returned HTML instead of JSON. Verify VITE_API_BASE_URL points to your Render backend URL ending with /api.",
              xhr.status,
            ),
          );
          return;
        }
        resolve(body as T);
        return;
      }

      const message =
        body &&
        typeof body === "object" &&
        "message" in body &&
        typeof body.message === "string"
          ? body.message
          : `Request failed (${xhr.status}).`;
      reject(new ApiError(message, xhr.status));
    });

    xhr.addEventListener("error", () => {
      reject(
        new ApiError(
          "FoodFlow could not reach the API. Check that the backend is running.",
          0,
        ),
      );
    });

    const formData = new FormData();
    formData.append("image", file);
    xhr.send(formData);
  });
}

export async function fetchAllRestaurants(options?: {
  includeInactive?: boolean;
  mine?: boolean;
}) {
  const params = new URLSearchParams({ page: "1", limit: "100" });
  if (options?.includeInactive) params.set("includeInactive", "true");
  if (options?.mine) params.set("mine", "true");
  const first = await apiRequest<{
    restaurants: Restaurant[];
    pagination: Pagination;
  }>(`/restaurants?${params.toString()}`);
  const pages = await Promise.all(
    Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, i) => {
      const nextParams = new URLSearchParams(params);
      nextParams.set("page", String(i + 2));
      return apiRequest<{ restaurants: Restaurant[] }>(
        `/restaurants?${nextParams.toString()}`,
      );
    }),
  );
  return [first.restaurants, ...pages.map((page) => page.restaurants)].flat();
}

export async function fetchMenuItems(
  restaurantId: string,
  options?: { includeUnavailable?: boolean },
) {
  const unavailableQuery = options?.includeUnavailable
    ? "&includeUnavailable=true"
    : "";
  const first = await apiRequest<{
    menuItems: MenuItem[];
    pagination: Pagination;
  }>(
    `/menu?restaurantId=${encodeURIComponent(restaurantId)}&page=1&limit=100${unavailableQuery}`,
  );
  const pages = await Promise.all(
    Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, i) =>
      apiRequest<{ menuItems: MenuItem[] }>(
        `/menu?restaurantId=${encodeURIComponent(restaurantId)}&page=${i + 2}&limit=100${unavailableQuery}`,
      ),
    ),
  );
  return [first.menuItems, ...pages.map((page) => page.menuItems)].flat();
}

export async function fetchCustomers(page = 1, limit = 20, role: Role | "all" = "customer") {
  return apiRequest<{ users: User[]; pagination: Pagination }>(
    `/users?page=${page}&limit=${limit}&role=${encodeURIComponent(role)}`,
  );
}

export async function updateUserRole(userId: string, role: "customer" | "restaurant_owner") {
  return apiRequest<{ message: string; user: User }>(`/users/${encodeURIComponent(userId)}/role`, {
    method: "PUT",
    body: JSON.stringify({ role }),
  });
}

export async function fetchPromotions(options?: { includeAll?: boolean; restaurantId?: string }) {
  const params = new URLSearchParams();
  if (options?.includeAll) params.set("includeAll", "true");
  if (options?.restaurantId) params.set("restaurantId", options.restaurantId);
  const query = params.toString();
  const result = await apiRequest<{ promotions: Promotion[] }>(
    `/promotions${query ? `?${query}` : ""}`,
  );
  return result.promotions;
}

export async function validatePromoCode(payload: {
  code: string;
  restaurantId: string;
  subtotalAmount: number;
}) {
  return apiRequest<{
    promotion: Promotion;
    discountAmount: number;
    totalAmount: number;
    note: string;
  }>("/promotions/validate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createOrder(payload: {
  restaurantId: string;
  items: { menuItemId: string; quantity: number }[];
  deliveryAddress: DeliveryAddress;
  contact: OrderContact;
  paymentMethod: "Cash on Delivery";
  promoCode?: string;
}) {
  return apiRequest<{ message: string; order: Order }>("/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchMyOrders(page = 1, limit = 15) {
  return apiRequest<{ orders: Order[]; pagination: Pagination }>(
    `/orders/my-orders?page=${page}&limit=${limit}`,
  );
}

export async function fetchOrders(options?: {
  page?: number;
  limit?: number;
  status?: OrderStatus | "";
  restaurantId?: string;
}) {
  const params = new URLSearchParams({
    page: String(options?.page || 1),
    limit: String(options?.limit || 15),
  });
  if (options?.status) params.set("status", options.status);
  if (options?.restaurantId) params.set("restaurantId", options.restaurantId);
  return apiRequest<{ orders: Order[]; pagination: Pagination }>(
    `/orders?${params.toString()}`,
  );
}

export async function fetchOrderById(id: string) {
  const result = await apiRequest<{ order: Order }>(`/orders/${encodeURIComponent(id)}`);
  return result.order;
}

export async function updateOrderStatus(id: string, status: OrderStatus, reason?: string) {
  return apiRequest<{ message: string; order: Order }>(
    `/orders/${encodeURIComponent(id)}/status`,
    {
      method: "PUT",
      body: JSON.stringify({ status, reason }),
    },
  );
}

export async function cancelOrder(id: string, reason?: string) {
  return apiRequest<{ message: string; order: Order }>(
    `/orders/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export async function fetchAdminAnalytics() {
  return apiRequest<AnalyticsData>("/analytics/admin");
}

export async function fetchOwnerAnalytics(restaurantId?: string) {
  const query = restaurantId ? `?restaurantId=${encodeURIComponent(restaurantId)}` : "";
  return apiRequest<AnalyticsData>(`/analytics/owner${query}`);
}
