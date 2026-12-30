"""Describe the free-beta experiment. Only --apply changes the PostHog dashboard."""

import argparse
import os

import httpx

from crowdians_api.domain.plans import DOCUMENT_MILESTONES

PROJECT = "https://us.posthog.com/api/projects/536052/"
NAME = "Crowdians MVP 06 · 개인 구독 실험"
DESCRIPTION = (
    "무료 베타 · 운영 총계는 모든 활성 계정의 일별 집계입니다. 개별 행동은 수집과 미국 이전에 "
    "모두 동의한 회원만 포함합니다. 문서 수와 이력은 모의 한도이며 알림 신청은 결제가 아닙니다."
)


def prop(name, value):
    return {"type": "event", "key": name, "value": value, "operator": "exact"}


def series(event, name, *, math="dau", field=None, **filters):
    item = {"kind": "EventsNode", "event": event, "math": math, "custom_name": name}
    if field:
        item["math_property"] = field
    if filters:
        item["properties"] = [prop(k, v) for k, v in filters.items()]
    return item


def total(field, name):
    return series("operating_snapshot", name, math="max", field=field)


def count(event, name):
    return series(event, name, math="sum", field="count")


def tile(name, description, *events, by=None, funnel=False):
    source = {
        "kind": "FunnelsQuery" if funnel else "TrendsQuery",
        "version": 2 if funnel else 4,
        "dateRange": {"date_from": "-30d"},
        "properties": [
            prop("product", "crowdians_mvp"),
            prop("environment", "production"),
        ],
        "filterTestAccounts": False,
        "series": list(events),
    }
    if funnel:
        source["funnelsFilter"] = {
            "funnelVizType": "steps",
            "funnelOrderType": "ordered",
            "funnelWindowInterval": 7,
            "funnelWindowIntervalUnit": "day",
        }
    else:
        source["interval"] = "day"
    if by:
        source["breakdownFilter"] = {"breakdown_type": "event", "breakdown": by}
    return {
        "name": name,
        "description": description,
        "query": {"kind": "InsightVizNode", "source": source},
    }


def completed_conversion():
    # Use the first eligible view per consent ID. A cancellation and reapplication
    # must not turn an earlier subscriber into a new conversion.
    return {
        "name": "동의 회원 · 첫 미신청 조회 후 7일 전환 확정치",
        "description": (
            "7일의 관찰이 끝난 최근 30일치 첫 조회입니다. 이전 신청·취소·신청 중 조회가 있으면 제외합니다. "
            "동의 ID가 바뀌면 연결할 수 없습니다. 조회 기간은 대시보드 필터와 무관하게 고정됩니다."
        ),
        "query": {
            "kind": "DataVisualizationNode",
            "source": {
                "kind": "HogQLQuery",
                "query": """
SELECT count() AS eligible_members,
       countIf(requests > 0 AND requested_at < viewed_at + INTERVAL 7 DAY) AS conversions,
       round(100.0 * countIf(requests > 0 AND requested_at < viewed_at + INTERVAL 7 DAY)
             / nullIf(count(), 0), 1) AS conversion_percent
FROM (
    SELECT distinct_id,
           minIf(timestamp, event = 'plan_viewed' AND properties.notice_state = 'available') AS viewed_at,
           countIf(event = 'plan_notice_requested') AS requests,
           minIf(timestamp, event = 'plan_notice_requested') AS requested_at,
           countIf(event = 'plan_notice_cancelled' OR
               (event = 'plan_viewed' AND properties.notice_state = 'subscribed')) AS prior_signals,
           minIf(timestamp, event = 'plan_notice_cancelled' OR
               (event = 'plan_viewed' AND properties.notice_state = 'subscribed')) AS first_signal
    FROM events
    WHERE properties.product = 'crowdians_mvp' AND properties.environment = 'production'
      AND event IN ('plan_viewed', 'plan_notice_requested', 'plan_notice_cancelled')
      AND timestamp >= now() - INTERVAL 12 MONTH
    GROUP BY distinct_id
) AS members
WHERE viewed_at >= now() - INTERVAL 37 DAY AND viewed_at < now() - INTERVAL 7 DAY
  AND (requests = 0 OR requested_at >= viewed_at)
  AND (prior_signals = 0 OR first_signal >= viewed_at)
""".strip(),
            },
        },
    }


def definitions():
    return [
        tile(
            "전체 · 활성 계정과 분석 동의 범위",
            "두 항목에 동의한 계정은 전체 이용자의 일부입니다. 같은 날 여러 번 집계하면 일별 최댓값입니다.",
            total("accounts", "활성 계정"),
            total("analytics_accounts", "v2 분석 동의 계정"),
            total("accounts_with_documents", "정식 문서 보유 계정"),
        ),
        tile(
            "전체 · 유효한 출시 알림 신청",
            "취소·탈퇴·만료 건을 제외한 현재 계정 수입니다. 일별 신청 건수나 구매자 수로 해석하지 않습니다.",
            total("notice_accounts", "신청 중인 계정"),
        ),
        tile(
            "전체 · 보유 문서 수별 계정",
            "계정이 소유한 저장소를 합산합니다. 각 선은 누적 기준이므로 서로 더하지 않습니다.",
            *(total(f"accounts_{n}_docs", f"{n}개 이상") for n in DOCUMENT_MILESTONES),
            total("accounts_over_300_docs", "300개 초과"),
        ),
        tile(
            "전체 · 문서 300개 초과 후 지속 등록",
            "가입 30일 이상이고 현재 문서가 300개를 초과하는 계정 중 최근 30일간 301번째 이후 문서를 한국 시간 기준 두 주 이상 등록한 계정 수입니다. 결제 갱신과 구분합니다.",
            total("accounts_over_300_mature", "가입 30일 이상 · 300개 초과"),
            total("accounts_over_300_recurring", "초과 후 두 주 이상 등록"),
        ),
        tile(
            "전체와 동의 회원 · 직전 4개 이상 이력 보유",
            "최신본을 포함해 등록 수정본이 5개 이상인 문서를 보유한 계정 수입니다. 동의 회원의 이력 열람은 같은 동의 범위의 보유 계정과 비교합니다.",
            total("accounts_history_eligible", "전체 이력 보유 계정"),
            total("analytics_history_eligible", "동의한 이력 보유 계정"),
        ),
        tile(
            "전체 · 무료 용량에 근접한 계정",
            "사용량 80 MB 이상입니다. 검토함·과거 이력·복원 대기도 포함합니다.",
            total("accounts_near_free_storage", "80 MB 이상"),
        ),
        tile(
            "전체 · 저장 용량 추이",
            "용량 산정 규칙에 따른 계정별 사용량 합계입니다. 실제 DB 디스크 크기와 구분합니다.",
            total("stored_bytes", "사용 바이트"),
        ),
        tile(
            "동의 회원 · 요금제 조회 후 7일 내 알림 신청",
            "미신청 상태에서 요금제를 본 동의 회원 기준의 실시간 흐름입니다. 관찰 기간이 짧은 회원과 재신청이 포함될 수 있어 판단에는 7일 전환 확정치를 사용합니다.",
            {
                "kind": "EventsNode",
                "event": "plan_viewed",
                "properties": [prop("notice_state", "available")],
            },
            {"kind": "EventsNode", "event": "plan_notice_requested"},
            funnel=True,
        ),
        completed_conversion(),
        tile(
            "동의 회원 · 요금제 안내 진입 경로",
            "환경설정의 요금제 등 진입 경로별로 가격을 확인한 일별 회원 수입니다.",
            series("plan_viewed", "조회"),
            by="origin",
        ),
        tile(
            "동의 회원 · 알림 신청과 취소",
            "하루에 신청과 취소를 모두 했다면 양쪽에 집계됩니다. 전체 신청 잔액은 운영 총계를 봅니다.",
            series("plan_notice_requested", "신청"),
            series("plan_notice_cancelled", "취소"),
        ),
        tile(
            "동의 회원 · 구독 판단 이유",
            "자발적으로 응답한 회원만 해당합니다. 응답을 바꾸면 하루에 두 이유에 포함될 수 있습니다.",
            series("plan_feedback", "응답"),
            by="answer",
        ),
        tile(
            "동의 회원 · 신규 등록과 기존 문서 활용",
            "묶음 등록은 문서 단위로 합산합니다. 기존 문서에 연결한 신규 문서는 신규 등록의 일부입니다.",
            count("document_registered", "신규 문서"),
            count("revision_registered", "수정 등록"),
            count("linked_document_registered", "기존 문서를 연결한 신규 문서"),
            count("registration_undone", "일괄 등록 취소 문서"),
        ),
        tile(
            "동의 회원 · 문서 수 기준을 통과한 계정",
            "등록 시점을 기준으로 합니다. 삭제 후 다시 통과할 수 있으므로 최초 도달 일수로 해석하지 않습니다.",
            series("document_milestone", "기준 통과"),
            by="milestone",
        ),
        tile(
            "동의 회원 · 무료 한도를 초과한 신규 등록",
            "등록은 계속 허용합니다. 예를 들어 298개에서 5개를 추가하면 3개입니다.",
            count("document_limit_simulated", "300개 초과분"),
        ),
        tile(
            "동의 회원 · 예전 기록 열람",
            "문서 최초 등록 시점과 열어 본 수정본의 저장·등록 시점을 구분합니다. 최근에 수정한 문서도 최초 등록일은 유지됩니다.",
            series("document_viewed", "문서 최초 등록 7~29일", document_age="7_29d"),
            series(
                "document_viewed", "문서 최초 등록 30일 이상", document_age="30d_plus"
            ),
            series("document_viewed", "수정본 저장 7~29일", saved_age="7_29d"),
            series("document_viewed", "수정본 저장 30일 이상", saved_age="30d_plus"),
            series("document_viewed", "수정본 등록 7~29일", registered_age="7_29d"),
            series(
                "document_viewed", "수정본 등록 30일 이상", registered_age="30d_plus"
            ),
        ),
        tile(
            "동의 회원 · AI 도구에서 꺼내 본 과거 수정본",
            "CLI·MCP로 특정 과거 수정본을 읽은 회원을 셉니다. 이력 목록을 단순히 불러온 요청은 제외합니다.",
            *(
                series(
                    "document_viewed",
                    f"{channel.upper()} · {label}",
                    depth=depth,
                    channel=channel,
                )
                for channel in ("cli", "mcp")
                for depth, label in (
                    ("previous_1_3", "직전 1~3개"),
                    ("previous_4_plus", "직전 4개 이상"),
                )
            ),
        ),
        tile(
            "동의 회원 · 수정본과 이력 검색 수요",
            "웹에서 직전 3개보다 오래된 수정본을 연 회원과 이력을 포함해 검색한 회원을 봅니다.",
            series(
                "document_viewed",
                "직전 1~3개 열람",
                depth="previous_1_3",
                channel="web",
            ),
            series(
                "document_viewed",
                "직전 4개 이상 열람",
                depth="previous_4_plus",
                channel="web",
            ),
            series("search_performed", "이력 검색", scope="history", channel="web"),
        ),
        tile(
            "동의 회원 · 문서 열람 경로",
            "검색·그래프·타임라인·백링크·참고 링크·이력에서 같은 탭으로 실제 문서를 연 일별 회원 수입니다.",
            series("document_viewed", "문서 열람", channel="web"),
            by="origin",
        ),
        tile(
            "동의 회원 · 탐색과 검토 행동",
            "일별 회원 수입니다. 하나의 행동만으로 불만이나 결제 의사를 단정하지 않습니다.",
            series("graph_viewed", "그래프"),
            series("timeline_viewed", "타임라인"),
            series("candidate_type_changed", "추천 유형 변경"),
            series("candidate_discarded", "후보 폐기"),
            series("document_restored", "문서 복원"),
        ),
    ]


def previous_tiles():
    """The original two definitions. Update only exact matches, never hand edits."""
    return [
        tile(
            "동의 회원 · 요금제 조회 후 7일 내 알림 신청",
            "요금제를 실제로 본 회원 중 7일 이내 신청한 비율입니다. 이미 신청한 재방문자도 조회에 포함될 수 있습니다.",
            {"kind": "EventsNode", "event": "plan_viewed"},
            {"kind": "EventsNode", "event": "plan_notice_requested"},
            funnel=True,
        ),
        tile(
            "동의 회원 · 예전 기록 열람",
            "저장일은 로컬 기록 시점, 등록일은 서버 등록 시점입니다. 오래된 기록을 오늘 가져온 경우를 구분합니다.",
            series("document_viewed", "저장 후 7~29일", saved_age="7_29d"),
            series("document_viewed", "저장 후 30일 이상", saved_age="30d_plus"),
            series("document_viewed", "등록 후 7~29일", registered_age="7_29d"),
            series("document_viewed", "등록 후 30일 이상", registered_age="30d_plus"),
        ),
    ]


def apply_missing(client):
    """Append missing insights and update only the two untouched originals."""

    def request(path, body=None, *, update=False):
        if body is None:
            response = client.get(path)
        elif update:
            response = client.patch(path, json=body)
        else:
            response = client.post(path, json=body)
        if not response.is_success:
            raise SystemExit(
                f"PostHog HTTP {response.status_code} on {path.split('?')[0]}"
            )
        return response.json()

    offset = 0
    while True:
        page = request(f"dashboards/?limit=100&offset={offset}")
        dashboard = next(
            (d for d in page["results"] if d["name"] == NAME and not d.get("deleted")),
            None,
        )
        if dashboard or not page.get("next"):
            break
        offset += len(page["results"])
    if not dashboard:
        dashboard = request("dashboards/", {"name": NAME, "description": DESCRIPTION})
    dashboard_id = int(dashboard["id"])

    def live_tiles():
        data = request(f"dashboards/{dashboard_id}/")
        return {
            t["insight"]["name"]: t["insight"]
            for t in data["tiles"]
            if t.get("insight") and not t.get("deleted")
        }

    current = live_tiles()
    originals = {i["name"]: i for i in previous_tiles()}
    wanted = definitions()
    updated = []
    for insight in wanted:
        name = insight["name"]
        if name not in current:
            request("insights/", {**insight, "dashboards": [dashboard_id]})
        elif name in originals and all(
            current[name].get(k) == v for k, v in originals[name].items()
        ):
            insight_id = int(current[name]["id"])
            request(
                f"insights/{insight_id}/",
                {"description": insight["description"], "query": insight["query"]},
                update=True,
            )
            updated.append(insight)
    saved = live_tiles()
    if {i["name"] for i in wanted} - saved.keys():
        raise SystemExit("PostHog did not return all expected tiles")
    if any(saved[i["name"]].get("query") != i["query"] for i in updated):
        raise SystemExit("PostHog did not retain the requested query changes")
    return dashboard_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if not args.apply:
        for item in definitions():
            print(item["name"])
        return
    key = os.environ.get("POSTHOG_DASHBOARD_KEY")
    if not key:
        raise SystemExit("A temporary POSTHOG_DASHBOARD_KEY is required")
    with httpx.Client(
        base_url=PROJECT, headers={"Authorization": "Bearer " + key}, timeout=20
    ) as client:
        dashboard_id = apply_missing(client)
    print(f"https://us.posthog.com/project/536052/dashboard/{dashboard_id}")


if __name__ == "__main__":
    main()
