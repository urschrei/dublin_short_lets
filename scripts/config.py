"""Shared constants: sources, scope, and the Act's table of built up areas."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

# Department of Housing, Local Government and Heritage: Irish Planning
# Applications (National Planning Application Database), CC BY 4.0.
NPAD_POINTS = (
    "https://services.arcgis.com/NzlPQPKn5QF9v2US/ArcGIS/rest/services/"
    "IrishPlanningApplications/FeatureServer/0"
)
# Layer 1 of the same service: site outlines, matched on application number.
NPAD_SITES = NPAD_POINTS[:-1] + "1"

# Tailte Eireann / CSO: CSO Urban Areas - National Statistical Boundaries -
# 2022 - Ungeneralised, CC BY 4.0. ArcGIS item 8e526e870da5496994fb3cf2f98a02c2,
# created 16 June 2023: the map the Act cites.
URBAN_AREAS = (
    "https://services-eu1.arcgis.com/BuS9rtTsYEV5C0xh/arcgis/rest/services/"
    "Urban_Areas_National_Statistical_Boundaries_2022_Ungeneralised_View/"
    "FeatureServer/0"
)
# The boundary data must be the edition published on 16 June 2023. The
# layer's dataLastEditDate was 2023-06-12; a later date means the
# boundaries were edited and must be checked against the Act before use.
URBAN_AREAS_DATA_EDIT_CUTOFF_MS = 1686873600000  # 2023-06-16T00:00:00Z

# Where the site will be published (GitHub Pages), for the feed.
SITE_URL = "https://urschrei.github.io/dublin_short_lets/"

# A Coimisiún Pleanála: planning cases from 2016 onwards (site polygons and
# case decisions), keyed by the six-digit case number. Fresher than NPAD's
# copy of appeal decisions.
ACP_CASES = (
    "https://services-eu1.arcgis.com/o56BSnENmD5mYs3j/arcgis/rest/services/"
    "Cases_2016_Onwards/FeatureServer/3"
)
# Dublin City Council's weekly lists of applications, decisions and appeals:
# one Word file per electoral area per week, for the last eight weeks only.
# NPAD has no DCC records loaded after 31 July 2026.
DCC_WEEKLY_LISTS = (
    "https://www.dublincity.ie/planning-and-land-use/find-planning-application/"
    "weeks-planning-applications-and-decisions"
)
DCC_LISTS = DATA / "dcc_lists"
# DCC's Agile Applications portal. NPAD gives no LinkAppDetails for DCC.
# The portal redirects a reference to the application's page; it refuses
# requests that do not come from a browser, so links cannot be checked here.
DCC_PORTAL = "https://planning.agileapplications.ie/dublincity/application-details/"

# ACP's names for the four authorities, which differ from NPAD's.
ACP_AUTHORITIES = {
    "Dublin City Council": "DCC",
    "Dun Laoghaire-Rathdown County Council": "DLR",
    "Fingal County Council": "Fingal",
    "South Dublin County Council": "SDCC",
}
# Short display names, as the site shows them.
AUTHORITY_NAMES = {
    "DCC": "Dublin City",
    "DLR": "Dún Laoghaire-Rathdown",
    "Fingal": "Fingal",
    "SDCC": "South Dublin",
}

# Scope: the four Dublin local authorities, as NPAD names them.
AUTHORITIES = {
    "Dublin City Council": "DCC",
    "Dun Laoghaire Rathdown County Council": "DLR",
    "Fingal County Council": "Fingal",
    "South Dublin County Council": "SDCC",
}

# WGS84 envelope enclosing all four authorities, with a margin. NPAD is
# selected by this envelope (an indexed query) and then filtered to the
# authorities above; urban areas intersecting it are published as context.
DUBLIN_BBOX = (-6.60, 53.15, -5.95, 53.66)

# Short-Term Letting and Tourism Act 2026 (No. 40 of 2026), s.47 inserting
# s.83A(7) into the Planning and Development Act 2024: the built up areas
# with a population of 20,000 or more (column 2) and that population
# (column 3). Names match URBAN_AREA_NAME in the boundary layer.
RELEVANT_BUILT_UP_AREAS = {
    "Carlow": 27351,
    "Ennis": 27923,
    "Cork city and suburbs": 222526,
    "Letterkenny": 22549,
    "Dublin city and suburbs": 1263219,
    "Swords": 40776,
    "Balbriggan": 24322,
    "Galway city and suburbs": 85910,
    "Tralee": 26079,
    "Naas": 26180,
    "Newbridge": 24366,
    "Celbridge": 20601,
    "Kilkenny": 27184,
    "Portlaoise": 23494,
    "Limerick city and suburbs": 102287,
    "Drogheda": 44135,
    "Dundalk": 43112,
    "Navan": 33886,
    "Sligo": 20608,
    "Waterford city and suburbs": 60079,
    "Athlone": 22869,
    "Mullingar": 22667,
    "Wexford": 21524,
    "Bray": 33512,
    "Greystones-Delgany": 22009,
}

# Policy dates, for charts and the README.
RELEVANT_DATE = "2026-10-23"  # s.83A(7): start of the 24-month window
REGISTER_OPENS = "2026-12-02"  # Failte Ireland register opens
REGISTER_DEADLINE = "2027-02-01"  # existing hosts must be registered
WINDOW_ENDS = "2028-10-22"  # end of the 24-month relevant period
