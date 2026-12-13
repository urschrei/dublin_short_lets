"""Minimal standard-library client for ArcGIS feature-service queries.

The national planning-applications service times out (HTTP 504) on
attribute filters that cannot use an index, such as a LIKE over the
description or an equality on the planning authority. Object-id and
spatial-envelope queries are indexed and return in about a second, so the
fetch scripts select by envelope, list the matching object ids, and fetch
the records in id batches. Selecting by id rather than by result offset
also keeps a run consistent if the service is reloaded while it pages.
"""

import json
import time
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = "dublin-short-lets/0.1 (open data republication)"
BATCH_SIZE = 1000


class ArcGISError(RuntimeError):
    pass


def query(url: str, params: dict, *, retries: int = 5, timeout: int = 120) -> dict:
    """POST a query and return the decoded JSON body, retrying on failure.

    ArcGIS reports some errors as HTTP 200 with an ``error`` member, and
    gateway timeouts arrive with an empty body; both are retried with
    exponential backoff.
    """
    data = urllib.parse.urlencode({"f": "json", **params}).encode()
    request = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_error = exc
        else:
            if "error" not in body:
                return body
            last_error = ArcGISError(body["error"])
        if attempt < retries - 1:
            time.sleep(2**attempt)
    raise ArcGISError(f"{url}: failed after {retries} attempts: {last_error}")


def object_ids(url: str, params: dict) -> list[int]:
    body = query(url, {**params, "returnIdsOnly": "true"})
    return sorted(body.get("objectIds") or [])


def features_by_id(url: str, ids: list[int], params: dict) -> list[dict]:
    """Fetch features for ``ids`` in batches, in id order."""
    out: list[dict] = []
    for start in range(0, len(ids), BATCH_SIZE):
        batch = ids[start : start + BATCH_SIZE]
        body = query(url, {**params, "objectIds": ",".join(map(str, batch))})
        out.extend(body.get("features", []))
    return out


def layer_info(url: str) -> dict:
    """Return the layer's JSON description (``url`` without ``/query``)."""
    return query(url, {}, timeout=60)
