// Two small charts under the monthly one: the share refused among decided
// applications, by area and council, and how long decisions took. Both
// follow the page filters (the refusal chart ignores the outcome filter,
// which would empty its denominator). Each has a table view.

import { AUTHORITY_LABEL } from "./format.js";
import { el, fillTable, roundedRight, roundedTop } from "./svg.js";
import { OUTCOME_LABEL, palette } from "./theme.js";

const DECIDED = ["granted", "refused", "split"];
const DAY = 86400000;

// Planning and Development Act 2000: s.34(8)(a) gives councils eight weeks
// from receipt (longer after a request for further information); s.126(2)
// gives the appeal board an objective of 18 weeks.
const REFERENCES = [
  { weeks: 8, label: "8 weeks: council (2000 Act s.34)" },
  { weeks: 18, label: "18 weeks: appeal objective (s.126)" },
];

let refusalRoot;
let timesRoot;
let lastRates = [];
let lastTimes = { points: [], reversed: 0, invalid: 0 };

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const weeks = (d) => d / 7;
const fmtWeeks = (d) => `${weeks(d).toFixed(1)} weeks`;

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function quantile(values, q) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  return v[lo] + (v[Math.min(lo + 1, v.length - 1)] - v[lo]) * (pos - lo);
}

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
  box.style.top = `${Math.max(0, y - 10)}px`;
}

function tooltipRows(box, head, rows) {
  const p = palette();
  const h = document.createElement("div");
  h.className = "chart-tooltip-head";
  h.textContent = head;
  box.replaceChildren(
    h,
    ...rows.map(([value, label, outcome]) => {
      const row = document.createElement("div");
      row.className = "chart-tooltip-row";
      if (outcome) {
        const key = document.createElement("span");
        key.className = "line-key";
        key.style.background = p.outcome[outcome];
        row.append(key);
      }
      const strong = document.createElement("strong");
      strong.textContent = value;
      row.append(strong, ` ${label}`);
      return row;
    }),
  );
}

// Text width for layout, measured with the page's body font.
const measure = document.createElement("canvas").getContext("2d");
function textWidth(text, font) {
  const family = getComputedStyle(document.body).fontFamily;
  measure.font = `${font} ${family}`;
  return measure.measureText(text).width;
}

// Text on a page-coloured plate, so lines passing behind it don't cut
// through the letters.
function plated(svg, text, attrs, font, fill) {
  const w = textWidth(text, font) + 6;
  const x = attrs["text-anchor"] === "end" ? attrs.x - w + 3 : attrs.x - 3;
  el("rect", { x, y: attrs.y - 12, width: w, height: 16, fill }, svg);
  const node = el("text", attrs, svg);
  node.textContent = text;
  return node;
}

// Refusal rate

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
  if (!rows.length) {
    plot.replaceChildren();
    return;
  }
  const labelWidth = Math.min(width * 0.5, Math.max(...rows.map((r) => textWidth(r.label, "600 13px"))) + 12);
  const right = 44; // room for the value at the bar's end
  const rowHeight = 34;
  const top = 6;
  const plotWidth = width - labelWidth - right;
  const height = top + rows.length * rowHeight + 22;
  const x = (share) => labelWidth + share * plotWidth;

  const svg = el("svg", {
    width,
    height,
    role: "img",
    "aria-label": "Share refused among decided applications, by area and council. The table below has every number.",
  });
  const hover = el("rect", { x: 0, width, height: rowHeight, fill: p.surface2, visibility: "hidden" }, svg);
  for (const t of [0, 0.5, 1]) {
    el("line", { x1: x(t), x2: x(t), y1: top, y2: height - 20, stroke: t ? p.gridline : p.muted, "shape-rendering": "crispEdges" }, svg);
    const tick = el("text", { x: x(t), y: height - 6, "text-anchor": t === 1 ? "end" : t ? "middle" : "start", class: "chart-tick" }, svg);
    tick.textContent = `${t * 100}%`;
  }
  rows.forEach((r, i) => {
    const y = top + i * rowHeight;
    const name = el("text", { x: 0, y: y + 14, class: r.total ? "chart-row-label strong" : "chart-row-label" }, svg);
    name.textContent = r.label;
    const sub = el("text", { x: 0, y: y + 28, class: "chart-row-sub" }, svg);
    sub.textContent = `${r.refused} of ${r.decided} decided`;
    const share = r.refused / r.decided;
    const barHeight = 14;
    const by = y + (rowHeight - barHeight) / 2 - 1;
    if (share > 0) el("path", { d: roundedRight(x(0), by, Math.max(2, share * plotWidth), barHeight, 4), fill: p.outcome.refused }, svg);
    const value = el("text", { x: x(share) + 6, y: by + 11, class: "chart-value" }, svg);
    value.textContent = `${Math.round(share * 100)}%`;
  });

  plot.replaceChildren(svg);
  const box = tooltipBox(refusalRoot);
  box.hidden = true;
  svg.addEventListener("pointermove", (e) => {
    const i = Math.floor((e.clientY - svg.getBoundingClientRect().top - top) / rowHeight);
    const r = rows[i];
    if (!r) {
      hover.setAttribute("visibility", "hidden");
      box.hidden = true;
      return;
    }
    hover.setAttribute("y", top + i * rowHeight);
    hover.setAttribute("visibility", "visible");
    tooltipRows(box, `${r.label}: ${r.decided} decided`, [
      [r.refused, "refused", "refused"],
      [r.granted, "granted", "granted"],
      [r.split, "split decision", "split"],
    ]);
    placeTooltip(box, e.clientX - svg.getBoundingClientRect().left, top + i * rowHeight, width);
  });
  svg.addEventListener("pointerleave", () => {
    hover.setAttribute("visibility", "hidden");
    box.hidden = true;
  });
  // Every value is in the table, so the chart itself takes no focus.
  fillTable(
    refusalRoot.querySelector(".chart-table"),
    "Decided means granted, refused, or split, counting appeal decisions.",
    ["Group", "Decided", "Refused", "Granted", "Split", "Refused share"],
    rows.map((r) => [r.label, r.decided, r.refused, r.granted, r.split, `${Math.round((r.refused / r.decided) * 100)}%`]),
  );
}

// Decision times

function timePoints(props) {
  const points = [];
  let reversed = 0;
  for (const p of props) {
    if (p.received_date && p.decision_date && DECIDED.includes(p.council_outcome)) {
      points.push({ stage: 0, days: days(p.received_date, p.decision_date), outcome: p.council_outcome, p });
    }
    if (p.acp_lodged_date && p.acp_decision_date) {
      const d = days(p.acp_lodged_date, p.acp_decision_date);
      if (d < 0) reversed += 1;
      else points.push({ stage: 1, days: d, outcome: p.appeal_outcome ?? "other", p });
    }
  }
  return { points, reversed, invalid: props.filter((p) => p.council_outcome === "invalid").length };
}

const STAGES = ["Council decision", "Appeal decision"];
const CAP_WEEKS = 52; // longer waits share a final "over a year" column
const STACK = ["granted", "refused", "split", "other"];
const stackKey = (outcome) => (STACK.includes(outcome) ? outcome : "other");

function weekBins(points) {
  const bins = Array.from({ length: CAP_WEEKS + 1 }, () => ({ counts: {}, total: 0, items: [] }));
  for (const pt of points) {
    const bin = bins[Math.min(Math.floor(pt.days / 7), CAP_WEEKS)];
    const key = stackKey(pt.outcome);
    bin.counts[key] = (bin.counts[key] ?? 0) + 1;
    bin.total += 1;
    bin.items.push(pt);
  }
  return bins;
}

const binLabel = (k) => (k === CAP_WEEKS ? "over a year" : `${k} to ${k + 1} weeks`);

function renderTimesLegend(p, points) {
  const labels = {
    granted: "Granted",
    refused: "Refused",
    split: "Split decision",
    other: "Other (appeal withdrawn, dismissed, or invalid)",
  };
  const used = STACK.filter((o) => o !== "other" || points.some((pt) => stackKey(pt.outcome) === "other"));
  timesRoot.querySelector(".chart-legend").replaceChildren(
    ...used.map((o) => {
      const li = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = p.outcome[o];
      li.append(swatch, labels[o]);
      return li;
    }),
  );
}

function drawTimes() {
  const plot = timesRoot.querySelector(".chart-plot");
  const width = plot.clientWidth;
  if (!width) return;
  const p = palette();
  const { points, reversed, invalid } = lastTimes;
  const left = 26;
  const right = 8;
  const top = 34;
  const panelHeight = 92;
  const labelGap = 22;
  const bins = CAP_WEEKS + 1;
  const band = (width - left - right) / bins;
  const colWidth = Math.max(1, Math.min(24, band - 2));
  const xAt = (week) => left + week * band;

  const panels = STAGES.map((label, s) => {
    const list = points.filter((pt) => pt.stage === s);
    return { label, list, bins: weekBins(list), med: median(list.map((pt) => pt.days)) };
  });
  let y = top;
  for (const panel of panels) {
    panel.labelY = y + 14;
    panel.base = y + labelGap + panelHeight;
    panel.max = Math.max(1, ...panel.bins.map((b) => b.total));
    y = panel.base + 18;
  }
  const height = y + 24;

  const svg = el("svg", {
    width,
    height,
    role: "img",
    "aria-label": "Weekly histograms of the time from receipt to council decision and from lodging to appeal decision, stacked by decision. The table below summarises them.",
  });
  const hover = el("rect", { width: band, fill: p.surface2, visibility: "hidden" }, svg);

  // Reference lines first, so labels and columns sit on top of them.
  REFERENCES.forEach((ref, i) => {
    const rx = xAt(ref.weeks);
    el("line", { x1: rx, x2: rx, y1: 8 + i * 13, y2: panels.at(-1).base, stroke: p.secondary, "stroke-width": 1.5, "stroke-dasharray": "6 4" }, svg);
    const label = el("text", { x: rx + 4, y: 12 + i * 13, class: "chart-marker-text halo" }, svg);
    label.textContent = ref.label;
  });


  for (const panel of panels) {
    const unit = panelHeight / panel.max;
    // Baseline, and one tick at the panel's tallest column.
    el("line", { x1: left, x2: width - right, y1: panel.base, y2: panel.base, stroke: p.muted, "shape-rendering": "crispEdges" }, svg);
    const topY = panel.base - panel.max * unit;
    el("line", { x1: left, x2: width - right, y1: topY, y2: topY, stroke: p.gridline, "shape-rendering": "crispEdges" }, svg);
    for (const [value, ty] of [[0, panel.base], [panel.max, topY]]) {
      const tick = el("text", { x: left - 6, y: ty + 4, "text-anchor": "end", class: "chart-tick" }, svg);
      tick.textContent = value;
    }
    plated(svg, `${panel.label} (${panel.list.length})`, { x: left, y: panel.labelY, class: "chart-row-label" }, "13px", p.page);

    panel.bins.forEach((bin, k) => {
      const cx = xAt(k) + (band - colWidth) / 2;
      let y0 = panel.base;
      const parts = STACK.filter((o) => bin.counts[o]);
      parts.forEach((o, j) => {
        const h = bin.counts[o] * unit;
        const gap = j > 0 ? 2 : 0;
        const fill = p.outcome[o];
        if (j === parts.length - 1) el("path", { d: roundedTop(cx, y0 - h, colWidth, h - gap, 4), fill }, svg);
        else el("rect", { x: cx, y: y0 - h, width: colWidth, height: h - gap, fill }, svg);
        y0 -= h;
      });
    });

    if (panel.med !== null) {
      const mx = xAt(Math.min(panel.med / 7, CAP_WEEKS));
      el("line", { x1: mx, x2: mx, y1: panel.base - panelHeight - 4, y2: panel.base + 4, stroke: p.text, "stroke-width": 2 }, svg);
      const text = `median ${fmtWeeks(panel.med)}`;
      const flip = mx + 5 + textWidth(text, "600 12px") > width - right;
      plated(svg, text, { x: flip ? mx - 5 : mx + 5, y: panel.base - panelHeight + 6, class: "chart-value", "text-anchor": flip ? "end" : "start" }, "600 12px", p.page);
    }
  }

  // Shared week axis under the last panel.
  const last = panels.at(-1).base;
  const step = band < 9 ? 13 : 4;
  const capLabel = el("text", { x: width - right, y: last + 14, "text-anchor": "end", class: "chart-tick" }, svg);
  capLabel.textContent = "1 yr+";
  const capStart = width - right - textWidth("1 yr+", "11px") - 8;
  for (let w = 0; w < CAP_WEEKS; w += step) {
    // Leave room for the "1 yr+" label at the right-hand end.
    if (w && xAt(w) + textWidth(`${w}`, "11px") / 2 > capStart) break;
    const tick = el("text", { x: xAt(w), y: last + 14, "text-anchor": w ? "middle" : "start", class: "chart-tick" }, svg);
    tick.textContent = `${w}`;
  }
  const axisTitle = el("text", { x: left + (width - left - right) / 2, y: last + 30, "text-anchor": "middle", class: "chart-tick" }, svg);
  axisTitle.textContent = "Weeks taken";

  plot.replaceChildren(svg);
  renderTimesLegend(p, points);
  const box = tooltipBox(timesRoot);
  box.hidden = true;
  const hide = () => {
    hover.setAttribute("visibility", "hidden");
    box.hidden = true;
  };
  svg.addEventListener("pointermove", (e) => {
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const k = Math.floor((mx - left) / band);
    const panel = panels.find((pn) => my >= pn.base - panelHeight - labelGap && my <= pn.base + 6);
    if (!panel || k < 0 || k > CAP_WEEKS) return hide();
    const bin = panel.bins[k];
    hover.setAttribute("x", xAt(k));
    hover.setAttribute("y", panel.base - panelHeight);
    hover.setAttribute("height", panelHeight);
    hover.setAttribute("visibility", "visible");
    const head = `${bin.total} ${panel.label.toLowerCase()}${bin.total === 1 ? "" : "s"}, ${binLabel(k)}`;
    const rows = STACK.filter((o) => bin.counts[o]).map((o) => [bin.counts[o], OUTCOME_LABEL[o] ?? o, o]);
    if (bin.items.length && bin.items.length <= 4) {
      rows.push([bin.items.map((pt) => pt.p.application_number).join(", "), "", null]);
    }
    tooltipRows(box, head, rows);
    placeTooltip(box, xAt(k) + band / 2, panel.base - panelHeight, width);
  });
  svg.addEventListener("pointerleave", hide);

  const summary = (label, list) => {
    const d = list.map((pt) => pt.days);
    if (!d.length) return [label, 0, "", "", "", ""];
    const limit = list[0].stage ? 18 : 8;
    const pct = Math.round((d.filter((v) => v <= limit * 7).length / d.length) * 100);
    return [label, d.length, fmtWeeks(median(d)), `${fmtWeeks(quantile(d, 0.25))} to ${fmtWeeks(quantile(d, 0.75))}`, fmtWeeks(Math.max(...d)), `${pct}%`];
  };
  const council = panels[0].list;
  fillTable(
    timesRoot.querySelector(".chart-table"),
    "Middle half: the 25th to 75th percentile. Within period: 8 weeks (56 days) for councils, 18 weeks for appeals. A council's period is longer when it asks for further information, so a decision after 8 weeks is not necessarily late.",
    ["Stage", "Decisions", "Median", "Middle half", "Longest", "Within period"],
    [
      summary("Council decision, all", council),
      ...Object.entries(AUTHORITY_LABEL)
        .map(([code, label]) => summary(`Council decision, ${label}`, council.filter((pt) => pt.p.authority === code)))
        .filter((row) => row[1]),
      summary("Appeal decision", panels[1].list),
    ],
  );

  const notes = ["Granted, refused, and split decisions, by week; councils count from receipt, appeals from lodging. Each panel has its own scale."];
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
  lastTimes = timePoints(shown.map((f) => f.properties));
  drawRates();
  drawTimes();
}

export function refreshStats() {
  drawRates();
  drawTimes();
}
