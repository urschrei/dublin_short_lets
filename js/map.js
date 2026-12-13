// MapLibre map: urban areas (restricted ones tinted), application points
// coloured by outcome with retention as a dark ring, site outlines when
// zoomed in, and popups.

import { AUTHORITY_LABEL, areaLabel, escapeHtml, formatDate } from "./format.js";
import { OUTCOMES, OUTCOME_LABEL, palette } from "./theme.js";

// Covers the four Dublin authorities, Balbriggan to Brittas.
const DUBLIN_BOUNDS = [
  [-6.48, 53.2],
  [-6.02, 53.63],
];

let map;
let popup;
let applications = { type: "FeatureCollection", features: [] };
// Rendered features do not reliably keep null or nested property values,
// so popups read the original feature, looked up by key.
let byKey = new Map();

export function applicationKey(props) {
  return `${props.authority} ${props.application_number}`;
}
let areas = { type: "FeatureCollection", features: [] };
let allSites = [];
let sites = { type: "FeatureCollection", features: [] };
const SITE_MIN_ZOOM = 14;

// Area outlines go under the basemap's labels so place names stay
// readable; the points go above them.
function firstSymbolLayerId() {
  return map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
}

// Road shields and one-way arrows say nothing about short lets.
function hideBasemapClutter() {
  for (const layer of map.getStyle().layers) {
    if (/shield|oneway/.test(layer.id)) map.setLayoutProperty(layer.id, "visibility", "none");
  }
}

function outcomeColour(p) {
  return ["match", ["get", "outcome"], ...OUTCOMES.flatMap((o) => [o.id, p.outcome[o.id]]), p.outcome.other];
}

function addLayers() {
  const p = palette();
  const beforeLabels = firstSymbolLayerId();
  hideBasemapClutter();
  const restricted = ["==", ["get", "restricted"], true];

  map.addSource("areas", { type: "geojson", data: areas });
  // Every area gets a fill so it can be clicked; only restricted ones show.
  map.addLayer(
    {
      id: "areas-fill",
      type: "fill",
      source: "areas",
      paint: {
        "fill-color": ["case", restricted, p.restricted, p.muted],
        "fill-opacity": ["case", restricted, 0.12, 0.01],
      },
    },
    beforeLabels,
  );
  map.addLayer(
    {
      id: "areas-restricted-line",
      type: "line",
      source: "areas",
      filter: restricted,
      paint: { "line-color": p.restricted, "line-width": 1.6 },
    },
    beforeLabels,
  );
  map.addLayer(
    {
      id: "areas-other-line",
      type: "line",
      source: "areas",
      filter: ["!", restricted],
      paint: { "line-color": p.muted, "line-width": 1, "line-dasharray": [2, 2] },
    },
    beforeLabels,
  );

  // Site outlines from NPAD (or ACP's case polygon) once streets are legible.
  map.addSource("sites", { type: "geojson", data: sites });
  map.addLayer({
    id: "sites-fill",
    type: "fill",
    source: "sites",
    minzoom: SITE_MIN_ZOOM,
    paint: { "fill-color": outcomeColour(p), "fill-opacity": 0.15 },
  });
  map.addLayer({
    id: "sites-line",
    type: "line",
    source: "sites",
    minzoom: SITE_MIN_ZOOM,
    paint: { "line-color": outcomeColour(p), "line-width": 1.5 },
  });

  map.addSource("applications", { type: "geojson", data: applications });
  const retention = ["==", ["get", "retention"], true];
  map.addLayer({
    id: "applications",
    type: "circle",
    source: "applications",
    paint: {
      "circle-color": outcomeColour(p),
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 13, 6, 17, 6.5],
      "circle-stroke-color": ["case", retention, p.text, p.surface],
      "circle-stroke-width": ["case", retention, 2, 1],
    },
  });
}

function badge(colour, text) {
  const dot = colour ? `<span class="swatch" style="background:${colour}"></span>` : "";
  return `<span class="badge">${dot}${escapeHtml(text)}</span>`;
}

function applicationPopup(props) {
  const p = palette();
  const label = (o) => OUTCOME_LABEL[o] ?? o;
  let outcome = label(props.outcome);
  if (props.appeal_pending) outcome = `Under appeal (council: ${label(props.council_outcome)})`;
  else if (["granted", "refused", "split"].includes(props.appeal_outcome)) {
    outcome =
      props.appeal_outcome === props.council_outcome
        ? `${outcome}, upheld on appeal`
        : `${outcome} on appeal (council: ${label(props.council_outcome)})`;
  }
  const dates = [
    ["Received", props.received_date],
    ["Decided", props.decision_date],
    ["Appealed", props.acp_lodged_date],
    ["Appeal decided", props.acp_decision_date ?? props.appeal_decision_date],
    ["Withdrawn", props.withdrawn_date],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(formatDate(value))}</dd>`)
    .join("");
  const links = [
    [props.link, "Council planning file"],
    [props.acp_link, `Appeal case ${props.acp_case}`],
  ]
    .filter(([href]) => /^https?:\/\//.test(href ?? ""))
    .map(([href, text]) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`);
  const link = links.length ? `<p class="flex flex-wrap gap-x-3">${links.join("")}</p>` : "";
  const note = props.review_note ? `<p class="review-note">Review note: ${escapeHtml(props.review_note)}</p>` : "";
  return `<div class="popup">
    <p class="popup-title">${escapeHtml(props.application_number)}, ${escapeHtml(AUTHORITY_LABEL[props.authority])}</p>
    <p class="popup-address">${escapeHtml(props.address)}</p>
    <div class="badges">
      ${badge(p.outcome[props.outcome], outcome)}
      ${props.retention ? badge(null, "Retention") : ""}
      ${badge(props.restricted ? p.restricted : null, areaLabel(props))}
      ${badge(null, props.stl_tier === "explicit" ? "Names short-term letting" : "Possible short let")}
    </div>
    <dl class="popup-dates">${dates}</dl>
    <details><summary>Development description</summary><p class="description">${escapeHtml(props.description)}</p></details>
    ${note}${link}
  </div>`;
}

function areaPopup(props) {
  const status = props.restricted
    ? `Restricted under the Short-Term Letting and Tourism Act 2026 (population ${Number(props.act_population).toLocaleString("en-IE")}).`
    : "Not a restricted area: under 20,000 people.";
  return `<div class="popup"><p class="popup-title">${escapeHtml(props.urban_area_name)}</p><p>${status}</p></div>`;
}

function showPopup(lngLat, html) {
  popup?.remove();
  popup = new maplibregl.Popup({ maxWidth: "360px" }).setLngLat(lngLat).setHTML(html).addTo(map);
}

export function initMap() {
  const embed = document.body.classList.contains("embed");
  map = new maplibregl.Map({
    container: "map",
    style: palette().basemap,
    bounds: DUBLIN_BOUNDS,
    fitBoundsOptions: { padding: embed ? 10 : 20 },
    attributionControl: { compact: false },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.on("load", addLayers);

  // One handler, so a point inside an area opens the point, not the area.
  map.on("click", (e) => {
    const [app] = map.queryRenderedFeatures(e.point, { layers: ["applications", "sites-fill"] });
    const feature = app && byKey.get(applicationKey(app.properties));
    if (feature) {
      showPopup(feature.geometry.coordinates, applicationPopup(feature.properties));
      return;
    }
    const [area] = map.queryRenderedFeatures(e.point, { layers: ["areas-fill"] });
    if (area) showPopup(e.lngLat, areaPopup(area.properties));
  });
  map.on("mouseenter", "applications", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "applications", () => (map.getCanvas().style.cursor = ""));
  map.on("mouseenter", "sites-fill", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "sites-fill", () => (map.getCanvas().style.cursor = ""));
}

export function setAreas(collection) {
  areas = collection;
  map.getSource("areas")?.setData(areas);
}

// Outlines follow the filters: only shown applications keep theirs.
function filterSites() {
  sites = { type: "FeatureCollection", features: allSites.filter((f) => byKey.has(applicationKey(f.properties))) };
  map.getSource("sites")?.setData(sites);
}

export function setSites(collection) {
  allSites = collection.features;
  filterSites();
}

export function setApplications(collection) {
  applications = collection;
  byKey = new Map(collection.features.map((f) => [applicationKey(f.properties), f]));
  map.getSource("applications")?.setData(applications);
  filterSites();
}

export function focusApplication(feature) {
  map.flyTo({ center: feature.geometry.coordinates, zoom: Math.max(map.getZoom(), 15) });
  showPopup(feature.geometry.coordinates, applicationPopup(feature.properties));
}

// After a theme change: swap the basemap and add the data layers again.
export function refreshMapStyle() {
  popup?.remove();
  map.setStyle(palette().basemap);
  map.once("styledata", () => {
    if (!map.getSource("applications")) addLayers();
  });
}
