// Single source for the backend origin.
// Local default matches the FastAPI dev server. For a deployment set
// VITE_API_BASE_URL to the backend origin, or to "/" / "" when the backend
// serves this build itself (single-container deploy: same-origin calls).
const configured = typeof import.meta !== "undefined" ? import.meta.env?.VITE_API_BASE_URL : undefined;
export const API_BASE =
  configured === ""
    ? ""
    : String(configured || "http://localhost:8000").replace(/\/+$/, "");
