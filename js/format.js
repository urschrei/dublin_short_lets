// Shared formatting. Every value from the data goes through escapeHtml
// before it reaches innerHTML: descriptions and addresses are free text.

export const AUTHORITY_LABEL = {
  DCC: "Dublin City",
  DLR: "Dún Laoghaire-Rathdown",
  Fingal: "Fingal",
  SDCC: "South Dublin",
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-IE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// ISO date (YYYY-MM-DD) or timestamp to "13 Dec 2026".
export function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(date.getTime()) ? iso : DATE_FORMAT.format(date);
}

export function areaLabel(props) {
  if (props.restricted) return `${props.urban_area} (restricted)`;
  return props.urban_area ? `${props.urban_area} (not restricted)` : "Outside urban areas";
}

export function percent(part, whole) {
  return whole ? `${Math.round((100 * part) / whole)}%` : "–";
}
