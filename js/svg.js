// Helpers shared by the charts.

// A column with rounded corners on its data end (the top) only.
export function roundedTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// A table from a header row and body rows; cells are set as text.
export function fillTable(table, captionText, head, rows) {
  const caption = document.createElement("caption");
  caption.textContent = captionText;
  const thead = document.createElement("thead");
  const tr = document.createElement("tr");
  for (const name of head) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = name;
    tr.append(th);
  }
  thead.append(tr);
  const tbody = document.createElement("tbody");
  for (const row of rows) {
    const r = document.createElement("tr");
    row.forEach((value, i) => {
      const cell = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) cell.scope = "row";
      cell.textContent = value ?? "";
      r.append(cell);
    });
    tbody.append(r);
  }
  table.replaceChildren(caption, thead, tbody);
}
