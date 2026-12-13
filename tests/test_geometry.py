from geometry import bbox, contains

SQUARE = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
HOLE = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
ISLAND = [[20, 0], [30, 0], [30, 10], [20, 10], [20, 0]]


def test_polygon_with_hole():
    poly = {"type": "Polygon", "coordinates": [SQUARE, HOLE]}
    assert contains(poly, 1, 1)
    assert not contains(poly, 5, 5)
    assert not contains(poly, 11, 5)


def test_multipolygon():
    multi = {"type": "MultiPolygon", "coordinates": [[SQUARE, HOLE], [ISLAND]]}
    assert contains(multi, 25, 5)
    assert not contains(multi, 5, 5)
    assert not contains(multi, 15, 5)


def test_hole_grouped_under_other_polygon():
    # Even-odd over all rings: the answer must not depend on grouping.
    multi = {"type": "MultiPolygon", "coordinates": [[SQUARE], [ISLAND, HOLE]]}
    assert not contains(multi, 5, 5)
    assert contains(multi, 1, 1)


def test_bbox_prefilter():
    poly = {"type": "Polygon", "coordinates": [SQUARE]}
    box = bbox(poly)
    assert box == (0, 0, 10, 10)
    assert not contains(poly, 50, 50, box)
    assert contains(poly, 5, 5, box)
