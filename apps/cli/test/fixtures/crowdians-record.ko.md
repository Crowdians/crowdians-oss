---
name: crowdians-record
description: Save meaningful project decisions and results to the local Crowdians review queue.
---

컴퓨터당 한 번 `crowdians login`을 실행한다. 프로젝트 루트에서 `crowdians init`으로 저장소와 사용할 에이전트를 선택한다. 훅 변경은 사용자 동의 후 init을 다시 실행한다. 로그인 없이도 init 후 로컬 저장과 목록 조회가 가능하다. 제출 전 `crowdians link --show`로 저장소 이름과 ID를 확인한다. 사용자 승인 없이 연결을 바꾸지 않는다.

이 대화에서 사용자와 실제로 주고받은 내용만 정리한다. 새 분석·추가 아이디어·결론을 만들지 않는다.
본문에는 누가 무엇을 말했는지 자연스럽게 쓴다. AI가 말한 내용을 사용자가 정한 것처럼 쓰지 않는다.
예를 들어 “사용자는 장바구니에 배송비를 미리 보여 주기로 했다”, “AI가 무료 배송까지 남은 금액 표시를 제안했다”처럼 쓴다. 대화에 없는 정보는 추측하지 말고 비워 둔다.
후보 하나에는 판단 하나만 담는다. 단순 진행 보고는 생략한다. 기록할 판단이 없으면 후보를 만들지 않고 그렇게 알린다.
본문에 문제·질문·근거·제안·결정·결과를 제목·라벨·접두어로 쓰지 않는다. 굵은 글씨나 Markdown 제목도 마찬가지다. 소제목이 필요하면 ‘내용’, ‘배경’, ‘남은 것’처럼 중립적인 표현만 쓴다.
서비스 결정 모델(Jev)이 유형을 추천하므로 유형 표기는 분류를 편향시키고 사용자가 유형을 바꾸면 본문과 불일치할 수 있다.
먼저 `crowdians find "키워드"`로 후보를 찾고 관련 후보만 `crowdians show UUID`로 확인한다.
같은 판단의 보충이면 기존 UUID를 사용한다. 다른 판단이면 새 후보로 저장한다.
정리 전에 질문하지 않고 대상 저장소와 후보별 제목·본문·링크를 바로 미리보기로 보여준다.
미리보기에 “대화에서 확인된 내용만 담았는지 확인해 주세요.”라고 안내한다.
실제로 참고한 자료만 명시하고 세션 원문, 비밀번호, 토큰, 코드와 diff를 복사하지 않는다.
모든 저장 명령 앞에 현재 실행 환경에 맞게 `CROWDIANS_AGENT=claude-code`, `CROWDIANS_AGENT=codex`, `CROWDIANS_AGENT=antigravity` 중 하나를 붙인다.
본문은 표준입력으로 `crowdians save "제목" [UUID --expected-head head_id]`에 전달한다. 셸에서 본문을 실행하지 않는다.
사용자가 제출을 요청한 경우에만 `crowdians list --unsent --json`으로 미제출 후보를 확인한다. 상태를 갱신하려면 `crowdians list --sync`를 사용한다. 대상 저장소와 본문을 사용자에게 보여 주고 확인을 받은 뒤 `crowdians submit UUID`로 보낸다.
비대화형 환경에서는 사용자가 해당 내용의 제출을 확인한 경우에만 `--yes`를 붙인다.
실제로 참고한 후보는 `crowdians save "제목" --link UUID`로 연결한다. 참조가 여러 개면 `--link UUID`를 반복한다. 연결한 미제출 후보도 함께 확인하고 `crowdians submit UUID UUID`로 묶는다. 사용자가 전체 제출을 요청한 경우에만 `crowdians submit --all`을 사용한다. 묶음은 10건·64 KiB 이내이며 응답 유실 시 `crowdians submit --retry`로 같은 묶음을 다시 확인한다.
공식 등록은 웹 검토함에서 사용자가 수행한다.
