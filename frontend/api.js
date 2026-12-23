/* api.js — transport layer for the Mentalyst FastAPI backend */

const DEFAULT_API_BASE = "http://127.0.0.1:8000";
const HEALTH_TIMEOUT_MS = 20000;
const TIMEOUT_MS = 60000;

export class ApiError extends Error {
  constructor(message, status = 0, fieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  static fromResponse(response, data) {
    const detail = data?.detail;
    const fieldErrors = {};
    let message = `The API returned status ${response.status}.`;

    if (Array.isArray(detail)) {
      for (const issue of detail) {
        const field = issue?.loc?.find((part) => typeof part === "string" && part !== "body");
        if (field && issue?.msg) {
          fieldErrors[field] = cleanMessage(issue.msg);
        }
      }

      message = Object.keys(fieldErrors).length
        ? "The API rejected one or more inputs."
        : "The API rejected the request.";
    } else if (typeof detail === "string" && detail.trim()) {
      message = detail;
    } else if (detail?.message) {
      message = detail.message;
    }

    return new ApiError(message, response.status, fieldErrors);
  }
}

function cleanMessage(message) {
  return String(message).replace(/^Value error,\s*/i, "").replace(/\s+/g, " ").trim();
}

function readText(formData, key) {
  return String(formData.get(key) ?? "").trim();
}

function readNumber(formData, key, { integer = false } = {}) {
  const raw = readText(formData, key);
  const value = Number(raw);

  if (raw === "" || !Number.isFinite(value)) {
    throw new ApiError(`"${key}" must be a number.`);
  }

  return integer ? Math.trunc(value) : value;
}

/**
 * Build the exact JSON body expected by main.py.
 * Country is included because the Pydantic model requires it,
 * even though the training pipeline drops it.
 */
export function buildPayload(form) {
  const data = new FormData(form);

  return {
    Age: readNumber(data, "Age", { integer: true }),
    Gender: readText(data, "Gender"),
    Country: readText(data, "Country") || "Other",
    Academic_Level: readText(data, "Academic_Level"),
    Most_Used_Platform: readText(data, "Most_Used_Platform"),
    Purpose_Of_Use: readText(data, "Purpose_Of_Use"),
    Avg_Daily_Usage_Hours: readNumber(data, "Avg_Daily_Usage_Hours"),
    Daily_Unlocks: readNumber(data, "Daily_Unlocks", { integer: true }),
    Study_Hours: readNumber(data, "Study_Hours"),
    Physical_Activity_Hours: readNumber(data, "Physical_Activity_Hours"),
    Sleep_Hours_Per_Night: readNumber(data, "Sleep_Hours_Per_Night"),
    Stress_Level: readText(data, "Stress_Level"),
  };
}

export function getApiBase() {
  const configured = window.MENTALYST_API_BASE;
  if (configured) return String(configured).replace(/\/+$/, "");

  const { hostname, origin, protocol } = window.location;
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return DEFAULT_API_BASE;
  }

  // When deployed as one app, frontend and API share the same origin.
  if (protocol === "http:" || protocol === "https:") {
    return origin.replace(/\/+$/, "");
  }

  return DEFAULT_API_BASE;
}

/**
 * Status check used by the header pill.
 * Returns "online", "offline", or "waking" — a slow/timed-out response on
 * Render free-tier services is a cold start, not proof the API is offline.
 */
export async function checkApiHealth() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const response = await fetch(`${getApiBase()}/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    return response.ok ? "online" : "offline";
  } catch {
    return "waking";
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * POST to /predict and return the numeric score.
 */
export async function requestPrediction(payload, { signal } = {}) {
  if (signal?.aborted) {
    throw new ApiError("Request cancelled.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, TIMEOUT_MS);

  const forwardAbort = () => controller.abort(signal?.reason);
  if (signal) {
    signal.addEventListener("abort", forwardAbort, { once: true });
  }

  try {
    const response = await fetch(`${getApiBase()}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      // Non-JSON response: handled below via status code.
    }

    if (!response.ok) {
      throw ApiError.fromResponse(response, data);
    }

    const score = Number(data?.predicted_Mental_Health_Score);
    if (!Number.isFinite(score)) {
      throw new ApiError("The API returned an invalid score.", 502);
    }

    return score;
  } catch (error) {
    const reason = controller.signal.reason;

    if (error instanceof ApiError) {
      throw error;
    }

    if (error?.name === "AbortError" && reason?.name === "TimeoutError") {
      throw new ApiError("The request timed out. Check that the backend is running and try again.", 504);
    }

    if (error?.name === "AbortError" && signal?.aborted) {
      throw new ApiError("Request cancelled.", 0);
    }

    throw new ApiError(
      "Could not reach the prediction API. If the backend is waking up after an idle period, wait a moment and try again.",
      0,
    );
  } finally {
    clearTimeout(timeout);
    if (signal) {
      signal.removeEventListener("abort", forwardAbort);
    }
  }
}
