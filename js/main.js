// Bootstrapping: load the data, wire the filters, and render the key
// figures, map, charts, table, and recent changes.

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

// One register row: the figure, what it counts, and a qualifying line.
function entry(value, label, sub) {
  return `<div><dt>${label}<span class="sub">${sub}</span></dt><dd>${value}</dd></div>`;
}

// Headline figures are for the whole dataset, not the current filter.
function renderRegister() {
  const props = all.map((f) => f.properties);
  const inside = props.filter((p) => p.restricted);
  const count = (list, outcome) => list.filter((p) => p.outcome === outcome).length;
  const decidedInside = ["granted", "refused", "split"].reduce((n, o) => n + count(inside, o), 0);
  const recent = props.filter((p) => (p.received_date ?? "") >= RELEVANT_DATE);
  const recentInside = recent.filter((p) => p.restricted).length;
  const retention = props.filter((p) => p.retention);
  const appeals = props.filter((p) => p.appeal_pending).length;
  const explicit = props.filter((p) => p.stl_tier === "explicit").length;
  document.getElementById("register").innerHTML = [
    entry(props.length, "applications about short-term letting", `${explicit} name it; the rest describe holiday lets or similar`),
    entry(inside.length, "inside restricted areas", `${percent(inside.length, props.length)} of all applications`),
    entry(
      percent(count(inside, "refused"), decidedInside),
      `refused, of ${decidedInside} decided inside restricted areas`,
      `counting appeals; ${count(inside, "granted")} granted, ${count(inside, "invalid")} more declared invalid`,
    ),
    entry(retention.length, "seek retention", `${retention.filter((p) => p.restricted).length} inside restricted areas`),
    entry(
      count(props, "pending"),
      "awaiting a decision",
      `${count(inside, "pending")} inside restricted areas${appeals ? `; ${appeals} under appeal` : ""}`,
    ),
    entry(
      recent.length,
      "received since the window to apply opened",
      `on 23 Oct 2026; ${recentInside} inside restricted areas, ${recent.length - recentInside} outside`,
    ),
  ].join("");
}

// Filter chips follow the chart's grouping: invalid, withdrawn, and other
// share a colour, so they share a chip.
const OUTCOME_CHIPS = [
  { label: "Pending", outcomes: ["pending"] },
  { label: "Granted", outcomes: ["granted"] },
  { label: "Refused", outcomes: ["refused"] },
  { label: "Split decision", outcomes: ["split"] },
  { label: "Invalid or withdrawn", outcomes: ["invalid", "withdrawn", "other"] },
];

function renderOutcomeFilters() {
  const p = palette();
  const counts = {};
  for (const f of all) counts[f.properties.outcome] = (counts[f.properties.outcome] ?? 0) + 1;
  const chips = OUTCOME_CHIPS.map((c) => ({ ...c, count: c.outcomes.reduce((n, o) => n + (counts[o] ?? 0), 0) })).filter(
    (c) => c.count,
  );
  const list = document.getElementById("outcome-filters");
  list.innerHTML = chips
    .map(
      (c, i) => `<label class="chip"><input class="sr-only" type="checkbox" data-chip="${i}" ${state.outcomes.has(c.outcomes[0]) ? "checked" : ""}>
        <span class="swatch" style="--swatch:${p.outcome[c.outcomes[0]]}"></span>${c.label}
        <span class="count">${c.count}</span></label>`,
    )
    .join("");
  list.querySelectorAll("input").forEach((input) =>
    input.addEventListener("change", () => {
      for (const o of chips[Number(input.dataset.chip)].outcomes) {
        if (input.checked) state.outcomes.add(o);
        else state.outcomes.delete(o);
      }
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
    list.outerHTML = `<p class="note">No changes recorded yet${since ? `; tracking began on ${formatDate(since)}` : ""}.</p>`;
    return;
  }
  list.innerHTML = items
    .slice(0, 40)
    .map(
      (item) =>
        `<li class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3"><time class="text-ink-3 tabular-nums" datetime="${escapeHtml(item.date)}">${formatDate(item.date)}</time><span>${item.text}</span></li>`,
    )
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
  renderRegister();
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
