"""Point-in-polygon for GeoJSON polygons, standard library only.

Tagging tests an application's point against the urban-area boundaries in
the same WGS84 GeoJSON the site draws, so a point shown inside an area on
the map is always tagged as inside it. Planar tests in degrees are
adequate at this scale: boundary edges are tens of metres long, so the
curvature error is far below the precision of the application points.

The test is even-odd over every ring of the geometry. For a valid
(Multi)Polygon, whose parts do not overlap, that gives the right answer
whichever polygon each hole is grouped under, so it does not depend on how
the ArcGIS GeoJSON export orders and groups rings.
"""


def _rings(geometry: dict) -> list:
    if geometry["type"] == "Polygon":
        return list(geometry["coordinates"])
    if geometry["type"] == "MultiPolygon":
        return [ring for polygon in geometry["coordinates"] for ring in polygon]
    raise ValueError(f"unsupported geometry type {geometry['type']}")


def _ring_contains(ring: list, x: float, y: float) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def bbox(geometry: dict) -> tuple[float, float, float, float]:
    points = [pt for ring in _rings(geometry) for pt in ring]
    xs = [pt[0] for pt in points]
    ys = [pt[1] for pt in points]
    return min(xs), min(ys), max(xs), max(ys)


def contains(geometry: dict, x: float, y: float, box=None) -> bool:
    if box is not None:
        minx, miny, maxx, maxy = box
        if not (minx <= x <= maxx and miny <= y <= maxy):
            return False
    crossings = sum(_ring_contains(ring, x, y) for ring in _rings(geometry))
    return crossings % 2 == 1
