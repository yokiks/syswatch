// Talking to the SysWatch API.

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api";

// FastAPI returns `detail` as a sentence for our own errors but as a list of
// field problems when request validation fails; show something readable for both.
export function apiErrorMessage(body: unknown, fallback: string) {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: unknown } | undefined;
    if (typeof first?.msg === "string") return first.msg;
  }
  return fallback;
}

export function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  return fetch(input, { ...init, credentials: "include" });
}
