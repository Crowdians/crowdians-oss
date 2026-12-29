import assert from "node:assert/strict";
import { test } from "node:test";
import { noteRanker, recallRanker, recordingStatus, reviewRecording } from "../recording.mjs";

const sample = (title, markdown) => ({ title, markdown, id: "v1", agent: "codex" });
const invite = sample("팀 초대 링크 유효기간", "사용자는 24시간이 지나면 만료되도록 결정했다.");
const draft = item => ({ worktree: "main", revisions: [item] });
const index = () => ({ drafts: { a: draft(invite) }, history: {}, receipts: {}, hidden: {}, deleted: {} });
const review = (state, title, markdown) => reviewRecording(state, "main", { title, markdown, links: [] });

test("body evidence ranks the right subject ahead of newer drafts with identical titles", () => {
  const state = index();
  const title = "팀 초대 링크 유효기간";
  for (const [i, name] of ["일반 멤버", "외부 게스트", "관리자", "파트너"].entries()) {
    state.drafts[name] = draft({ ...sample(title, name + " 초대 링크의 유효기간은 24시간이다."),
      saved_at: "2026-01-0" + (i + 1) });
  }
  const result = review(state, title, "일반 멤버 초대 링크의 유효기간을 48시간으로 늘린다.");
  assert.equal(result.candidates[0].id, "일반 멤버");
  assert.equal(result.candidates.length, 3);
  assert.equal(state.drafts["일반 멤버"].revisions.length, 1);
});

test("versions distinguish candidates without excluding changes in a policy value", () => {
  const state = index();
  for (const version of [18, 19])
    state.drafts[version] = draft(sample("React " + version + " cleanup", "useEffect cleanup"));
  assert.equal(review(state, "React 19 cleanup", "useEffect cleanup 변경").candidates[0].id, "19");
  assert.equal(review(state, "팀 초대 링크 유효기간 48시간", "기간을 변경한다.").candidates[0].id, "a");
  const rank = recallRanker("우리 React에서 상태 관리를 어떻게 했었지?");
  assert.ok(rank(sample("React 상태 관리", "Context와 Zustand 비교")) > rank(sample("다른 주제", "React")));
  assert.ok(recallRanker("인증")(sample("인증", "쿠키")));
});

test("Korean spacing, particles, number changes and normalized titles match without generic boilerplate", () => {
  const state = index();
  for (const title of ["팀초대링크 유효기간은", "팀 초대 링크 유효 기간 48시간", "팀 초대 링크 유효기간".normalize("NFD")])
    assert.equal(review(state, title, "변경한다.").candidates[0].id, "a");
  assert.equal(review(state, "새 기한", "팀 초대 링크의 유효기간을 변경한다.").candidates[0].id, "a");
  assert.equal(review(state, "주문 내역 다운로드", "사용자는 주문 내역 다운로드를 제공하기로 결정했다."), undefined);
  assert.equal(review(state, "배송비", "사용자는 24시간 내에 배송하기로 결정했다."), undefined);
});

test("only the latest visible history is searched and omitted matches are rechecked", () => {
  const state = index();
  delete state.drafts.a;
  state.history = { pending: [invite, { ...sample("Hidden", "secret"), id: "hidden" }],
    deleted: [invite], old: [invite, sample("current", "new content")] };
  state.receipts.pending = { state: "pending" };
  state.hidden.hidden = true;
  state.deleted.deleted = "discarded";
  const only = review(state, invite.title, "48시간으로 연장한다.");
  assert.deepEqual(only.candidates.map(c => [c.id, c.state]), [["pending", "pending"]]);
  for (const id of ["a", "b", "c"]) state.drafts[id] = draft(invite);
  const many = review(state, invite.title, "48시간으로 연장한다.");
  assert.equal(many.candidates.length, 3);
  assert.match(many.next, /Additional matches omitted: 1/);
  const distinct = many.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  const confirm = () => reviewRecording(state, "main", { title: invite.title, markdown: "48시간으로 연장한다.", links: [], distinct });
  assert.equal(confirm(), undefined);
  state.history.pending[0] = { ...invite, id: "changed" };
  assert.equal(confirm().reason, "deferred");
});

test("automatic edit eligibility excludes other worktrees, structured, long and frozen drafts", () => {
  const state = index();
  assert.equal(recordingStatus(state, "a", "other"), "protected");
  for (const markdown of ["# Title\nBody", "a".repeat(221), "- Decision"]) {
    state.drafts.a = draft(sample("Title", markdown));
    assert.equal(recordingStatus(state, "a", "main"), "protected");
  }
  state.drafts.a = { ...draft(invite), batchSize: 1 };
  assert.equal(recordingStatus(state, "a", "main"), "frozen");
  state.drafts.a = draft(invite);
  state.bundle = { candidates: [{ document_id: "a" }] };
  assert.equal(recordingStatus(state, "a", "main"), "frozen");
});

test("manual edits with outstanding submissions never expose their body and can have a separate correction", () => {
  for (const status of ["pending", "frozen", "protected"]) {
    const state = index();
    state.drafts.a = draft({ ...invite, agent: "unknown" });
    if (status === "pending") state.receipts.a = { state: "pending" };
    if (status === "frozen") state.bundle = { candidates: [{ document_id: "a" }] };
    const args = { title: invite.title, markdown: "48시간으로 변경", links: [] };
    const result = reviewRecording(state, "main", args);
    assert.equal(result.candidates[0].state, status);
    assert.ok(!("text" in result.candidates[0]));
    const distinct = result.next.match(/--distinct-from ([a-f0-9]+)/)[1];
    assert.equal(reviewRecording(state, "main", { ...args, distinct }), undefined);
    assert.equal(reviewRecording(state, "main", { ...args, distinct, links: [{ target_document_id: "a" }] }).reason, "deferred");
  }
});

test("a newer linked decision prevents a return to the old value being mistaken for a retry", () => {
  const state = index();
  state.drafts.a = draft({ ...invite, saved_at: "2026-01-01" });
  state.drafts.b = draft({ ...sample("새 정책", "이틀 뒤에 닫는다."), id: "v2", saved_at: "2026-01-02",
    links: [{ target_document_id: "a" }] });
  for (const retry of [undefined, "a"]) {
    const result = reviewRecording(state, "main", { ...invite, links: [], retry });
    assert.deepEqual(result.candidates.map(c => c.id), ["b", "a"]);
    assert.doesNotMatch(result.next, /--distinct-from/);
  }
});

test("a multi-line or long draft allows a separate correction without replacing its text", () => {
  for (const markdown of ["설정\n\n첫 번째 배포에만 적용", "가".repeat(221)]) {
    const state = index();
    state.drafts.a = draft(sample(invite.title, markdown));
    const change = { title: invite.title, markdown: "변경한 기간은 48시간이다.", links: [] };
    const review = reviewRecording(state, "main", change);
    assert.equal(review.candidates[0].state, "protected");
    assert.equal(review.candidates[0].text, undefined);
    const distinct = review.next.match(/--distinct-from ([a-f0-9]+)/)[1];
    assert.equal(reviewRecording(state, "main", { ...change, distinct }), undefined);
    assert.equal(state.drafts.a.revisions[0].markdown, markdown);
  }
});

test("an exact retry still checks a later unlinked decision, but ignores unrelated and superseded changes", () => {
  const state = index();
  state.drafts.a = draft({ ...invite, saved_at: "2026-01-01" });
  state.drafts.b = draft({ ...sample(invite.title, "48시간으로 연장"), id: "v2", saved_at: "2026-01-02" });
  state.drafts.c = draft({ ...sample("배송비 정책", "무료 배송"), id: "v3", saved_at: "2026-01-04" });
  const args = { ...invite, links: [], retry: "a" };
  const result = reviewRecording(state, "main", args);
  assert.deepEqual(result.candidates.map(c => c.id), ["b", "a"]);
  assert.doesNotMatch(result.next, /--distinct-from/);
  state.drafts.d = draft({ ...invite, id: "v4", saved_at: "2026-01-03" });
  assert.equal(reviewRecording(state, "main", { ...args, retry: "d" }), undefined);
  assert.equal(reviewRecording(state, "main", { ...args, retry: undefined }).reason, "duplicate");
});

test("a confirmed reversal of a read-only change can be saved once the current matches are acknowledged", () => {
  for (const linked of [false, true]) {
    const state = index();
    state.drafts.a = draft({ ...invite, saved_at: "2026-01-01" });
    state.history.b = [{ ...sample(invite.title, "48시간으로 변경"), id: "v2", saved_at: "2026-01-02",
      links: linked ? [{ target_document_id: "a" }] : [] }];
    state.receipts.b = { state: "registered" };
    const args = { ...invite, links: [] };
    const review = reviewRecording(state, "main", args);
    assert.deepEqual(review.candidates.map(c => c.id), ["b", "a"]);
    assert.doesNotMatch(review.next, /--expected-head/);
    const distinct = review.next.match(/--distinct-from ([a-f0-9]+)/)[1];
    const confirm = () => reviewRecording(state, "main", { ...args, distinct, links: [{ target_document_id: "b" }] });
    assert.equal(confirm(), undefined);
    state.history.b[0].id = "new-head";
    assert.equal(confirm().reason, "deferred");
  }
});

test("equally relevant titles favor editable drafts then recent saves and keep omitted heads in the check", () => {
  const state = index();
  delete state.drafts.a;
  const record = (hours, day) => ({ ...sample("초대 링크 유효기간 " + hours + "시간", "초대 기한"),
    id: "v" + hours, saved_at: "2026-01-0" + day + "T00:00:00.000Z" });
  for (const [id, hours, day] of [["a", 24, 1], ["b", 48, 3], ["c", 72, 4]]) {
    state.history[id] = [record(hours, day)];
    state.receipts[id] = { state: "registered" };
  }
  state.drafts.z = draft(record(96, 2));
  const args = { title: "초대 링크 유효기간 120시간", markdown: "유효기간 조정", links: [] };
  const first = reviewRecording(state, "main", args);
  assert.deepEqual(first.candidates.map(c => c.id), ["z", "c", "b"]);
  assert.equal(first.candidates[0].saved_at, state.drafts.z.revisions[0].saved_at);
  const distinct = first.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  state.history.a[0].id = "another-head";
  assert.equal(reviewRecording(state, "main", { ...args, distinct }).reason, "deferred");
  state.drafts.y = draft(record(12, 1));
  assert.deepEqual(reviewRecording(state, "main", args).candidates.map(c => c.id), ["z", "y", "c"]);
});

test("acknowledgements ignore outer whitespace only", () => {
  const state = index();
  const args = { title: invite.title, markdown: "첫 단락\n둘째 단락", links: [] };
  const first = reviewRecording(state, "main", { ...args, title: args.title + " ", markdown: args.markdown + "\n" });
  const distinct = first.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  assert.equal(reviewRecording(state, "main", { ...args, distinct }), undefined);
  for (const patch of [{ title: args.title + " 48시간" }, { markdown: "첫 단락 둘째 단락" }])
    assert.equal(reviewRecording(state, "main", { ...args, distinct, ...patch }).reason, "deferred");
});

test("a mixed reversal keeps the top two local drafts and still checks the omitted head", () => {
  const state = index();
  state.drafts.a = draft({ ...invite, saved_at: "2026-01-01" });
  for (const id of ["b", "c", "d"]) {
    state.drafts[id] = draft({ ...sample(invite.title, "다른 범위에 적용"), id, saved_at: "2026-01-03" });
  }
  const localOnly = reviewRecording(state, "main", { ...invite, links: [] });
  assert.deepEqual(localOnly.candidates.map(c => c.id), ["b", "c", "a"]);
  assert.doesNotMatch(localOnly.next, /--distinct-from/);
  state.history.z = [{ ...sample(invite.title, "48시간으로 변경"), id: "v2", saved_at: "2026-01-02" }];
  state.receipts.z = { state: "registered" };
  const result = reviewRecording(state, "main", { ...invite, links: [] });
  assert.deepEqual(result.candidates.map(c => c.id), ["b", "c", "z", "a"]);
  assert.match(result.next, /Additional matches omitted: 1/);
  const distinct = result.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  const confirm = () => reviewRecording(state, "main", {
    ...invite, distinct, links: [{ target_document_id: "z" }],
  });
  assert.equal(confirm(), undefined);
  state.drafts.d.revisions[0].id = "changed";
  assert.equal(confirm().reason, "deferred");
});

test("a mixed reversal keeps two read-only matches before adding the best editable draft", () => {
  const state = index();
  state.drafts.a = draft({ ...invite, saved_at: "2026-01-01" });
  for (const id of ["b", "c"]) {
    state.history[id] = [{ ...sample(invite.title, "48시간으로 변경"), id, saved_at: "2026-01-03" }];
    state.receipts[id] = { state: "registered" };
  }
  state.drafts.d = draft({ ...sample(invite.title + " 알림", "만료 전에 알린다."), id: "d", saved_at: "2026-01-02" });
  const args = { ...invite, links: [] };
  const result = reviewRecording(state, "main", args);
  assert.deepEqual(result.candidates.map(c => c.id), ["b", "c", "d", "a"]);
  assert.doesNotMatch(result.next, /Additional matches omitted/);
  const distinct = result.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  const link = id => reviewRecording(state, "main", { ...args, distinct, links: [{ target_document_id: id }] });
  assert.equal(link("c"), undefined);
  assert.equal(link("a").reason, "deferred");

  delete state.history.c;
  delete state.receipts.c;
  const mixedPair = reviewRecording(state, "main", args);
  assert.deepEqual(mixedPair.candidates.map(c => c.id), ["b", "d", "a"]);
});

test("ranking bonuses alone cannot turn one generic word into a draft match", () => {
  const state = index();
  state.drafts.a = draft(sample("배포 결정", "작업자의 접근 범위를 좁힌다."));
  assert.equal(review(state, "배포 변경", "요금제는 월별로 청구한다."), undefined);
});

test("short draft titles retain candidates across numeric changes without merging different subjects", () => {
  for (const [before, after] of [["환불 7일", "환불 14일"], ["만료 24시간", "만료 48시간"], ["Timeout 30s", "Timeout 60s"]]) {
    const state = index();
    state.drafts.a = draft(sample(before, "원래 정책"));
    assert.equal(review(state, after, "새 기준").candidates[0].id, "a");
    assert.equal(review(state, "배송 14일", "새 기준"), undefined);
    assert.equal(state.drafts.a.revisions.length, 1);
  }
});

test("personal suggestions recognize mixed-language corrections and related versions", () => {
  const rank = noteRanker("JS 배열 map과 객체 참조", "AI는 배열 map이 원본을 바꾸지 않는다는 점을 정정했다.");
  assert.ok(rank(sample("JavaScript 배열 map 원본 변경", "사용자가 map의 동작을 물었다.")) >= 0.46);
  assert.equal(rank(sample("지도 서비스", "A map of Seoul")), 0);
  const react = noteRanker("React 19에서 useOptimistic을 쓰는 이유", "서버 응답 전 상태 업데이트");
  assert.ok(react(sample("React 18 상태 업데이트", "React의 자동 배칭")) >= 0.46);
});
