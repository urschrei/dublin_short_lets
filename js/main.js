// Bootstrapping: load the data, wire the filters, and render the key
// figures, map, chart, table, and recent changes.

import { initChart, refreshChart, setChartData } from "./chart.js";
import { initStats, refreshStats, setStatsData } from "./stats.js";
import { AUTHORITY_LABEL, escapeHtml, formatDate, percent } from "./format.js";
import { focusApplication, initMap, refreshMapStyle, setApplications, setAreas, setSites } from "./map.js";
import { initTable, refreshTable, setTableRows } from "./table.js";
import { OUTCOMES, OUTCOME_LABEL, initThemeToggle, palette } from "./theme.js";

// s.83A(7): the 24-month window for existing unauthorised short lets
// outside the restricted areas opened on 23 October 2026.
const RELEVANT_DATE = "2026-10-23";

const state = {
  area: "all",
  outcomes: new Set(OUTCOMES.map((o) => o.id)),
  retentionOnly: false,
  authority: "all",
  query: "",
};

let all = [];

async function loadJson(path, fallback) {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (fallback !== undefined) return fallback;
    throw error;
  }
}

function matches(props, { ignoreOutcome = false } = {}) {
  if (state.area === "inside" && !props.restricted) return false;
  if (state.area === "outside" && props.restricted) return false;
  if (!ignoreOutcome && !state.outcomes.has(props.outcome)) return false;
  if (state.retentionOnly && !props.retention) return false;
  if (state.authority !== "all" && props.authority !== state.authority) return false;
  if (state.query) {
    const haystack = `${props.application_number} ${props.address} ${props.description}`.toLowerCase();
    if (!haystack.includes(state.query)) return false;
  }
  return true;
}

function applyFilters() {
  const shown = all.filter((f) => matches(f.properties));
  setApplications({ type: "FeatureCollection", features: shown });
  setTableRows(shown);
  setChartData(shown);
  setStatsData(
    all.filter((f) => matches(f.properties, { ignoreOutcome: true })),
    shown,
  );
  document.getElementById("shown-count").textContent =
    `${shown.length} of ${all.length} applications shown`;
}

function kpi(label, value, sub) {
  return `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>`;
}

// Headline figures are for the whole dataset, not the current filter.
function renderKpis() {
  const props = all.map((f) => f.properties);
  const inside = props.filter((p) => p.restricted);
  const count = (list, outcome) => list.filter((p) => p.outcome === outcome).length;
  const decidedInside = ["granted", "refused", "split"].reduce((n, o) => n + count(inside, o), 0);
  const recent = props.filter((p) => (p.received_date ?? "") >= RELEVANT_DATE);
  const recentInside = recent.filter((p) => p.restricted).length;
  const retention = props.filter((p) => p.retention);
  const pending = count(props, "pending");
  document.getElementById("kpis").innerHTML = [
    kpi(
      "Short-let applications",
      props.length,
      `${props.filter((p) => p.stl_tier === "explicit").length} name short-term letting; the rest are possible`,
    ),
    kpi("Inside restricted areas", inside.length, `${percent(inside.length, props.length)} of all applications`),
    kpi(
      "Refused, inside restricted areas",
      percent(count(inside, "refused"), decidedInside),
      `of ${decidedInside} decided, counting appeals; ${count(inside, "granted")} granted, ${count(inside, "invalid")} more declared invalid`,
    ),
    kpi(
      "Retention applications",
      retention.length,
      `${retention.filter((p) => p.restricted).length} inside restricted areas`,
    ),
    kpi(
      "Awaiting decision",
      pending,
      `${count(inside, "pending")} inside restricted areas` +
        (props.some((p) => p.appeal_pending) ? `; ${props.filter((p) => p.appeal_pending).length} under appeal` : ""),
    ),
    kpi(
      "Since 23 Oct 2026",
      recent.length,
      `${recentInside} inside, ${recent.length - recentInside} outside; when the window to apply opened`,
    ),
  ].join("");
}

function renderOutcomeFilters() {
  const p = palette();
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o.id, 0]));
  for (const f of all) counts[f.properties.outcome] = (counts[f.properties.outcome] ?? 0) + 1;
  const list = document.getElementById("outcome-filters");
  list.innerHTML = OUTCOMES.filter((o) => counts[o.id])
    .map(
      (o) => `<label><input type="checkbox" value="${o.id}" ${state.outcomes.has(o.id) ? "checked" : ""}>
        <span class="swatch" style="background:${p.outcome[o.id]}"></span>${o.label}
        <span class="count">${counts[o.id]}</span></label>`,
    )
    .join("");
  list.querySelectorAll("input").forEach((input) =>
    input.addEventListener("change", () => {
      if (input.checked) state.outcomes.add(input.value);
      else state.outcomes.delete(input.value);
      applyFilters();
    }),
  );
}

function describeChange(entry) {
  const name = `${escapeHtml(entry.application_number)} (${escapeHtml(AUTHORITY_LABEL[entry.authority])})`;
  if (entry.changes) {
    const { outcome, appeal_outcome: appeal, appeal_pending: lodged } = entry.changes;
    const label = (v) => escapeHtml(OUTCOME_LABEL[v] ?? v ?? "none");
    const via = appeal && appeal[1] && appeal[1] !== "pending" ? " on appeal" : "";
    if (lodged?.[1]) return `${name}: appeal lodged`;
    if (!outcome && appeal?.[1] && appeal[1] !== "pending") return `${name}: appeal decided, ${label(appeal[1])}`;
    const [from, to] = outcome ?? appeal ?? entry.changes.appeal_status ?? Object.values(entry.changes)[0];
    return `${name}: ${label(from)} → ${label(to)}${via}`;
  }
  return name;
}

function renderChanges(changelog, history) {
  const list = document.getElementById("changes");
  const items = changelog.flatMap((entry) => [
    ...entry.changed.map((c) => ({ date: entry.date, text: describeChange(c) })),
    ...entry.added.map((a) => ({ date: entry.date, text: `New: ${describeChange(a)}` })),
    ...entry.removed.map((r) => ({
      date: entry.date,
      text: `Removed: ${describeChange(r)}${r.reason ? ` (${escapeHtml(r.reason)})` : ""}`,
    })),
  ]);
  const since = history[0]?.date;
  if (!items.length) {
    list.outerHTML = `<p class="empty-note">No changes recorded yet${since ? `; tracking began on ${formatDate(since)}` : ""}.</p>`;
    return;
  }
  list.innerHTML = items
    .slice(0, 40)
    .map((item) => `<li><time>${formatDate(item.date)}</time>${item.text}</li>`)
    .join("");
}

function wireFilters() {
  document.querySelectorAll('input[name="area"]').forEach((input) =>
    input.addEventListener("change", () => {
      state.area = input.value;
      applyFilters();
    }),
  );
  document.getElementById("retention-only").addEventListener("change", (e) => {
    state.retentionOnly = e.target.checked;
    applyFilters();
  });
  document.getElementById("authority").addEventListener("change", (e) => {
    state.authority = e.target.value;
    applyFilters();
  });
  document.getElementById("search").addEventListener("input", (e) => {
    state.query = e.target.value.trim().toLowerCase();
    applyFilters();
  });
}

async function init() {
  if (new URLSearchParams(location.search).has("embed")) document.body.classList.add("embed");
  initMap();
  initTable(focusApplication);
  initChart(document.getElementById("chart"));
  initStats(document.getElementById("refusals"), document.getElementById("times"));
  initThemeToggle(() => {
    refreshMapStyle();
    renderOutcomeFilters();
    refreshTable();
    refreshChart();
    refreshStats();
  });
  wireFilters();

  const [applications, areas, changelog, history, sites] = await Promise.all([
    loadJson("data/applications.geojson"),
    loadJson("data/urban_areas.geojson"),
    loadJson("data/changelog.json", []),
    loadJson("data/history.json", []),
    loadJson("data/sites.geojson", { type: "FeatureCollection", features: [] }),
  ]);
  all = applications.features;
  setAreas(areas);
  setSites(sites);
  renderKpis();
  renderOutcomeFilters();
  renderChanges(changelog, history);
  applyFilters();
  const last = changelog[0]?.date ?? history.at(-1)?.date;
  document.getElementById("meta-line").textContent =
    `${all.length} applications from the four Dublin councils` +
    (last ? `; data last changed ${formatDate(last)}` : "");
}

init().catch((error) => {
  document.getElementById("meta-line").textContent = `Could not load the data: ${error.message}`;
});
