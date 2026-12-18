// Run with `npm test`. The home page's open-request list: pure maths, no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalChain, chatbotRequestId, isClosedLate, isOverdue, openBoard, unlistedText } from "../src/lib/open-requests.ts";

import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NOW = new Date("2026-12-02T04:00:00Z"); // 12:00 in Ulaanbaatar
const days = (n) => new Date(NOW.getTime() + n * 86_400_000);

const NAME = "Мөнхбаяр Уянга";
const CODE = "B26FM1005";

/** A Kaneo request; the title carries a student name and code, like the real ones. */
const req = (number, over = {}) => ({
  project: "REQ",
  number,
  title: `№${number} Төлбөрийн тодорхойлолт — ${NAME} (${CODE})`,
  status: "Шалгаж байна",
  assignee: "Бат",
  type: "Төлбөрийн тодорхойлолт",
  outcome: "open",
  rejectReasons: [],
  createdAt: days(-10),
  closedAt: null,
  durationKnown: true,
  dueAt: days(3),
  botId: null,
  chain: null,
  ...over,
});

const late = (id, daysLate, over = {}) => ({
  request_id: id,
  number: "12",
  title: "Тодорхойлолт",
  office: "Сургалтын алба",
  due: days(-daysLate).toISOString(),
  days_late: daysLate,
  ...over,
});

const bot = (over = {}, lateList = []) => ({
  totals: { arrived: 0, resolved: 0, rejected: 0, cancelled: 0, open: lateList.length, overdue_open: lateList.length, closed_late: 0, ...over },
  overdue: { open: lateList, by_office: [] },
});

test("lists most overdue first, then nearest due, requests without a due date last", () => {
  const board = openBoard(
    [req(1, { dueAt: null }), req(2, { dueAt: days(5) }), req(3, { dueAt: days(-4) }), req(4, { dueAt: days(1) }), req(5, { dueAt: days(-1) })],
    null,
    NOW,
  );
  assert.deepEqual(board.rows.map((r) => r.number), [3, 5, 4, 2, 1]);
  assert.equal(board.rows[0].dueText, "4 хоног хэтэрсэн");
  assert.equal(board.rows[4].dueText, "Хугацаагүй");
});

test("adds chatbot late requests in due order and counts chatbot backlog in total and overdue", () => {
  const b = bot({ open: 10, overdue_open: 2 }, [late(7, 5), late(9, 2)]);
  const board = openBoard([req(1, { dueAt: days(-3) }), req(2)], b, NOW);
  assert.deepEqual(board.rows.map((r) => r.key), ["bot-7", `1-${days(-10).getTime()}`, "bot-9", `2-${days(-10).getTime()}`]);
  assert.equal(board.total, 12); // 2 Kaneo + 10 chatbot
  assert.equal(board.overdue, 3); // 1 Kaneo + 2 chatbot
  const first = board.rows[0];
  assert.equal(first.type, "№12 Тодорхойлолт");
  assert.equal(first.office, "Сургалтын алба");
  assert.equal(first.assignee, null);
  assert.equal(first.status, "Чатбот");
  assert.equal(first.dueText, "5 хоног хэтэрсэн");
});

test("due later today is not overdue, one minute past due is", () => {
  const todayLater = openBoard([req(1, { dueAt: new Date(NOW.getTime() + 3 * 3_600_000) })], null, NOW);
  assert.equal(todayLater.overdue, 0);
  assert.equal(todayLater.rows[0].dueText, "Өнөөдөр дуусна");
  const justPast = openBoard([req(1, { dueAt: new Date(NOW.getTime() - 60_000) })], null, NOW);
  assert.equal(justPast.overdue, 1);
  assert.equal(justPast.rows[0].dueText, "1 хоног хэтэрсэн"); // at least 1
});

test("empty backlog gives total 0, overdue 0, no rows", () => {
  const board = openBoard([], null, NOW);
  assert.deepEqual(board, { total: 0, overdue: 0, rows: [], unlisted: 0, waiting: null });
});

test("leaves out resolved and rejected requests from rows and total", () => {
  const board = openBoard([req(1), req(2, { outcome: "resolved", closedAt: days(-1) }), req(3, { outcome: "rejected", closedAt: days(-1) })], null, NOW);
  assert.deepEqual(board.rows.map((r) => r.number), [1]);
  assert.equal(board.total, 1);
});

test("never invents rows for chatbot requests that are not late: they count as unlisted", () => {
  const board = openBoard([req(1)], bot({ open: 6, overdue_open: 1 }, [late(7, 2)]), NOW);
  assert.equal(board.rows.length, 2);
  assert.equal(board.total, 7);
  assert.equal(board.unlisted, 5);
});

test("without the chatbot API, total equals Kaneo rows and unlisted is 0", () => {
  const board = openBoard([req(1), req(2)], null, NOW);
  assert.equal(board.total, board.rows.length);
  assert.equal(board.unlisted, 0);
});

test("a closed-but-late request does not raise open overdue", () => {
  const closedLate = req(1, { outcome: "resolved", dueAt: days(-5), closedAt: days(-2) });
  const board = openBoard([closedLate], bot({ closed_late: 4 }), NOW);
  assert.equal(board.overdue, 0);
  assert.equal(board.total, 0);
  assert.equal(isOverdue(closedLate, NOW), true); // late, but it is not in the open list
});

test("rows never carry the student name or student code", () => {
  const board = openBoard([req(1), req(2, { dueAt: days(-2) })], bot({ open: 1 }, [late(7, 3)]), NOW);
  const text = JSON.stringify(board);
  assert.ok(board.rows.length > 0);
  assert.ok(!text.includes(NAME) && !text.includes("Уянга") && !text.includes(CODE), text);
  for (const row of board.rows) assert.ok(!("who" in row) && !("student" in row));
});

test("rows never carry the student name or code from a chatbot card title", () => {
  const botCard = req(1, { project: "chatbot", botId: 7, dueAt: days(-2) });
  const board = openBoard([], bot({ open: 1 }, [late(7, 3)]), NOW, [botCard]);
  const text = JSON.stringify(board);
  assert.equal(board.rows.length, 1);
  assert.ok(!text.includes(NAME) && !text.includes("Уянга") && !text.includes(CODE), text);
});

// ---- chatbot cards joined to the API ----
const card = (n, botId, over = {}) => req(n, { project: "chatbot", botId, assignee: null, ...over });

test("reads the chatbot request id from the card description", () => {
  assert.equal(chatbotRequestId("**Хүсэлт:** №8 Тодорхойлолт\n\nЧатботын хүсэлт #123"), 123);
});

test("returns null for a card without the chatbot marker", () => {
  assert.equal(chatbotRequestId("**Хүсэлт:** Тодорхойлолт"), null);
  assert.equal(chatbotRequestId(null), null);
});

test("ignores other numbers in the description", () => {
  assert.equal(chatbotRequestId("**Хүсэлт:** №8 Төлбөрийн тодорхойлолт, 2026"), null);
});

test("lists every open chatbot card while total stays the API open count", () => {
  const cards = Array.from({ length: 14 }, (_, i) => card(i + 1, 100 + i));
  const board = openBoard([], bot({ open: 16, overdue_open: 0 }), NOW, cards);
  assert.equal(board.rows.length, 14);
  assert.equal(board.total, 16);
  assert.equal(board.unlisted, 2);
});

test("marks a chatbot card late from the API list and lists it once", () => {
  const board = openBoard([], bot({ open: 2, overdue_open: 1 }, [late(7, 4)]), NOW, [card(1, 7), card(2, 8)]);
  assert.equal(board.rows.length, 2);
  const r7 = board.rows.find((r) => r.number === 1);
  assert.equal(r7.overdue, true);
  assert.equal(r7.dueText, "4 хоног хэтэрсэн");
  assert.equal(board.rows.find((r) => r.number === 2).overdue, false);
});

test("still lists an API late request that has no card", () => {
  const board = openBoard([], bot({ open: 2, overdue_open: 1 }, [late(7, 4)]), NOW, [card(2, 8)]);
  assert.deepEqual(board.rows.map((r) => r.key).filter((k) => k.startsWith("bot-")), ["bot-7"]);
  assert.equal(board.rows.length, 2);
});

test("does not list an API late request twice when its card is open", () => {
  const board = openBoard([], bot({ open: 1, overdue_open: 1 }, [late(7, 4)]), NOW, [card(1, 7)]);
  assert.equal(board.rows.length, 1);
  assert.ok(!board.rows.some((r) => r.key === "bot-7"));
});

test("does not mark a chatbot card late from its Kaneo due date when the API says it is on time", () => {
  const board = openBoard([], bot({ open: 1, overdue_open: 0 }), NOW, [card(1, 8, { dueAt: days(-3) })]);
  assert.equal(board.rows[0].overdue, false);
  assert.equal(board.rows[0].dueText, "Хугацаагүй");
});

test("skips resolved and rejected chatbot cards", () => {
  const closed = { outcome: "resolved", closedAt: days(-1) };
  const board = openBoard([], bot({ open: 1 }), NOW, [card(1, 1, closed), card(2, 2, { ...closed, outcome: "rejected" }), card(3, 3)]);
  assert.deepEqual(board.rows.map((r) => r.number), [3]);
});

test("chatbot cards never change total or overdue", () => {
  const b = bot({ open: 5, overdue_open: 1 }, [late(7, 2)]);
  const without = openBoard([req(1)], b, NOW);
  const withCards = openBoard([req(1)], b, NOW, [card(2, 7), card(3, 8), card(4, 9)]);
  assert.equal(withCards.total, without.total);
  assert.equal(withCards.overdue, without.overdue);
});

test("overdue equals the red rows when the API late list is complete", () => {
  const b = bot({ open: 4, overdue_open: 2 }, [late(7, 2), late(8, 5)]);
  const board = openBoard([], b, NOW, [card(1, 7), card(2, 9, { dueAt: days(-9) }), card(3, 10)]);
  assert.equal(board.rows.filter((r) => r.overdue).length, board.overdue);
});

test("unlisted is negative when Kaneo has more open chatbot cards than the API", () => {
  const board = openBoard([], bot({ open: 1 }), NOW, [card(1, 1), card(2, 2), card(3, 3)]);
  assert.equal(board.unlisted, -2);
});

test("open total excludes the test cards the dashboard hid", () => {
  // 21 open in the API, one of them a test card the dashboard hides: 20 real, 18 listed, 2 without a card.
  const cards = Array.from({ length: 18 }, (_, i) => card(i + 1, 100 + i));
  const board = openBoard([], bot({ open: 21, overdue_open: 0 }), NOW, cards, [901]);
  assert.equal(board.total, 20);
  assert.equal(board.unlisted, 2);
  assert.equal(unlistedText(board.unlisted), "Чатботын 2 хүсэлт жагсаалтад ороогүй (Kaneo-д карт алга)");
  // without the chatbot API the test cards are already left out of the counted cards
  assert.equal(openBoard([req(1)], null, NOW, [], [901, 902, 903]).total, 1);
});

test("rejects an open total below the rows listed", () => {
  const cards = Array.from({ length: 4 }, (_, i) => card(i + 1, 100 + i));
  const board = openBoard([], bot({ open: 5, overdue_open: 0 }), NOW, cards, [901, 902, 903]); // 5 − 3 = 2 < 4 rows
  assert.equal(board.total, 4);
  assert.equal(board.unlisted, 0);
});

// ---- only what the office has to decide (API `deciding_ids`, 2026-12-18) ----
/** Prod 12-18 in small: open 7 = 3 the office decides + 2 approved (InfoSys) + 2 waiting on the student. */
const split = (over = {}, lateList = []) => ({
  ...bot({ open: 7, open_deciding: 3, open_approved: 2, open_student: 2, overdue_open: lateList.length, ...over }, lateList),
  deciding_ids: [101, 102, 103],
});

test("Шийдвэрлээгүй counts and lists only the office's requests; the rest are two side figures", () => {
  const cards = [
    card(1, 101), card(2, 102), // the office's, with cards
    card(3, 201, { status: "Шалгаж байна" }), card(4, 202, { status: "Шалгаж байна" }), // approved, InfoSys writing
    card(5, 301, { status: "Нэмэлт мэдээлэл хүлээж байна" }), // waiting on the student
  ];
  const board = openBoard([], split(), NOW, cards);
  assert.equal(board.total, 3);
  assert.deepEqual(board.rows.map((r) => r.number), [1, 2]);
  assert.deepEqual(board.rows.map((r) => r.requestId), [101, 102]); // shown «#101»: the staff page's and the scripts' id
  assert.equal(board.unlisted, 1); // 103 has no open card
  assert.equal(unlistedText(board.unlisted), "Чатботын 1 хүсэлт жагсаалтад ороогүй (Kaneo-д карт алга)");
  assert.deepEqual(board.waiting, { groups: 0, approved: 2, student: 2 });
});

test("rejects listing approved or student-side cards as undecided (an older backend lists every open card)", () => {
  const cards = [card(1, 101), card(3, 201), card(5, 301)];
  const old = { ...split(), deciding_ids: undefined };
  const board = openBoard([], old, NOW, cards);
  assert.equal(board.total, 7); // the API's whole open, as before
  assert.equal(board.rows.length, 3);
  assert.equal(board.waiting, null);
  assert.notEqual(board.total, openBoard([], split(), NOW, cards).total);
});

test("office total less only the hidden test cards that are the office's", () => {
  const board = openBoard([], split(), NOW, [card(1, 101)], [103, 301]); // 103 is a test card; 301 is student-side
  assert.equal(board.total, 2);
  assert.equal(board.unlisted, 1); // 102 has no open card
  assert.equal(board.overdue, 0);
});

test("a late office request with no card is still listed and counted once", () => {
  const board = openBoard([], split({}, [late(103, 2)]), NOW, [card(1, 101), card(2, 102)]);
  assert.equal(board.rows.length, 3);
  assert.equal(board.unlisted, 0);
  assert.equal(board.overdue, 1);
});

// ---- №10s waiting for their course's group (API `deciding_group_ids`, 2026-12-18) ----
/** Of the office's 3, 104 and 105 are №10s waiting for a group (open_deciding 5, of which 2 groups). */
const grouped = (lateList = []) => ({
  ...split({ open: 9, open_deciding: 5, open_deciding_groups: 2 }, lateList),
  deciding_ids: [101, 102, 103, 104, 105],
  deciding_group_ids: [104, 105],
});

test("№10s waiting for a group are left out of the tile and the list, and named in the side line", () => {
  const cards = [card(1, 101), card(2, 102), card(6, 104), card(7, 105)];
  const board = openBoard([], grouped(), NOW, cards);
  assert.equal(board.total, 3);
  assert.deepEqual(board.rows.map((r) => r.number), [1, 2]);
  assert.equal(board.unlisted, 1); // 103 has no open card
  assert.deepEqual(board.waiting, { groups: 2, approved: 2, student: 2 });
});

test("rejects a late group №10 as one of the office's late ones (row or count)", () => {
  const board = openBoard([], grouped([late(104, 5), late(101, 2)]), NOW, [card(1, 101), card(2, 102)]);
  assert.equal(board.overdue, 1);
  assert.deepEqual(board.rows.filter((r) => r.overdue).map((r) => r.number), [1]);
  assert.ok(!board.rows.some((r) => r.key === "bot-104"));
});

test("an older backend without deciding_group_ids keeps the №10s in the office's figure", () => {
  const old = { ...grouped(), deciding_group_ids: undefined, totals: { ...grouped().totals, open_deciding_groups: undefined } };
  const board = openBoard([], old, NOW, [card(1, 101), card(2, 102), card(6, 104), card(7, 105)]);
  assert.equal(board.total, 5);
  assert.equal(board.rows.length, 4);
  assert.equal(board.waiting.groups, 0);
});

test("says how many chatbot requests are not listed", () => {
  assert.equal(unlistedText(2), "Чатботын 2 хүсэлт жагсаалтад ороогүй (Kaneo-д карт алга)");
});

test("says how many chatbot cards stay open in Kaneo", () => {
  assert.equal(unlistedText(-1), "Kaneo-д 1 чатбот карт хаагдаагүй үлдсэн");
});

test("says nothing when the list matches the total", () => {
  assert.equal(unlistedText(0), null);
});

test("kpi closedLate counts only requests closed after their due date", () => {
  assert.equal(isClosedLate(req(1, { outcome: "resolved", dueAt: days(-5), closedAt: days(-2) })), true);
  assert.equal(isClosedLate(req(2, { outcome: "resolved", dueAt: days(-2), closedAt: days(-5) })), false); // on time
  assert.equal(isClosedLate(req(3, { dueAt: days(-5) })), false); // still open: not closed late
  assert.equal(isClosedLate(req(4, { outcome: "resolved", dueAt: null, closedAt: days(-1) })), false); // no due date
});

test("soon: open work due within 72 hours is flagged amber", () => {
  const board = openBoard([req(1, { dueAt: days(1) }), req(2, { dueAt: days(2.9) }), req(3, { dueAt: new Date(NOW.getTime() + 3 * 3_600_000) })], null, NOW);
  assert.deepEqual(board.rows.map((r) => [r.number, r.soon]), [[3, true], [1, true], [2, true]]);
  assert.equal(board.rows[1].dueText, "1 хоног үлдсэн");
});

test("rejects soon on late, far and undated requests", () => {
  const board = openBoard([req(1, { dueAt: days(-1) }), req(2, { dueAt: days(4) }), req(3, { dueAt: null })], null, NOW);
  assert.deepEqual(board.rows.map((r) => [r.number, r.soon]), [[1, false], [2, false], [3, false]]);
  const chatbot = openBoard([], bot({}, [late(7, 2)]), NOW);
  assert.equal(chatbot.rows[0].soon, false);
});

const CARD = "**Хүсэлт:** №8 Төлбөрийн тодорхойлолт\n**Оюутан:** —\n**Батлах дараалал:** Сургалтын алба\n**Хугацаа:** шат бүрт 2 ажлын өдөр\n\nЧатботын хүсэлт #53";

test("an unassigned card shows its «Батлах дараалал» instead of «Хариуцагчгүй»", () => {
  assert.equal(approvalChain(CARD), "Сургалтын алба");
  assert.equal(approvalChain("**Батлах дараалал:** Тэнхимийн эрхлэгч → Сургалтын алба\n"), "Тэнхимийн эрхлэгч → Сургалтын алба");
  const board = openBoard([req(1, { assignee: null, chain: "Сургалтын алба" }), req(2, { assignee: "Азжаргал", chain: "Сургалтын алба" })], null, NOW);
  const owners = Object.fromEntries(board.rows.map((r) => [r.number, r.assignee ?? r.office]));
  assert.deepEqual(owners, { 1: "Сургалтын алба", 2: "Азжаргал" }); // a named person still wins
});

test("rejects a card without the line (or with an empty one): no chain, so the row falls back to «Хариуцагчгүй»", () => {
  assert.equal(approvalChain("**Хүсэлт:** №8 Тодорхойлолт\nЧатботын хүсэлт #1"), null);
  assert.equal(approvalChain("**Батлах дараалал:**\n**Хугацаа:** 2"), null);
  assert.equal(approvalChain(null), null);
  const row = openBoard([req(1, { assignee: null })], null, NOW).rows[0];
  assert.equal(row.assignee ?? row.office, null);
  assert.match(read("src/components/OpenRequests.tsx"), /r\.assignee \?\? r\.office \?\? "Хариуцагчгүй"/);
});
