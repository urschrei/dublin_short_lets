// Two charts under the monthly one: the share refused among decided
// applications, by area and council, and how long decisions took. Both
// follow the page filters (the refusal chart ignores the outcome filter,
// which would empty its denominator). Each has a table view.

import * as d3 from "d3";
import { AUTHORITY_LABEL } from "./format.js";
import { fillTable } from "./svg.js";
import { palette } from "./theme.js";

const DECIDED = ["granted", "refused", "split"];
const DAY = 86400000;

let refusalRoot;
let timesRoot;
let lastRates = [];
let lastTimes = { stages: [], reversed: 0, invalid: 0 };

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const fmtWeeks = (d) => `${(d / 7).toFixed(1)} weeks`;
const pct = (part, whole) => `${Math.round((part / whole) * 100)}%`;

function tooltipBox(root) {
  let box = root.querySelector(".chart-tooltip");
  if (!box) {
    box = Object.assign(document.createElement("div"), { className: "chart-tooltip", hidden: true });
    root.querySelector(".chart-plot").append(box);
  }
  return box;
}

function placeTooltip(box, x, y, width) {
  box.hidden = false;
  const w = box.offsetWidth;
  box.style.left = `${Math.max(0, x + 12 + w > width ? x - 12 - w : x + 12)}px`;
  box.style.top = `${Math.max(0, y)}px`;
}

// Tooltip rows: [value, label, key colour, key shape].
function tooltipRows(box, head, rows) {
  const h = document.createElement("div");
  h.className = "chart-tooltip-head";
  h.textContent = head;
  box.replaceChildren(
    h,
    ...rows.map(([value, label, colour]) => {
      const row = document.createElement("div");
      row.className = "chart-tooltip-row";
      if (colour) {
        const key = document.createElement("span");
        key.className = "swatch line";
        key.style.background = colour;
        row.append(key);
      }
      const strong = document.createElement("strong");
      strong.textContent = value;
      row.append(strong, ` ${label}`);
      return row;
    }),
  );
}

// Refused share: a meter list, one row per group.

function rateRows(props) {
  const groups = [
    { label: "All shown", test: () => true, total: true },
    { label: "Inside restricted areas", test: (p) => p.restricted },
    { label: "Outside them", test: (p) => !p.restricted },
    ...Object.entries(AUTHORITY_LABEL).map(([code, label]) => ({ label, test: (p) => p.authority === code })),
  ];
  return groups
    .map((g) => {
      const members = props.filter(g.test);
      const n = (o) => members.filter((p) => p.outcome === o).length;
      const decided = DECIDED.reduce((s, o) => s + n(o), 0);
      return { ...g, decided, refused: n("refused"), granted: n("granted"), split: n("split") };
    })
    .filter((r) => r.decided);
}

function drawRates() {
  const plot = refusalRoot.querySelector(".chart-plot");
  const width = plot.clientWidth;
  if (!width) return;
  const p = palette();
  const rows = lastRates;
  const list = d3
    .create("div")
    .attr("class", "meter-list")
    .attr("role", "img")
    .attr("aria-label", "Share refused among decided applications, by area and council. The table below has every number.");
  const row = list
    .selectAll("div")
    .data(rows)
    .join("div")
    .attr("class", "meter-row");
  const name = row
    .append("span")
    .attr("class", (r) => (r.total ? "meter-name strong" : "meter-name"))
    .text((r) => r.label);
  name
    .append("span")
    .attr("class", "meter-sub")
    .text((r) => `${r.refused} of ${r.decided} decided`);
  row
    .append("span")
    .attr("class", "meter-track")
    .append("span")
    .attr("class", "meter-fill block")
    .style("width", (r) => `${(r.refused / r.decided) * 100}%`);
  row
    .append("span")
    .attr("class", "meter-value")
    .text((r) => pct(r.refused, r.decided));

  plot.replaceChildren(list.node());
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "note";
    empty.textContent = "None of the applications shown has been decided.";
    plot.append(empty);
  }
  const box = tooltipBox(refusalRoot);
  box.hidden = true;
  row
    .on("pointermove", (e, r) => {
      tooltipRows(box, `${r.label}: ${r.decided} decided`, [
        [r.refused, "refused", p.outcome.refused],
        [r.granted, "granted", p.outcome.granted],
        [r.split, "split decision", p.outcome.split],
      ]);
      const [mx, my] = d3.pointer(e, plot);
      placeTooltip(box, mx, my + 12, width);
    })
    .on("pointerleave", () => {
      box.hidden = true;
    });

  // Every value is in the table, so the rows take no focus.
  fillTable(
    refusalRoot.querySelector(".chart-table"),
    "Decided means granted, refused, or split, counting appeal decisions.",
    ["Group", "Decided", "Refused", "Granted", "Split", "Refused share"],
    rows.map((r) => [r.label, r.decided, r.refused, r.granted, r.split, pct(r.refused, r.decided)]),
  );
}

// Decision times: the share of each stage's decisions made within a given
// number of weeks, as step lines on one week axis.

// Planning and Development Act 2000: s.34(8)(a) gives councils eight weeks
// from receipt (longer after a request for further information); s.126(2)
// gives the appeal board an objective of 18 weeks.
const REFERENCES = [
  { weeks: 8, label: "8 weeks: council period (s.34)" },
  { weeks: 18, label: "18 weeks: appeal objective (s.126)" },
];
const CAP_WEEKS = 52; // the axis stops at a year; the table gives the longest

function timeStages(props) {
  const council = [];
  const appeal = [];
  let reversed = 0;
  for (const p of props) {
    if (p.received_date && p.decision_date && DECIDED.includes(p.council_outcome)) {
      council.push({ days: days(p.received_date, p.decision_date), p });
    }
    if (p.acp_lodged_date && p.acp_decision_date) {
      const d = days(p.acp_lodged_date, p.acp_decision_date);
      if (d < 0) reversed += 1;
      else appeal.push({ days: d, p });
    }
  }
  const stage = (id, label, limit, list) => {
    const sorted = list.map((pt) => pt.days).sort(d3.ascending);
    return { id, label, limit, list, sorted, median: d3.median(sorted) ?? null };
  };
  return {
    stages: [stage("council", "Council decisions", 8, council), stage("appeal", "Appeal decisions", 18, appeal)],
    reversed,
    invalid: props.filter((p) => p.council_outcome === "invalid").length,
  };
}

// Count of a sorted list at or below `limit`.
const within = (sorted, limit) => d3.bisectRight(sorted, limit);

function stageColours(p) {
  return { council: p.text, appeal: p.muted };
}

function renderTimesLegend(stages, colours) {
  timesRoot.querySelector(".chart-legend").replaceChildren(
    ...stages
      .filter((s) => s.sorted.length)
      .map((s) => {
        const li = document.createElement("li");
        const key = document.createElement("span");
        key.className = "swatch line";
        key.style.background = colours[s.id];
        li.append(key, `${s.label} (${s.sorted.length}), median ${fmtWeeks(s.median)}`);
        return li;
      }),
  );
}

function drawTimes() {
  const plot = timesRoot.querySelector(".chart-plot");
  const width = plot.clientWidth;
  if (!width) return;
  const p = palette();
  const colours = stageColours(p);
  const { stages, reversed, invalid } = lastTimes;
  const shown = stages.filter((s) => s.sorted.length);
  const margin = { top: 40, right: 12, bottom: 38, left: 40 };
  const plotHeight = 240;
  const baseline = margin.top + plotHeight;
  const longest = d3.max(shown, (s) => s.sorted.at(-1)) ?? 0;
  const maxWeeks = Math.min(CAP_WEEKS, Math.max(20, Math.ceil(longest / 7 / 4) * 4));
  const x = d3
    .scaleLinear()
    .domain([0, maxWeeks])
    .range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, 1]).range([baseline, margin.top]);

  const svg = d3
    .create("svg")
    .attr("width", width)
    .attr("height", baseline + margin.bottom)
    .attr("tabindex", 0)
    .attr("role", "img")
    .attr(
      "aria-label",
      "Share of council and appeal decisions made within a given number of weeks. Use the left and right arrow keys to read week by week; the table below summarises them.",
    );

  // Gridlines and axes.
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  svg
    .append("g")
    .attr("shape-rendering", "crispEdges")
    .selectAll("line")
    .data(yTicks)
    .join("line")
    .attr("x1", margin.left)
    .attr("x2", width - margin.right)
    .attr("y1", (t) => y(t))
    .attr("y2", (t) => y(t))
    .attr("stroke", (t) => (t ? p.gridline : p.muted));
  svg
    .append("g")
    .selectAll("text")
    .data(yTicks)
    .join("text")
    .attr("class", "chart-tick")
    .attr("x", margin.left - 8)
    .attr("y", (t) => y(t) + 4)
    .attr("text-anchor", "end")
    .text((t) => `${t * 100}%`);
  const step = maxWeeks > 26 && width < 640 ? 8 : 4;
  svg
    .append("g")
    .selectAll("text")
    .data(d3.range(0, maxWeeks + 1, step))
    .join("text")
    .attr("class", "chart-tick")
    .attr("x", (w) => x(w))
    .attr("y", baseline + 16)
    .attr("text-anchor", (w) => (w === 0 ? "start" : w === maxWeeks ? "end" : "middle"))
    .text((w) => w);
  svg
    .append("text")
    .attr("class", "chart-tick")
    .attr("x", margin.left + (width - margin.left - margin.right) / 2)
    .attr("y", baseline + 33)
    .attr("text-anchor", "middle")
    .text("Weeks from receipt (councils) or lodging (appeals)");

  // Reference lines run over the grid and under the data lines; their
  // labels take a second row when the first would collide.
  const refs = svg.append("g").selectAll("g").data(REFERENCES.filter((r) => r.weeks <= maxWeeks)).join("g");
  refs
    .append("line")
    .attr("x1", (r) => x(r.weeks))
    .attr("x2", (r) => x(r.weeks))
    .attr("y1", (r, i) => 16 + i * 15)
    .attr("y2", baseline)
    .attr("stroke", p.secondary)
    .attr("stroke-width", 1.5)
    .attr("stroke-dasharray", "6 4");
  refs
    .append("text")
    .attr("class", "chart-label halo")
    .attr("x", (r) => x(r.weeks) + 5)
    .attr("y", (r, i) => 12 + i * 15)
    .text((r) => r.label);

  // One step line per stage: the share decided within each week count. A
  // stage with decisions past the axis ends short of 100%.
  const line = d3
    .line()
    .x(([w]) => x(Math.min(w, maxWeeks)))
    .y(([, share]) => y(share))
    .curve(d3.curveStepAfter);
  for (const s of shown) {
    const n = s.sorted.length;
    const steps = [[0, 0]];
    for (const d of new Set(s.sorted)) {
      if (d / 7 > maxWeeks) break;
      steps.push([d / 7, within(s.sorted, d) / n]);
    }
    steps.push([maxWeeks, within(s.sorted, maxWeeks * 7) / n]);
    svg
      .append("path")
      .attr("d", line(steps))
      .attr("fill", "none")
      .attr("stroke", colours[s.id])
      .attr("stroke-width", 2)
      .attr("stroke-linejoin", "round")
      .attr("stroke-linecap", "round");
  }

  // The median sits where each line crosses 50%.
  svg
    .append("g")
    .selectAll("circle")
    .data(shown.filter((s) => s.median / 7 <= maxWeeks))
    .join("circle")
    .attr("cx", (s) => x(s.median / 7))
    .attr("cy", y(0.5))
    .attr("r", 4.5)
    .attr("fill", (s) => colours[s.id])
    .attr("stroke", p.page)
    .attr("stroke-width", 2);

  // Crosshair: snaps to whole weeks.
  const cross = svg
    .append("line")
    .attr("y1", margin.top)
    .attr("y2", baseline)
    .attr("stroke", p.secondary)
    .attr("visibility", "hidden");

  plot.replaceChildren(svg.node());
  renderTimesLegend(stages, colours);
  const box = tooltipBox(timesRoot);
  box.hidden = true;
  let active = -1;
  const show = (week) => {
    active = Math.max(0, Math.min(maxWeeks, week));
    const cx = x(active);
    cross.attr("x1", cx).attr("x2", cx).attr("visibility", "visible");
    tooltipRows(
      box,
      `Within ${active} ${active === 1 ? "week" : "weeks"}`,
      shown.map((s) => {
        const k = within(s.sorted, active * 7);
        return [pct(k, s.sorted.length), `of ${s.label.toLowerCase()} (${k} of ${s.sorted.length})`, colours[s.id]];
      }),
    );
    placeTooltip(box, cx, margin.top, width);
  };
  const hide = () => {
    active = -1;
    cross.attr("visibility", "hidden");
    box.hidden = true;
  };
  if (shown.length) {
    svg.on("pointermove", (e) => {
      const [px] = d3.pointer(e);
      if (px < margin.left - 4 || px > width - margin.right + 4) return hide();
      show(Math.round(x.invert(px)));
    });
    svg.on("pointerleave", hide);
    svg.on("blur", hide);
    svg.on("keydown", (e) => {
      if (e.key === "Escape") return hide();
      const moves = { ArrowLeft: -1, ArrowRight: 1 };
      if (e.key === "Home") show(0);
      else if (e.key === "End") show(maxWeeks);
      else if (e.key in moves) show(active < 0 ? 8 : active + moves[e.key]);
      else return;
      e.preventDefault();
    });
  }

  const summary = (label, s, list) => {
    const d = list.map((pt) => pt.days).sort(d3.ascending);
    if (!d.length) return [label, 0, "", "", "", ""];
    return [
      label,
      d.length,
      fmtWeeks(d3.median(d)),
      `${fmtWeeks(d3.quantileSorted(d, 0.25))} to ${fmtWeeks(d3.quantileSorted(d, 0.75))}`,
      fmtWeeks(d.at(-1)),
      pct(within(d, s.limit * 7), d.length),
    ];
  };
  const [council, appeal] = stages;
  fillTable(
    timesRoot.querySelector(".chart-table"),
    "Middle half: the 25th to 75th percentile. Within period: 8 weeks (56 days) for councils, 18 weeks for appeals. A council's period is longer when it asks for further information, so a decision after 8 weeks is not necessarily late.",
    ["Stage", "Decisions", "Median", "Middle half", "Longest", "Within period"],
    [
      summary("Council decision, all", council, council.list),
      ...Object.entries(AUTHORITY_LABEL)
        .map(([code, label]) => summary(`Council decision, ${label}`, council, council.list.filter((pt) => pt.p.authority === code)))
        .filter((row) => row[1]),
      summary("Appeal decision", appeal, appeal.list),
    ],
  );

  const notes = [
    "Each line rises as decisions are made: where it crosses 50% is the median. Granted, refused, and split decisions only.",
  ];
  const beyond = shown.map((s) => [s, s.sorted.length - within(s.sorted, maxWeeks * 7)]).filter(([, n]) => n);
  if (beyond.length) {
    notes.push(
      `${beyond.map(([s, n]) => `${n} ${s.label.toLowerCase().replace(/s$/, n === 1 ? "" : "s")}`).join(" and ")} took longer than ${maxWeeks} weeks; the table gives the longest.`,
    );
  }
  if (invalid) notes.push(`${invalid} declared invalid, usually within days, are left out.`);
  if (reversed) notes.push(`${reversed} appeal${reversed === 1 ? "" : "s"} with a decision date before the lodging date ${reversed === 1 ? "is" : "are"} left out.`);
  timesRoot.querySelector(".chart-note").textContent = notes.join(" ");
}

function observe(root, draw) {
  let frame;
  new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }).observe(root.querySelector(".chart-plot"));
}

export function initStats(refusal, times) {
  refusalRoot = refusal;
  timesRoot = times;
  observe(refusalRoot, drawRates);
  observe(timesRoot, drawTimes);
}

// `anyOutcome` ignores the outcome filter; `shown` applies every filter.
export function setStatsData(anyOutcome, shown) {
  lastRates = rateRows(anyOutcome.map((f) => f.properties));
  lastTimes = timeStages(shown.map((f) => f.properties));
  drawRates();
  drawTimes();
}

export function refreshStats() {
  drawRates();
  drawTimes();
}
