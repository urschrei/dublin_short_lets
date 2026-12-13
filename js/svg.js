// Small SVG helpers shared by the charts.

export const SVG = "http://www.w3.org/2000/svg";

export function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

// A bar with 4px rounded corners on its data end only: the top of a
// column, or the right end of a horizontal bar.
export function roundedTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function roundedRight(x, y, w, h, r) {
  r = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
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
