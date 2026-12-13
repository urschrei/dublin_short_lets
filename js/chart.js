// Applications by month received, stacked by outcome, with policy dates
// marked. Follows the page filters. A table view carries every number, so
// the tooltip never gates a value.

import * as d3 from "d3";
import { formatDate } from "./format.js";
import { fillTable, roundedTop } from "./svg.js";
import { OUTCOME_LABEL, palette } from "./theme.js";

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

const MARGIN = { top: 34, right: 10, bottom: 26, left: 32 };
const PLOT_HEIGHT = 220;
const MIN_BAND = 6; // narrower monthly columns switch the chart to quarters
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

let root;
let features = [];
let model;
let active = -1;

const monthIndex = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

function binModel(width) {
  const today = new Date();
  const todayIndex = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const dated = features.map((f) => f.properties).filter((p) => p.received_date);
  const latest = Math.max(todayIndex, ...dated.map((p) => monthIndex(p.received_date)));
  const first = monthIndex(START);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const step = plotWidth / (latest - first + 1) < MIN_BAND ? 3 : 1;
  const start = first - (first % step);
  const bins = d3.range(start, latest + 1, step).map((index) => ({
    index,
    counts: Object.fromEntries(TABLE_OUTCOMES.map((o) => [o, 0])),
    total: 0,
  }));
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

// Fractional month position of an ISO date, for marker placement.
function datePosition(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCFullYear() * 12 + d.getUTCMonth() + (d.getUTCDate() - 1) / days;
}

function draw() {
  const plot = root.querySelector(".chart-plot");
  const width = plot.clientWidth;
  if (!width) return;
  model = binModel(width);
  const { bins, step, start, end } = model;
  const p = palette();
  const baseline = MARGIN.top + PLOT_HEIGHT;
  const x = d3.scaleLinear().domain([start, end]).range([MARGIN.left, width - MARGIN.right]);
  const band = x(start + step) - x(start);
  const colWidth = Math.max(1, Math.min(24, band - 2));
  const y = d3
    .scaleLinear()
    .domain([0, Math.max(4, d3.max(bins, (b) => b.total) ?? 0)])
    .nice()
    .range([baseline, MARGIN.top]);
  const ticks = y.ticks(5).filter(Number.isInteger);
  const unitName = step === 3 ? "quarter" : "month";

  const svg = d3
    .create("svg")
    .attr("width", width)
    .attr("height", baseline + MARGIN.bottom)
    .attr("tabindex", 0)
    .attr("role", "img")
    .attr(
      "aria-label",
      `Applications by ${unitName} received, stacked by outcome. Use the left and right arrow keys to read each ${unitName}; the table below has every number.`,
    );

  const hover = svg
    .append("rect")
    .attr("y", MARGIN.top)
    .attr("width", band)
    .attr("height", PLOT_HEIGHT)
    .attr("fill", p.surface2)
    .attr("visibility", "hidden");

  svg
    .append("g")
    .attr("shape-rendering", "crispEdges")
    .selectAll("line")
    .data(ticks)
    .join("line")
    .attr("x1", MARGIN.left)
    .attr("x2", width - MARGIN.right)
    .attr("y1", (t) => y(t))
    .attr("y2", (t) => y(t))
    .attr("stroke", (t) => (t ? p.gridline : p.muted));
  svg
    .append("g")
    .selectAll("text")
    .data(ticks)
    .join("text")
    .attr("class", "chart-tick")
    .attr("x", MARGIN.left - 8)
    .attr("y", (t) => y(t) + 4)
    .attr("text-anchor", "end")
    .text((t) => t);

  // Year labels at each January, with a tick between years.
  const januaries = bins.filter((b) => b.index % 12 === 0);
  svg
    .append("g")
    .selectAll("text")
    .data(januaries)
    .join("text")
    .attr("class", "chart-tick")
    .attr("x", (b) => x(b.index))
    .attr("y", baseline + 18)
    .text((b) => Math.floor(b.index / 12));
  svg
    .append("g")
    .attr("shape-rendering", "crispEdges")
    .selectAll("line")
    .data(januaries.filter((b) => b.index !== start))
    .join("line")
    .attr("x1", (b) => x(b.index))
    .attr("x2", (b) => x(b.index))
    .attr("y1", baseline)
    .attr("y2", baseline + 5)
    .attr("stroke", p.muted);

  // Stacked columns. Each segment above the first leaves a 2px surface gap
  // under it; the top segment of a column has a rounded end.
  const series = d3
    .stack()
    .keys(GROUPS.map((g) => g.id))
    .value((bin, key) => GROUPS.find((g) => g.id === key).outcomes.reduce((s, o) => s + bin.counts[o], 0))(bins);
  const segments = series.flatMap((s) =>
    s
      .map((d, i) => ({ key: s.key, i, y0: d[0], y1: d[1] }))
      .filter((d) => d.y1 > d.y0),
  );
  const tops = new Map();
  for (const s of segments) tops.set(s.i, s);
  svg
    .append("g")
    .selectAll("path")
    .data(segments)
    .join("path")
    .attr("fill", (d) => p.outcome[GROUPS.find((g) => g.id === d.key).outcomes[0]])
    .attr("d", (d) => {
      const cx = x(bins[d.i].index) + (band - colWidth) / 2;
      const gap = d.y0 > 0 ? 2 : 0;
      const h = y(d.y0) - y(d.y1) - gap;
      return roundedTop(cx, y(d.y1), colWidth, Math.max(0, h), tops.get(d.i) === d ? 4 : 0);
    });

  // Reference lines for policy dates inside the axis; numbered labels drop
  // to a second row when they would collide.
  const shown = MARKERS.map((m, i) => ({ ...m, n: i + 1, pos: datePosition(m.date) })).filter(
    (m) => m.pos >= start && m.pos < end,
  );
  let lastX = -Infinity;
  let row = 0;
  for (const m of shown) {
    m.x = x(m.pos);
    row = m.x - lastX < 18 ? 1 - row : 0;
    lastX = m.x;
    m.labelY = 12 + row * 14;
  }
  const markers = svg.append("g").selectAll("g").data(shown).join("g");
  markers
    .append("line")
    .attr("x1", (m) => m.x)
    .attr("x2", (m) => m.x)
    .attr("y1", (m) => m.labelY + 6)
    .attr("y2", baseline)
    .attr("stroke", p.secondary)
    .attr("stroke-width", 1.5)
    .attr("stroke-dasharray", "6 4");
  markers
    .append("text")
    .attr("class", "chart-marker")
    .attr("x", (m) => m.x)
    .attr("y", (m) => m.labelY + 2)
    .attr("text-anchor", "middle")
    .text((m) => m.n)
    .append("title")
    .text((m) => `${formatDate(m.date)}: ${m.text}`);

  const box = root.querySelector(".chart-tooltip") ?? Object.assign(document.createElement("div"), { className: "chart-tooltip" });
  box.hidden = true;
  active = -1;
  plot.replaceChildren(svg.node(), box);

  const show = (i) => {
    active = Math.max(0, Math.min(bins.length - 1, i));
    hover.attr("x", x(bins[active].index)).attr("visibility", "visible");
    tooltip(active, x(bins[active].index) + band / 2, width);
  };
  const hide = () => {
    active = -1;
    hover.attr("visibility", "hidden");
    box.hidden = true;
  };
  svg.on("pointermove", (e) => {
    const [px] = d3.pointer(e);
    if (px < MARGIN.left || px >= width - MARGIN.right) return hide();
    show(Math.floor((x.invert(px) - start) / step));
  });
  svg.on("pointerleave", hide);
  svg.on("blur", hide);
  svg.on("keydown", (e) => {
    if (e.key === "Escape") return hide();
    const moves = { ArrowLeft: -1, ArrowRight: 1 };
    if (e.key === "Home") show(0);
    else if (e.key === "End") show(bins.length - 1);
    else if (e.key in moves) show(active < 0 ? bins.length - 1 : active + moves[e.key]);
    else return;
    e.preventDefault();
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
    key.className = "swatch line";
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
  const items = shown.map((m) => {
    const li = document.createElement("li");
    const n = document.createElement("span");
    n.className = "marker-n";
    n.textContent = m.n;
    const time = document.createElement("time");
    time.dateTime = m.date;
    time.textContent = formatDate(m.date);
    const text = document.createElement("span");
    text.textContent = m.text;
    li.append(n, time, text);
    return li;
  });
  const upcoming = MARKERS.filter((m) => datePosition(m.date) >= model.end);
  if (upcoming.length) {
    const li = document.createElement("li");
    li.className = "upcoming";
    li.textContent = `Still to come: ${upcoming.map((m) => `${formatDate(m.date)}, ${m.text.charAt(0).toLowerCase()}${m.text.slice(1)}`).join("; ")}.`;
    items.push(li);
  }
  root.querySelector(".chart-markers").replaceChildren(...items);
}

function renderNotes() {
  const { step, earlier, earliest, undated } = model;
  const unitName = step === 3 ? "quarter" : "month";
  document.getElementById("chart-heading").textContent = `Applications by ${unitName} received`;
  const notes = [`Each column counts the applications received in that ${unitName}, coloured by their outcome today.`];
  if (earlier) notes.push(`${earlier} received before 2019 (the earliest on ${formatDate(earliest)}) ${earlier === 1 ? "is" : "are"} not shown.`);
  if (undated) notes.push(`${undated} with no received date ${undated === 1 ? "is" : "are"} not shown.`);
  root.querySelector(".chart-note").textContent = notes.join(" ");
}

function renderTable() {
  const { bins, step, earlier } = model;
  const used = TABLE_OUTCOMES.filter((o) => bins.some((b) => b.counts[o]));
  fillTable(
    root.querySelector(".chart-table"),
    `${step === 3 ? "Quarters" : "Months"} with at least one application, newest first${earlier ? `; ${earlier} earlier not included` : ""}.`,
    [step === 3 ? "Quarter" : "Month", ...used.map((o) => OUTCOME_LABEL[o] ?? o), "Total"],
    bins
      .filter((b) => b.total)
      .reverse()
      .map((b) => [binLabel(b, step), ...used.map((o) => b.counts[o] || ""), b.total]),
  );
}

function renderLegend() {
  const p = palette();
  root.querySelector(".chart-legend").replaceChildren(
    ...GROUPS.map((g) => {
      const li = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.className = "swatch bar";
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
