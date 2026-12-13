// Single source for the backend origin.
// Local default matches the FastAPI dev server; set VITE_API_BASE_URL for a
// deployment (frontend build) or when the API lives on another host.
const configured = typeof import.meta !== "undefined" ? import.meta.env?.VITE_API_BASE_URL : "";
export const API_BASE = String(configured || "http://localhost:8000").replace(/\/+$/, "");
