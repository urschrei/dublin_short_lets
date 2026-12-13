// Sortable table of the applications matching the filters. A row click (or
// Enter on a focused row) selects the application on the map.

import { AUTHORITY_LABEL, areaLabel, escapeHtml, formatDate } from "./format.js";
import { OUTCOMES, OUTCOME_LABEL, palette } from "./theme.js";

const COLUMNS = [
  { key: "received_date", label: "Received", nowrap: true, value: (p) => p.received_date ?? "" },
  { key: "application_number", label: "Application", id: true, value: (p) => p.application_number },
  { key: "authority", label: "Council", value: (p) => AUTHORITY_LABEL[p.authority] },
  { key: "address", label: "Address", value: (p) => p.address ?? "" },
  { key: "area", label: "Area", value: (p) => areaLabel(p) },
  { key: "retention", label: "Retention", value: (p) => (p.retention ? "Yes" : "") },
  {
    key: "outcome",
    label: "Outcome",
    value: (p) => {
      const label = OUTCOME_LABEL[p.outcome] ?? p.outcome;
      if (p.appeal_pending) return `${label} (under appeal)`;
      return ["granted", "refused", "split"].includes(p.appeal_outcome) ? `${label} (on appeal)` : label;
    },
    // Sort in the key's order (pending first), not alphabetically.
    sortValue: (p) => String(OUTCOMES.findIndex((o) => o.id === p.outcome)).padStart(2, "0"),
  },
];

let sort = { key: "received_date", dir: -1 };
let rows = [];
let onSelect = () => {};

function cell(column, props) {
  const value = column.value(props);
  if (column.key === "received_date") return escapeHtml(formatDate(value));
  if (column.key === "outcome") {
    const colour = palette().outcome[props.outcome];
    return `<span class="inline-flex items-baseline gap-1.5"><span class="swatch" style="background:${colour}"></span>${escapeHtml(value)}</span>`;
  }
  return escapeHtml(value);
}

function render() {
  const column = COLUMNS.find((c) => c.key === sort.key);
  const sortKey = column.sortValue ?? column.value;
  const sorted = [...rows].sort(
    (a, b) => sort.dir * String(sortKey(a.properties)).localeCompare(String(sortKey(b.properties))),
  );
  const head = COLUMNS.map((c) => {
    const state = c.key === sort.key ? (sort.dir > 0 ? "ascending" : "descending") : "none";
    return `<th aria-sort="${state}"><button type="button" data-key="${c.key}">${c.label}</button></th>`;
  }).join("");
  const body = sorted
    .map(
      (f, i) =>
        `<tr tabindex="0" data-index="${i}">${COLUMNS.map(
          (c) => `<td${c.id ? ' class="id"' : c.nowrap ? ' class="whitespace-nowrap"' : ""}>${cell(c, f.properties)}</td>`,
        ).join("")}</tr>`,
    )
    .join("");
  const table = document.getElementById("applications-table");
  table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  table.querySelectorAll("th button").forEach((button) =>
    button.addEventListener("click", () => {
      const key = button.dataset.key;
      sort = { key, dir: sort.key === key ? -sort.dir : 1 };
      render();
    }),
  );
  table.querySelectorAll("tbody tr").forEach((tr) => {
    const select = () => onSelect(sorted[Number(tr.dataset.index)]);
    tr.addEventListener("click", select);
    tr.addEventListener("keydown", (e) => {
      if (e.key === "Enter") select();
    });
  });
}

export function initTable(handler) {
  onSelect = handler;
}

export function setTableRows(features) {
  rows = features;
  render();
}

// Outcome swatches read theme colours, so a theme change re-renders.
export function refreshTable() {
  render();
}
