/* app.js — UI state, validation feedback, payload preview, and result rendering */

import { ApiError, buildPayload, checkApiHealth, requestPrediction } from "./api.js";

const $ = (selector) => document.querySelector(selector);

const form = $("#prediction-form");
const submitBtn = $("#predict-btn");
const submitLabel = submitBtn.querySelector(".btn-label");
const resultCard = $("#result-card");
const statusChip = $("#status-chip");
const statusRegion = $("#status");
const errorSummary = $("#error-summary");
const errorSummaryList = $("#error-summary-list");
const errorMessage = $("#error-message");
const payloadPreview = $("#payload-preview");
const signalChips = $("#signal-chips");
const apiHealth = $("#api-health");
const apiHealthText = $("#api-health-text");
const themeToggle = $("#theme-toggle");
const themeToggleLabel = $("#theme-toggle-label");
const themeMeta = $('meta[name="theme-color"]');
const dialProgress = $("#dial-progress");
const lastRun = $("#last-run");

const states = {
  empty: $("#state-empty"),
  loading: $("#state-loading"),
  error: $("#state-error"),
  score: $("#state-score"),
};

const scoreNumber = $("#score-number");
const scoreMeter = $("#score-meter");
const scoreFill = $("#score-fill");
const scoreBand = $("#score-band");
const scoreNote = $("#score-note");

const defaults = {
  Age: 21,
  Gender: "Male",
  Country: "Other",
  Academic_Level: "Undergraduate",
  Most_Used_Platform: "Facebook",
  Purpose_Of_Use: "Networking",
  Avg_Daily_Usage_Hours: 4,
  Daily_Unlocks: 134,
  Study_Hours: 4.5,
  Physical_Activity_Hours: 2.2,
  Sleep_Hours_Per_Night: 6.7,
  Stress_Level: "Medium",
};

const presets = {
  default: defaults,
  balanced: {
    ...defaults,
    Age: 20,
    Gender: "Female",
    Most_Used_Platform: "YouTube",
    Purpose_Of_Use: "Education",
    Avg_Daily_Usage_Hours: 3.2,
    Daily_Unlocks: 88,
    Study_Hours: 5.4,
    Physical_Activity_Hours: 3.1,
    Sleep_Hours_Per_Night: 7.8,
    Stress_Level: "Low",
  },
  strained: {
    ...defaults,
    Age: 23,
    Gender: "Female",
    Most_Used_Platform: "Instagram",
    Purpose_Of_Use: "Entertainment",
    Avg_Daily_Usage_Hours: 8.1,
    Daily_Unlocks: 264,
    Study_Hours: 6.2,
    Physical_Activity_Hours: 0.6,
    Sleep_Hours_Per_Night: 5.1,
    Stress_Level: "Very High",
  },
};

function setView(name) {
  Object.entries(states).forEach(([key, element]) => {
    element.hidden = key !== name;
  });
}

function setStatus(message, tone = "") {
  statusRegion.textContent = message;
  if (tone) {
    statusRegion.dataset.tone = tone;
  } else {
    delete statusRegion.dataset.tone;
  }
}

function setChip(text, state = "") {
  statusChip.textContent = text;
  if (state) {
    statusChip.dataset.state = state;
  } else {
    delete statusChip.dataset.state;
  }
}

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.classList.toggle("is-loading", isLoading);
  submitBtn.setAttribute("aria-busy", String(isLoading));
  submitLabel.textContent = isLoading ? "Predicting…" : "Predict score";
  resultCard.setAttribute("aria-busy", String(isLoading));
}

const THEME_KEY = "mentalyst-theme";

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme, { persist = true } = {}) {
  const isDark = theme === "dark";
  const label = isDark ? "Night" : "Day";

  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute("aria-pressed", String(isDark));
  themeToggle.setAttribute("aria-label", label);
  themeToggleLabel.textContent = label;
  themeMeta.setAttribute("content", isDark ? "#0c100d" : "#f2f1eb");

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage may be unavailable in private browsing; theme still applies for this session.
    }
  }
}

function prettyFieldName(field) {
  return field
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (char) => char.toUpperCase());
}

function clearFieldError(field) {
  const wrapper = document.querySelector(`[data-field="${field}"]`);
  const input = form.elements[field];

  if (input) {
    input.removeAttribute("aria-invalid");
  }

  if (wrapper) {
    const errorNode = wrapper.querySelector(".field__error");
    if (errorNode) errorNode.textContent = "";
  }

  errorSummaryList.querySelectorAll(`[data-field="${field}"]`).forEach((item) => item.remove());
  errorSummary.hidden = errorSummaryList.children.length === 0;
}

function clearAllErrors() {
  form.querySelectorAll("[aria-invalid]").forEach((input) => input.removeAttribute("aria-invalid"));
  document.querySelectorAll(".field__error").forEach((node) => {
    node.textContent = "";
  });
  errorSummaryList.replaceChildren();
  errorSummary.hidden = true;
}

function showFieldErrors(fieldErrors = {}) {
  const entries = Object.entries(fieldErrors);
  if (!entries.length) return;

  errorSummaryList.replaceChildren();

  for (const [field, message] of entries) {
    const wrapper = document.querySelector(`[data-field="${field}"]`);
    const input = form.elements[field];

    if (input) {
      input.setAttribute("aria-invalid", "true");
    }

    if (wrapper) {
      const errorNode = wrapper.querySelector(".field__error");
      if (errorNode) errorNode.textContent = message;
    }

    const item = document.createElement("li");
    item.dataset.field = field;
    item.textContent = `${prettyFieldName(field)}: ${message}`;
    errorSummaryList.append(item);
  }

  errorSummary.hidden = false;
  form.querySelector('[aria-invalid="true"]')?.focus();
}

function updatePayloadPreview() {
  try {
    payloadPreview.textContent = JSON.stringify(buildPayload(form), null, 2);
  } catch {
    payloadPreview.textContent = "// Complete valid values to preview the request body.";
  }
}

function applyValues(values) {
  Object.entries(values).forEach(([name, value]) => {
    const input = form.elements[name];
    if (input) input.value = String(value);
  });
  updatePayloadPreview();
}

let healthRetryTimer = null;
let healthAttempt = 0;
const MAX_HEALTH_RETRIES = 4;

function setHealth(state, text) {
  apiHealth.dataset.state = state;
  apiHealthText.textContent = text;
}

async function refreshApiHealth({ retry = false } = {}) {
  clearTimeout(healthRetryTimer);

  if (!retry) {
    healthAttempt = 0;
    setHealth("checking", "Checking API");
  }

  const result = await checkApiHealth();

  if (result === "online") {
    healthAttempt = 0;
    setHealth("online", "API online");
    return;
  }

  if (result === "offline") {
    healthAttempt = 0;
    setHealth("offline", "API offline");
    return;
  }

  if (healthAttempt < MAX_HEALTH_RETRIES) {
    healthAttempt += 1;
    setHealth("waking", "Waking API…");
    healthRetryTimer = setTimeout(() => refreshApiHealth({ retry: true }), 5000);
  } else {
    healthAttempt = 0;
    setHealth("offline", "API offline");
  }
}

apiHealth.addEventListener("click", () => refreshApiHealth());

function populateSignalChips(payload) {
  const chips = [
    ["Sleep", `${Number(payload.Sleep_Hours_Per_Night).toFixed(1)}h`],
    ["Stress", payload.Stress_Level],
    ["Usage", `${Number(payload.Avg_Daily_Usage_Hours).toFixed(1)}h`],
    ["Focus", `${Number(payload.Study_Hours).toFixed(1)}h`],
  ];

  signalChips.replaceChildren();

  for (const [label, value] of chips) {
    const chip = document.createElement("span");
    const strong = document.createElement("b");
    chip.append(document.createTextNode(`${label} `), strong);
    strong.textContent = value;
    signalChips.append(chip);
  }
}

function getBand(score) {
  if (score < 5) {
    return {
      label: "Needs attention",
      tone: "attention",
      note: "This pattern suggests the current routine may need support. Consider talking with someone you trust.",
    };
  }

  if (score < 7) {
    return {
      label: "Mixed signals",
      tone: "watch",
      note: "Some habits look steady while others may be adding strain. Small changes can be worth testing.",
    };
  }

  if (score < 8.5) {
    return {
      label: "Steady",
      tone: "good",
      note: "This pattern looks balanced across the inputs you provided. Keep an eye on changes over time.",
    };
  }

  return {
    label: "Strong",
    tone: "good",
    note: "This pattern is on the stronger end of the scale. It is still a signal, not a full picture.",
  };
}

function renderScore(score, payload) {
  const clamped = Math.min(10, Math.max(0, score));
  const band = getBand(score);

  scoreNumber.textContent = score.toFixed(1);
  scoreMeter.setAttribute("aria-valuenow", clamped.toFixed(1));
  scoreMeter.setAttribute("aria-valuetext", `${score.toFixed(1)} out of 10`);
  dialProgress.style.strokeDashoffset = String(100 - clamped * 10);
  lastRun.textContent = `Last run ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;

  scoreBand.textContent = band.label;
  scoreBand.dataset.tone = band.tone;
  scoreNote.textContent = band.note;

  if (payload) populateSignalChips(payload);

  scoreFill.style.width = `${clamped * 10}%`;
  setView("score");

  clearTimeout(healthRetryTimer);
  healthAttempt = 0;
  setHealth("online", "API online");

  setChip("Ready", "success");
  setStatus("Prediction ready.", "success");
}

function showError(error) {
  const message =
    error instanceof ApiError
      ? error.message
      : "Something went wrong while generating the prediction.";

  errorMessage.textContent = message;
  setView("error");
  setChip("Error", "error");
  setStatus("Prediction failed.", "error");

  if (error instanceof ApiError && error.fieldErrors) {
    showFieldErrors(error.fieldErrors);
  }

  refreshApiHealth();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearAllErrors();
  updatePayloadPreview();

  if (!form.reportValidity()) {
    setStatus("Fix the highlighted fields and try again.", "error");
    return;
  }

  let payload;
  try {
    payload = buildPayload(form);
  } catch (error) {
    showError(error);
    return;
  }

  setLoading(true);
  setView("loading");
  setChip("Running", "loading");
  setStatus("Sending inputs to the prediction API…");

  try {
    const score = await requestPrediction(payload);
    renderScore(score, payload);
  } catch (error) {
    showError(error);
  } finally {
    setLoading(false);
  }
});

form.addEventListener("input", (event) => {
  if (event.target?.name) clearFieldError(event.target.name);
  updatePayloadPreview();
});

form.addEventListener("change", (event) => {
  if (event.target?.name) clearFieldError(event.target.name);
  updatePayloadPreview();
});

form.addEventListener("reset", () => {
  clearAllErrors();
  requestAnimationFrame(() => {
    applyValues(defaults);
    setView("empty");
    setChip("Idle");
    setStatus("Form reset.");
    lastRun.textContent = "Awaiting first run";
    dialProgress.style.strokeDashoffset = "100";
  });
});

document.querySelectorAll("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    const preset = presets[button.dataset.preset];
    if (!preset) return;

    clearAllErrors();
    applyValues(preset);
    setView("empty");
    setChip("Idle");
    setStatus(`${button.textContent.trim()} profile loaded.`);
    lastRun.textContent = "Awaiting first run";
    dialProgress.style.strokeDashoffset = "100";
    form.elements.Age.focus();
  });
});

themeToggle.addEventListener("click", () => {
  applyTheme(currentTheme() === "dark" ? "light" : "dark");
});

document.querySelectorAll(".mobile-nav nav a").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelector(".mobile-nav").open = false;
  });
});

applyTheme(currentTheme(), { persist: false });
updatePayloadPreview();
refreshApiHealth();
