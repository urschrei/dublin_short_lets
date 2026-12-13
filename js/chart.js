// Applications by month received, stacked by outcome, with policy dates
// marked. Follows the page filters. Hand-drawn SVG; a table view carries
// every number, so the tooltip never gates a value.

import { formatDate } from "./format.js";
import { OUTCOME_LABEL, palette } from "./theme.js";

const SVG = "http://www.w3.org/2000/svg";
const START = "2019-01"; // the first year with more than two applications

// Stack groups, bottom up, in the key's order. Invalid, withdrawn, and other
// share a colour and so a segment; the tooltip and table keep them apart.
const GROUPS = [
  { id: "pending", label: "Pending", outcomes: ["pending"] },
  { id: "granted", label: "Granted", outcomes: ["granted"] },
  { id: "refused", label: "Refused", outcomes: ["refused"] },
  { id: "split", label: "Split decision", outcomes: ["split"] },
  { id: "none", label: "Invalid or withdrawn", outcomes: ["invalid", "withdrawn", "other"] },
];
const TABLE_OUTCOMES = ["pending", "granted", "refused", "split", "invalid", "withdrawn", "other"];

// Dates from S.I. 235/2019 and the Short-Term Letting and Tourism Act 2026;
// scripts/config.py holds the same 2026 Act dates for the pipeline.
const MARKERS = [
  { date: "2019-07-01", text: "Short-letting a second home in a rent pressure zone needs permission (S.I. 235/2019)" },
  { date: "2026-10-23", text: "2026 Act: the window for existing short lets outside restricted areas to apply opens" },
  { date: "2026-12-02", text: "Fáilte Ireland short-term letting register opens" },
  { date: "2027-02-01", text: "Existing hosts must be on the register" },
  { date: "2028-10-22", text: "The window to apply outside restricted areas closes" },
];

const MARGIN = { top: 34, right: 10, bottom: 26, left: 30 };
const PLOT_HEIGHT = 200;
const MIN_BAND = 6; // narrower monthly columns switch the chart to quarters

let root;
let features = [];
let model;
let active = -1;

const monthIndex = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const monthKey = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

// A column segment with 4px rounded corners at the top only.
function roundedTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function binModel(width) {
  const today = new Date();
  const todayIndex = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const dated = features.map((f) => f.properties).filter((p) => p.received_date);
  const latest = Math.max(todayIndex, ...dated.map((p) => monthIndex(p.received_date)));
  const first = monthIndex(START);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const step = plotWidth / (latest - first + 1) < MIN_BAND ? 3 : 1;
  const start = first - (first % step);
  const bins = [];
  for (let i = start; i <= latest; i += step) {
    bins.push({ index: i, counts: Object.fromEntries(TABLE_OUTCOMES.map((o) => [o, 0])), total: 0 });
  }
  let earlier = 0;
  let earliest = null;
  for (const p of dated) {
    const i = monthIndex(p.received_date);
    if (i < start) {
      earlier += 1;
      if (!earliest || p.received_date < earliest) earliest = p.received_date;
      continue;
    }
    const bin = bins[Math.floor((i - start) / step)];
    const outcome = TABLE_OUTCOMES.includes(p.outcome) ? p.outcome : "other";
    bin.counts[outcome] += 1;
    bin.total += 1;
  }
  return { bins, step, start, end: start + bins.length * step, earlier, earliest, undated: features.length - dated.length };
}

function binLabel(bin, step) {
  const year = Math.floor(bin.index / 12);
  if (step === 3) return `Q${Math.floor((bin.index % 12) / 3) + 1} ${year}`;
  return `${MONTHS[bin.index % 12]} ${year}`;
}

function niceScale(max) {
  const stepSize = max <= 6 ? 1 : max <= 12 ? 2 : max <= 30 ? 5 : 10;
  const top = Math.max(stepSize * Math.ceil(max / stepSize), 4);
  const ticks = [];
  for (let t = 0; t <= top; t += stepSize) ticks.push(t);
  return { top, ticks };
}

// Fractional month position of an ISO date, for marker placement.
function datePosition(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCFullYear() * 12 + d.getUTCMonth() + (d.getUTCDate() - 1) / days;
}

function draw() {
  const width = root.querySelector(".chart-plot").clientWidth;
  if (!width) return;
  model = binModel(width);
  const { bins, step, start, end } = model;
  const p = palette();
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const band = plotWidth / bins.length;
  const colWidth = Math.max(1, Math.min(24, band - 2));
  const { top, ticks } = niceScale(Math.max(0, ...bins.map((b) => b.total)));
  const unit = PLOT_HEIGHT / top;
  const baseline = MARGIN.top + PLOT_HEIGHT;
  const x = (monthPos) => MARGIN.left + ((monthPos - start) / step) * band;

  const svg = el("svg", {
    width,
    height: MARGIN.top + PLOT_HEIGHT + MARGIN.bottom,
    tabindex: 0,
    role: "img",
    "aria-label": `Applications by ${step === 3 ? "quarter" : "month"} received, stacked by outcome. Use the left and right arrow keys to read each ${step === 3 ? "quarter" : "month"}; the table below has every number.`,
  });

  const hover = el("rect", { y: MARGIN.top, width: band, height: PLOT_HEIGHT, fill: p.surface2, visibility: "hidden" }, svg);

  for (const t of ticks) {
    const y = baseline - t * unit;
    el("line", { x1: MARGIN.left, x2: width - MARGIN.right, y1: y, y2: y, stroke: t ? p.gridline : p.muted, "stroke-width": 1, "shape-rendering": "crispEdges" }, svg);
    const label = el("text", { x: MARGIN.left - 8, y: y + 4, "text-anchor": "end", class: "chart-tick" }, svg);
    label.textContent = t;
  }

  bins.forEach((bin, i) => {
    if (bin.index % 12 !== 0) return;
    const label = el("text", { x: x(bin.index), y: baseline + 18, "text-anchor": "start", class: "chart-tick" }, svg);
    label.textContent = Math.floor(bin.index / 12);
    if (i) el("line", { x1: x(bin.index), x2: x(bin.index), y1: baseline, y2: baseline + 5, stroke: p.muted, "shape-rendering": "crispEdges" }, svg);
  });

  bins.forEach((bin, i) => {
    const cx = MARGIN.left + i * band + (band - colWidth) / 2;
    let y0 = baseline;
    const parts = GROUPS.map((g) => ({ g, n: g.outcomes.reduce((s, o) => s + bin.counts[o], 0) })).filter((s) => s.n);
    parts.forEach(({ g, n }, j) => {
      const h = n * unit;
      const gap = j > 0 ? 2 : 0; // surface gap between stacked segments
      const isTop = j === parts.length - 1;
      const attrs = { fill: p.outcome[g.outcomes[0]] };
      if (isTop) el("path", { ...attrs, d: roundedTop(cx, y0 - h, colWidth, h - gap, 4) }, svg);
      else el("rect", { ...attrs, x: cx, y: y0 - h, width: colWidth, height: h - gap }, svg);
      y0 -= h;
    });
  });

  // Reference lines for policy dates inside the axis; numbered labels
  // drop to a second row when they would collide.
  const shown = MARKERS.map((m, i) => ({ ...m, n: i + 1, pos: datePosition(m.date) })).filter((m) => m.pos >= start && m.pos < end);
  let lastX = -Infinity;
  let row = 0;
  for (const m of shown) {
    const mx = x(m.pos);
    row = mx - lastX < 18 ? 1 - row : 0;
    lastX = mx;
    const labelY = 12 + row * 14;
    el("line", { x1: mx, x2: mx, y1: labelY + 6, y2: baseline, stroke: p.secondary, "stroke-width": 1.5, "stroke-dasharray": "6 4" }, svg);
    const label = el("text", { x: mx, y: labelY + 2, "text-anchor": "middle", class: "chart-marker" }, svg);
    label.textContent = m.n;
    const title = el("title", {}, label);
    title.textContent = `${formatDate(m.date)}: ${m.text}`;
  }

  const plot = root.querySelector(".chart-plot");
  const box = root.querySelector(".chart-tooltip") ?? Object.assign(document.createElement("div"), { className: "chart-tooltip" });
  box.hidden = true;
  active = -1;
  plot.replaceChildren(svg, box);

  const show = (i) => {
    active = Math.max(0, Math.min(bins.length - 1, i));
    hover.setAttribute("x", MARGIN.left + active * band);
    hover.setAttribute("visibility", "visible");
    tooltip(active, MARGIN.left + (active + 0.5) * band, width);
  };
  const hide = () => {
    active = -1;
    hover.setAttribute("visibility", "hidden");
    root.querySelector(".chart-tooltip").hidden = true;
  };
  svg.addEventListener("pointermove", (e) => {
    const bx = e.clientX - svg.getBoundingClientRect().left - MARGIN.left;
    if (bx < 0 || bx >= plotWidth) return hide();
    show(Math.floor(bx / band));
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    const moves = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
    if (e.key === "Escape") return hide();
    if (!(e.key in moves)) return;
    e.preventDefault();
    const from = active < 0 ? bins.length - 1 : active;
    show(moves[e.key] === -Infinity ? 0 : moves[e.key] === Infinity ? bins.length - 1 : from + (active < 0 ? 0 : moves[e.key]));
  });

  renderMarkerList(shown);
  renderNotes();
  renderTable();
}

function tooltip(i, cx, width) {
  const { bins, step } = model;
  const bin = bins[i];
  const p = palette();
  const box = root.querySelector(".chart-tooltip");
  const head = document.createElement("div");
  head.className = "chart-tooltip-head";
  const total = document.createElement("strong");
  total.textContent = bin.total;
  head.append(total, ` ${bin.total === 1 ? "application" : "applications"}, ${binLabel(bin, step)}`);
  const rows = TABLE_OUTCOMES.filter((o) => bin.counts[o]).map((o) => {
    const row = document.createElement("div");
    row.className = "chart-tooltip-row";
    const key = document.createElement("span");
    key.className = "line-key";
    key.style.background = p.outcome[o];
    const value = document.createElement("strong");
    value.textContent = bin.counts[o];
    row.append(key, value, ` ${OUTCOME_LABEL[o] ?? o}`);
    return row;
  });
  box.replaceChildren(head, ...rows);
  box.hidden = false;
  const boxWidth = box.offsetWidth;
  const left = cx + 12 + boxWidth > width ? cx - 12 - boxWidth : cx + 12;
  box.style.left = `${Math.max(0, left)}px`;
  box.style.top = `${MARGIN.top}px`;
}

function renderMarkerList(shown) {
  const list = root.querySelector(".chart-markers");
  const items = shown.map((m) => {
    const li = document.createElement("li");
    const n = document.createElement("span");
    n.className = "marker-n";
    n.textContent = m.n;
    const time = document.createElement("time");
    time.dateTime = m.date;
    time.textContent = formatDate(m.date);
    li.append(n, time, ` ${m.text}`);
    return li;
  });
  const upcoming = MARKERS.filter((m) => datePosition(m.date) >= model.end);
  if (upcoming.length) {
    const li = document.createElement("li");
    li.className = "upcoming";
    li.textContent = `Still to come: ${upcoming.map((m) => `${formatDate(m.date)}, ${m.text.charAt(0).toLowerCase()}${m.text.slice(1)}`).join("; ")}.`;
    items.push(li);
  }
  list.replaceChildren(...items);
}

function renderNotes() {
  const { step, earlier, earliest, undated } = model;
  const unitName = step === 3 ? "quarter" : "month";
  document.getElementById("chart-heading").textContent = `Applications by ${unitName} received`;
  const notes = [`Each column counts the applications received in that ${unitName}, coloured by their outcome today; the page filters apply.`];
  if (earlier) notes.push(`${earlier} received before 2019 (the earliest on ${formatDate(earliest)}) ${earlier === 1 ? "is" : "are"} not shown.`);
  if (undated) notes.push(`${undated} with no received date ${undated === 1 ? "is" : "are"} not shown.`);
  root.querySelector(".chart-note").textContent = notes.join(" ");
}

function renderTable() {
  const { bins, step, earlier } = model;
  const used = TABLE_OUTCOMES.filter((o) => bins.some((b) => b.counts[o]));
  const table = root.querySelector(".chart-table");
  const head = document.createElement("tr");
  for (const name of [step === 3 ? "Quarter" : "Month", ...used.map((o) => OUTCOME_LABEL[o] ?? o), "Total"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = name;
    head.append(th);
  }
  const rows = bins.filter((b) => b.total).reverse().map((b) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = binLabel(b, step);
    tr.append(th);
    for (const v of [...used.map((o) => b.counts[o]), b.total]) {
      const td = document.createElement("td");
      td.textContent = v || "";
      tr.append(td);
    }
    return tr;
  });
  const caption = document.createElement("caption");
  caption.textContent = `${step === 3 ? "Quarters" : "Months"} with at least one application, newest first${earlier ? `; ${earlier} earlier not included` : ""}.`;
  const thead = document.createElement("thead");
  thead.append(head);
  const tbody = document.createElement("tbody");
  tbody.append(...rows);
  table.replaceChildren(caption, thead, tbody);
}

function renderLegend() {
  const p = palette();
  const legend = root.querySelector(".chart-legend");
  legend.replaceChildren(
    ...GROUPS.map((g) => {
      const li = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = p.outcome[g.outcomes[0]];
      li.append(swatch, g.label);
      return li;
    }),
  );
}

export function initChart(element) {
  root = element;
  renderLegend();
  let frame;
  new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }).observe(root.querySelector(".chart-plot"));
}

export function setChartData(shown) {
  features = shown;
  draw();
}

export function refreshChart() {
  renderLegend();
  draw();
}
