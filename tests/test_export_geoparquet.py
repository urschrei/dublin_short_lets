import json

import numpy as np
import pytest

pa = pytest.importorskip("pyarrow")
shapely = pytest.importorskip("shapely")

from export_geoparquet import to_table

COLLECTION = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [-8.0, 53.5]},
            "properties": {
                "application_number": "WEB1/26",
                "restricted": True,
                "link": None,
            },
        },
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [-6.1, 53.4]},
            "properties": {
                "application_number": "F26A/1",
                "restricted": False,
                "link": None,
            },
        },
    ],
}


def test_geo_metadata_and_itm():
    table = to_table(COLLECTION)
    geo = json.loads(table.schema.metadata[b"geo"])
    column = geo["columns"]["geometry"]
    assert column["crs"]["id"] == {"authority": "EPSG", "code": 2157}
    assert column["geometry_types"] == ["Point"]
    point = shapely.from_wkb(table.column("geometry")[0].as_py())
    # ITM's natural origin (53.5 N, 8 W) has false coordinates E 600,000,
    # N 750,000 by definition.
    assert point.x == pytest.approx(600000, abs=0.01)
    assert point.y == pytest.approx(750000, abs=0.01)


def test_coordinates_are_rounded_to_centimetres():
    table = to_table(COLLECTION)
    coords = shapely.get_coordinates(
        shapely.from_wkb(table.column("geometry").to_pylist())
    )
    assert (coords == np.round(coords, 2)).all()
    # Unrounded, PROJ gives E 726349.26177..., N 740554.65814...
    assert tuple(coords[1]) == (726349.26, 740554.66)


def test_all_null_column_is_string():
    assert table_type(to_table(COLLECTION), "link") == pa.string()


def table_type(table, name):
    return table.schema.field(name).type
