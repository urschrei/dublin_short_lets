// Theme state and the colours map code needs. Colours are defined once, as
// custom properties in css/style.css, and read here when the map is styled.

export const OUTCOMES = [
  { id: "pending", label: "Pending" },
  { id: "granted", label: "Granted" },
  { id: "refused", label: "Refused" },
  { id: "split", label: "Split decision" },
  { id: "invalid", label: "Invalid" },
  { id: "withdrawn", label: "Withdrawn" },
  { id: "other", label: "Other" },
];

export const OUTCOME_LABEL = Object.fromEntries(OUTCOMES.map((o) => [o.id, o.label]));

// OpenFreeMap serves Positron and Dark Matter as keyless vector styles.
const BASEMAPS = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

export function isDark() {
  return document.documentElement.dataset.theme === "dark";
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function palette() {
  return {
    outcome: Object.fromEntries(OUTCOMES.map((o) => [o.id, cssVar(`--o-${o.id}`)])),
    restricted: cssVar("--restricted"),
    page: cssVar("--page"),
    surface: cssVar("--surface-1"),
    text: cssVar("--text-primary"),
    secondary: cssVar("--text-secondary"),
    muted: cssVar("--text-muted"),
    gridline: cssVar("--gridline"),
    surface2: cssVar("--surface-2"),
    basemap: isDark() ? BASEMAPS.dark : BASEMAPS.light,
  };
}

// The inline head script has already stamped data-theme; the toggle flips
// it, remembers the choice, and tells the map to restyle.
export function initThemeToggle(onChange) {
  const button = document.getElementById("theme-toggle");
  button.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    onChange();
  });
  // Follow the operating system only when the user has not chosen.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (localStorage.getItem("theme")) return;
    document.documentElement.dataset.theme = e.matches ? "dark" : "light";
    onChange();
  });
}
