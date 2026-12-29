import json

import httpx

from crowdians_api.analytics_snapshot import TOTALS
from crowdians_api.infrastructure.analytics import DIMENSIONS, EVENTS
from crowdians_api.plan_dashboard import (
    NAME,
    PROJECT,
    apply_missing,
    definitions,
    previous_tiles,
)


def test_tiles_use_only_production_counts_and_valid_events():
    tiles = definitions()
    assert len({tile["name"] for tile in tiles}) == len(tiles)
    for tile in tiles:
        source = tile["query"]["source"]
        if source["kind"] == "HogQLQuery":
            query = source["query"]
            assert "properties.product = 'crowdians_mvp'" in query
            assert "properties.environment = 'production'" in query
            assert "properties.notice_state = 'available'" in query
            assert "viewed_at < now() - INTERVAL 7 DAY" in query
            assert "requested_at >= viewed_at" in query
            assert "first_signal >= viewed_at" in query
            assert "nullIf(count(), 0)" in query
            continue
        assert {item["key"]: item["value"] for item in source["properties"]} == {
            "environment": "production",
            "product": "crowdians_mvp",
        }
        for series in source["series"]:
            event = series["event"]
            if event == "operating_snapshot":
                assert "AS " + series["math_property"] in str(TOTALS)
                assert series["math"] == "max"
            else:
                assert event in EVENTS
                for condition in series.get("properties", []):
                    if condition["key"] != "channel":
                        assert condition["value"] in DIMENSIONS[event][condition["key"]]
                if "breakdownFilter" in source:
                    assert source["breakdownFilter"]["breakdown"] in DIMENSIONS[event]
    (funnel,) = [
        t["query"]["source"]
        for t in tiles
        if t["query"]["source"]["kind"] == "FunnelsQuery"
    ]
    assert funnel["series"][0]["properties"][0]["value"] == "available"


def test_apply_resumes_without_replacing_existing_charts():
    dashboards = [{"id": 1, "name": "existing"}]
    insights = []

    def handle(request):
        path = request.url.path.removeprefix("/api/projects/536052/")
        if request.method == "GET":
            if path == "dashboards/":
                return httpx.Response(200, json={"results": dashboards, "next": None})
            assert path == "dashboards/2/"
            return httpx.Response(
                200, json={"tiles": [{"insight": i} for i in insights]}
            )
        assert request.method == "POST"
        body = json.loads(request.content)
        if path == "dashboards/":
            assert body["name"] == NAME and len(dashboards) == 1
            dashboards.append({"id": 2, **body})
            return httpx.Response(201, json=dashboards[1])
        assert path == "insights/" and body["dashboards"] == [2]
        insights.append(body)
        return httpx.Response(201, json=body)

    with httpx.Client(
        base_url=PROJECT, transport=httpx.MockTransport(handle)
    ) as client:
        assert apply_missing(client) == 2
        insights[0]["description"] = "hand-edited"
        insights.pop()
        assert apply_missing(client) == 2
        assert apply_missing(client) == 2
    assert len(insights) == len(definitions())
    assert insights[0]["description"] == "hand-edited"


def test_upgrade_only_changes_an_untouched_original():
    old = previous_tiles()
    old[1]["description"] = "User notes"
    live = {i["name"]: i for i in definitions()}
    live.update({i["name"]: {**i, "id": idx} for idx, i in enumerate(old, 1)})
    writes = []

    def handle(request):
        path = request.url.path.removeprefix("/api/projects/536052/")
        if path == "dashboards/":
            return httpx.Response(200, json={"results": [{"name": NAME, "id": 7}]})
        if path == "dashboards/7/":
            return httpx.Response(
                200, json={"tiles": [{"insight": i} for i in live.values()]}
            )
        assert request.method == "PATCH" and path == "insights/1/"
        writes.append(path)
        live[old[0]["name"]].update(json.loads(request.content))
        return httpx.Response(200, json=live[old[0]["name"]])

    with httpx.Client(
        base_url=PROJECT, transport=httpx.MockTransport(handle)
    ) as client:
        assert apply_missing(client) == 7
        assert apply_missing(client) == 7
    assert writes == ["insights/1/"]
    assert live[old[1]["name"]]["description"] == "User notes"
