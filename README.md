# Dublin short-let planning applications

Planning applications for short-term letting in the four Dublin local
authorities, tagged by whether they fall inside a restricted area under
the Short-Term Letting and Tourism Act 2026, refreshed daily and
republished in open formats.

The restricted areas ("relevant built up areas", s.83A(7) of the Planning
and Development Act 2024, inserted by s.47 of the 2026 Act) are the CSO
2022 urban areas with a population of 20,000 or more. In Dublin these are
Dublin city and suburbs, Swords, Balbriggan, and Bray. Inside them,
short-letting a home that is not your principal residence needs
permission, and national policy is to refuse it. Outside them, existing
short lets have until 22 October 2028 to apply.

See [`docs/plan.md`](docs/plan.md) for the design, the phases, and the
open questions.

## Data

- `data/applications.geojson`: one point per application (WGS84)
- `data/applications.csv`: the same attributes as a table
- `data/sites.geojson`: site outlines (WGS84) for 92 of the 122
  applications, from NPAD's site layer, or for two appealed Fingal
  applications A Coimisiún Pleanála's case polygon (`source`); Fingal
  publishes no outlines to NPAD. Each outline contains its application's
  point
- `data/urban_areas.geojson`: CSO 2022 urban areas around Dublin
  (WGS84), with `restricted` and the Act's population figure
- `data/changelog.json`: one entry per refresh that changed anything,
  newest first: applications added, removed (with the reason, when
  review excluded them), and changed in outcome, council decision, appeal
  decision, appeal pending, or appeal status, with old and new values and the data
  commit's hash
- `data/history.json`: counts by outcome, inside and outside the
  restricted areas, recorded whenever they change (from 13 Dec 2026)
- `data/<name>.parquet`: GeoParquet 1.1 copies of the three GeoJSON
  layers, **in Irish Transverse Mercator (EPSG:2157), not WGS84**, so
  areas and distances come out in metres. The CRS is in the file's `geo`
  metadata, which GeoPandas, GDAL/QGIS, and DuckDB read
- `feed.xml`: an Atom feed of the changelog, one entry per application
  added, removed, or changed
- `data/review.csv`: the hand-review log, one row per application read,
  with an `include` or `exclude` decision and a note (required for
  exclusions)
- `data/dcc_lists/`: Dublin City Council's weekly planning lists as text,
  one file per area per week (from the week of 12 October 2026), with
  applicant fields removed
- `data/locations.csv`: points for applications that come from the DCC
  lists, which give no coordinates, with their precision (`address` or
  `street`) and source: `manual` (set by hand), `npad` (an NPAD
  application with the same Eircode), or `nominatim` (OpenStreetMap's
  geocoder). The fetch adds a row for each new point it finds

Each application carries:

- `source`: `npad`, or `dcc_weekly_list` for a Dublin City Council
  application received after NPAD's last DCC load (31 July 2026). These
  have no NPAD-only fields (site, NPAD appeal fields), and their
  point comes from `data/locations.csv`
- `stl_tier`: `explicit` (the description names short-term letting, a
  short let, Airbnb, or 21 nights, or DCC lists the application as
  `Retention (STL)`), `possible` (holiday lets, tourist
  accommodation, serviced, self-catering, or short-stay apartments), or
  `curated` (added by review though the classifier missed it)
- `reviewed`, `review_note`: whether a person has read the application,
  and any note they left. New matches arrive with `reviewed` false and are
  listed in the refresh log until someone adds a row to `review.csv`
- `retention`: the application seeks retention of something, which may be
  other works in the same application
- `council_outcome`, `appeal_outcome`, `outcome`: decisions normalised to
  pending, granted, refused, split, invalid, withdrawn, or other (appeals
  also dismissed or quashed, which leave the council decision standing).
  `outcome` is the decision that stands: the appeal's where it granted,
  refused, or split, and pending while an appeal is open
- `appeal_pending`: an appeal is lodged and undecided
- `link`: the council's page for the application. NPAD gives it for
  Fingal and South Dublin; for Dublin City Council it is built from the
  reference on the council's portal (`?ref=`), which redirects to the
  application. The portal asks each visitor to accept its terms
- `acp_case`, `acp_decision`, `acp_decision_date`, `acp_lodged_date`,
  `acp_link`: A Coimisiún Pleanála's own record of the appeal, joined on
  the case number in NPAD's `appeal_ref` (cases from 2016 on). Where the
  two disagree, ACP's decision is used: NPAD lags it, and in one case
  (WEB2664/24) recorded a split decision where ACP's case page says
  refused
- `urban_area`, `restricted`: the CSO urban area containing the
  application point, and whether the Act restricts it

Applicant names and addresses are not republished. Descriptions often
quote the planning notice, which opens with the applicant ("We, <name>,
intend to apply"); `scripts/redact.py` replaces that clause with
`[applicant]` for every application, person or company, since new
matches are published before review. The refresh warns about any
description that still opens "I," or "We,".

Counts are a floor: an application is found only if its description uses
the words. NPAD has no Dublin City Council applications before 2019 and
none received after July 2026; the DCC weekly lists cover the second gap
from the week of 12 October 2026. See
[the identification review](docs/identification-review.md).

## Pipeline

The fetch scripts use only the standard library; the GeoParquet export
needs pyarrow, pyproj, and shapely, and runs under uv. A GitHub Actions workflow runs them daily and
commits only when the data changes. The NPAD service times out on text
and authority filters, so the fetch lists every application in a Dublin
envelope (an indexed query), reads descriptions in id batches, and
classifies them locally (about a minute).

```sh
python3 scripts/fetch_boundaries.py
python3 scripts/fetch_dcc_lists.py   # weekly lists: run at least weekly
python3 scripts/fetch_dcc_lists.py --check-age   # fail if the archive is too old
python3 scripts/fetch_applications.py
python3 scripts/fetch_sites.py
uv run python scripts/export_geoparquet.py
python3 scripts/track_changes.py   # changelog and history, after a fetch
python3 scripts/build_feed.py
uv run pytest
```

To review a new match, or correct a classification, add a row to
`data/review.csv`. The review so far excludes hostels, guesthouses,
student and emergency accommodation, uses ancillary to an institution,
and conversions from short-stay back to long-term residential use; see
the notes in the file. The fetch finds a point for each DCC list
application that matches and records it in `data/locations.csv`. Check new
rows with the source `nominatim`, and correct a wrong point by editing its
row and setting the source to `manual`. An application with no point is
held back, with a warning.

## Site

`index.html` is a static page: MapLibre GL from unpkg, D3 from jsDelivr
(through an import map), OpenFreeMap basemaps, and ES modules in `js/`.
It reads the files in `data/` directly, so serve the repository root over
HTTP (the browser will not fetch them from `file://`):

```sh
uv run python -m http.server 8000
```

then open <http://localhost:8000/>. The filter bar applies to the map,
the charts, and the table; the key figures in the header are for every
application. Below the map are the monthly chart (`js/chart.js`), and the
refusal share and decision times (`js/stats.js`); each has a table of its
numbers. `?embed` shows the map alone, for iframes.

The styles are Tailwind CSS. `css/input.css` holds the colour tokens and
components; `css/site.css` is compiled from it and committed, so serving
the site needs no build step. After a change to `css/input.css`,
`index.html`, or the scripts in `js/`, rebuild it:

```sh
npm install
npm run build    # or npm run watch
npm run lint
```

CI fails if `css/site.css` is out of date.

`.github/workflows/pages.yml` publishes the site to GitHub Pages at
<https://urschrei.github.io/dublin_short_lets/> after each push that
changes it and after each data refresh. It copies only the files that the
page loads or links to: add a new file to its list.

## Sources and licences

- Irish Planning Applications (National Planning Application Database),
  Department of Housing, Local Government and Heritage, CC BY 4.0
- CSO Urban Areas - National Statistical Boundaries - 2022 - Ungeneralised,
  Central Statistics Office and Tailte Eireann, CC BY 4.0
- Cases 2016 onwards, A Coimisiún Pleanála, CC BY 4.0
- Weekly planning lists, Dublin City Council (no licence stated)
- OpenStreetMap, via the Nominatim geocoder, ODbL (points in
  `data/locations.csv` with the source `nominatim`)
- Short-Term Letting and Tourism Act 2026 (No. 40 of 2026)
