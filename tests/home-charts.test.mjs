// Run with `npm test`. The home page's chart maths: pure, no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { heroTiles, homeTiles, officeArrived, officeRows, officeToday, requestSplit, sumCheck, todayOf } from "../src/lib/home-charts.ts";

/** The real 1-month answer (2026-12-05): 96 arrived, 9 approved, 59 rejected (8 by staff), 7 cancelled. */
const FEED = JSON.parse(readFileSync(new URL("./chatbot-dashboard.fixture.json", import.meta.url), "utf8"));
const feed = (over) => ({ ...structuredClone(FEED), ...over });

const NOW = new Date("2026-12-02T04:00:00Z"); // 12:00 in Ulaanbaatar
const card = (over) => ({ outcome: "open", createdAt: new Date("2026-11-01T00:00:00Z"), closedAt: null, ...over });

test("todayOf counts today's created and closed cards", () => {
  const cards = [
    card({ createdAt: new Date("2026-12-01T17:00:00Z") }), // 01:00 UB today
    card({ outcome: "resolved", closedAt: new Date("2026-12-02T02:00:00Z") }),
    card({ outcome: "rejected", closedAt: new Date("2026-12-02T03:00:00Z") }),
  ];
  assert.deepEqual(todayOf(cards, NOW), { arrived: 1, resolved: 1, rejected: 1 });
});

test("rejects yesterday's card", () => {
  const cards = [
    card({ createdAt: new Date("2026-12-01T15:00:00Z") }), // 23:00 UB yesterday
    card({ outcome: "resolved", closedAt: new Date("2026-12-01T15:59:00Z") }), // 23:59 UB yesterday
  ];
  assert.deepEqual(todayOf(cards, NOW), { arrived: 0, resolved: 0, rejected: 0 });
});

test("tiles: the chatbot totals with rule refusals left out", () => {
  const t = homeTiles(FEED);
  assert.deepEqual(t, { arrived: 45, approved: 9, rejected: 8, staffRejected: 8, ruleRejected: 51, cancelled: 7, ai: 7, person: 10 });
  assert.equal(t.ai + t.person, t.approved + t.rejected); // 17 шийдвэр
  assert.equal(sumCheck(FEED), null);
});

test("Ирсэн leaves out rule refusals", () => {
  const t = homeTiles(FEED); // 96 arrived, 51 refused by a rule at once
  assert.equal(t.arrived, FEED.totals.arrived - 51);
});

test("rejects reading Зөвшөөрсөн + Татгалзсан + Шийдвэрлээгүй as Ирсэн: a decision on an older arrival is in one, not the other", () => {
  // 12-05's 9 + 8 + 7 + 21 = 45 was a coincidence; 12-18 showed 16 + 23 + 48 = 87 next to Ирсэн 84.
  const older = feed({ totals: { ...FEED.totals, resolved: FEED.totals.resolved + 1 }, decided_by: { ...FEED.decided_by, person: FEED.decided_by.person + 1 } });
  const t = heroTiles(homeTiles(older), FEED.totals.open);
  assert.equal(t.arrived, 45);
  assert.equal(t.approved + t.rejected + t.open, 46);
  assert.equal(requestSplit(older, FEED.totals.open).total, 46);
});

/** One type with 3 rejected (1 by staff, 2 by a rule), one with none: 7 sent, 5 reached the office. */
const typed = (staff) => ({
  ...structuredClone(FEED),
  totals: { ...FEED.totals, arrived: 7, resolved: 0, rejected: 3, cancelled: 0 },
  decided_by: { auto: 2, person: 1 },
  rejection_reasons: [{ code: "debt", label: "Төлбөрийн өртэй", count: 2 }, { code: "staff", label: "Ажилтан татгалзсан", count: 1 }],
  by_type: [
    { number: "2", title: "Хичээл нэмүүлэх", arrived: 5, resolved: 0, rejected: 3, open: 0, ...(staff && { staff_rejected: 1 }) },
    { number: "8", title: "Төлбөрийн тодорхойлолт", arrived: 2, resolved: 0, rejected: 0, open: 2, ...(staff && { staff_rejected: 0 }) },
  ],
});

test("«Хамгийн их ирсэн» leaves rule refusals out per type, so the types add up to Ирсэн", () => {
  const bot = typed(true);
  assert.deepEqual(bot.by_type.map(officeArrived), [3, 2]);
  assert.equal(bot.by_type.map(officeArrived).reduce((n, v) => n + v, 0), homeTiles(bot).arrived); // 5
});

test("rejects counting rule refusals as arrivals of a type (an older backend without staff_rejected keeps the raw count)", () => {
  const bot = typed(false);
  assert.deepEqual(bot.by_type.map(officeArrived), [5, 2]); // 7 > Ирсэн 5: what the TV showed (113 > 84)
  assert.notEqual(bot.by_type.map(officeArrived).reduce((n, v) => n + v, 0), homeTiles(bot).arrived);
});

test("«Өнөөдөр» counts like the tiles: rule refusals out, cancellations in Татгалзсан", () => {
  // 5 sent today, 2 refused (1 by a rule, 1 by staff), 1 cancelled
  assert.deepEqual(officeToday({ arrived: 5, resolved: 0, rejected: 2, open: 9, staff_rejected: 1, cancelled: 1 }), { arrived: 4, resolved: 0, rejected: 2 });
  assert.deepEqual(officeToday({ arrived: 1, resolved: 0, rejected: 1, open: 0, staff_rejected: 0, cancelled: 0 }), { arrived: 0, resolved: 0, rejected: 0 });
});

test("rejects today's rule refusals as arrivals / rejections (an older backend keeps the raw day)", () => {
  assert.deepEqual(officeToday({ arrived: 1, resolved: 0, rejected: 1, open: 0 }), { arrived: 1, resolved: 0, rejected: 1 });
});

test("rejects leaving out rule refusals when they do not add up (counts as sent)", () => {
  const bad = homeTiles(feed({ rejection_reasons: [{ code: "staff", label: "Ажилтан", count: 60 }] }));
  assert.equal(bad.arrived, 96); // unreliable split: nothing is subtracted
  assert.equal(bad.rejected, 59);
});

test("rejects a feed where decided_by does not add up to resolved + rejected", () => {
  assert.match(sumCheck(feed({ decided_by: { auto: 58, person: 11 } })), /Azaa AI \+ ажилтан 69 ≠ зөвшөөрсөн \+ татгалзсан 68/);
  assert.match(sumCheck(feed({ decision_time: { ...FEED.decision_time, count: 67 } })), /67 ≠ 68/);
});

test("staff rejections equal staff + parent + consent_lapsed reason counts", () => {
  const reasons = [
    { code: "debt", label: "Төлбөрийн өртэй", count: 40 },
    { code: "staff", label: "Ажилтан", count: 3 },
    { code: "parent", label: "Эцэг эх", count: 2 },
    { code: "consent_lapsed", label: "Зөвшөөрөл", count: 1 },
  ];
  const t = homeTiles(feed({ rejection_reasons: reasons }));
  assert.equal(t.staffRejected, 6); // debt is a rule, not a person
  assert.equal(t.ruleRejected, 59 - 6);
});

test("rejects negative rule refusals", () => {
  const bad = feed({ rejection_reasons: [{ code: "staff", label: "Ажилтан", count: 60 }] });
  assert.equal(homeTiles(bad).ruleRejected, -1);
  assert.match(sumCheck(bad), /ажилтны татгалзал 60 > татгалзсан 59/);
});

test("daily arrivals add up to totals.arrived", () => {
  assert.equal(FEED.daily.reduce((n, d) => n + d.arrived, 0), FEED.totals.arrived);
  assert.equal(FEED.by_type.reduce((n, t) => n + t.arrived, 0), FEED.totals.arrived);
  assert.ok(FEED.overdue.open.length <= FEED.totals.overdue_open);
});

test("rejects a daily series that over-counts arrivals", () => {
  const daily = FEED.daily.map((d, i) => (i === 0 ? { ...d, arrived: d.arrived + 1 } : d));
  assert.match(sumCheck(feed({ daily })), /өдөр бүрийн ирсэн 97 ≠ ирсэн 96/);
  const types = FEED.by_type.map((t, i) => (i === 0 ? { ...t, arrived: t.arrived - 1 } : t));
  assert.match(sumCheck(feed({ by_type: types })), /төрлөөр ирсэн 95 ≠ ирсэн 96/);
  const late = { ...FEED.overdue, open: [...FEED.overdue.open, ...FEED.overdue.open, ...FEED.overdue.open] };
  assert.match(sumCheck(feed({ overdue: late })), /хоцорсон жагсаалт 3 > хоцорсон 2/);
});

test("hero tiles: Татгалзсан = staff refusals + cancellations", () => {
  const t = heroTiles(homeTiles(FEED), FEED.totals.open);
  assert.deepEqual(t, { arrived: 45, approved: 9, rejected: 15, open: 21 }); // 8 by staff + 7 cancelled
});

test("hero tiles never count rule refusals in Татгалзсан, and a missing cancelled count adds nothing", () => {
  const t = heroTiles(homeTiles(FEED), FEED.totals.open);
  assert.notEqual(t.rejected, FEED.totals.rejected + FEED.totals.cancelled); // 59 + 7 would include the 51 rule refusals
  assert.equal(heroTiles({ arrived: 5, approved: 2, rejected: 1, cancelled: null }, 2).rejected, 1);
});

test("request split adds up to Зөвшөөрсөн + Татгалзсан + Шийдвэрлээгүй: AI + ажилтан + зөвшөөрөл ирээгүй + цуцалсан + шийдвэрлээгүй", () => {
  const split = requestSplit(FEED, FEED.totals.open);
  assert.deepEqual(split.parts.map((p) => [p.key, p.count]), [["ai", 6], ["person", 10], ["lapsed", 1], ["cancelled", 7], ["open", 21]]);
  const t = heroTiles(homeTiles(FEED), FEED.totals.open);
  assert.equal(split.total, t.approved + t.rejected + t.open); // 45
  assert.equal(split.ruleRejected, 51);
});

test("the ring keeps every open request: the office's own, the №10 groups, the approved, the student's", () => {
  // The TV on 12-18: the ring had dropped the open ones the tile no longer counts (51 = … + 11 only).
  const bot = feed({
    totals: { ...FEED.totals, open: 55, open_deciding: 37, open_deciding_groups: 26, open_approved: 11, open_student: 7 },
    deciding_ids: Array.from({ length: 37 }, (_, i) => i + 1),
    deciding_group_ids: Array.from({ length: 26 }, (_, i) => i + 12),
  });
  const split = requestSplit(bot, 11);
  assert.deepEqual(split.parts.slice(4).map((p) => [p.key, p.count]), [["open", 11], ["groups", 26], ["approved", 11], ["student", 7]]);
  assert.equal(split.open, 55); // every open request, as «Хаана хүлээгдэж байна» counts them
  assert.equal(split.closed, split.parts.slice(0, 4).reduce((n, p) => n + p.count, 0));
  assert.equal(split.total, split.closed + split.open);
});

test("rejects a ring of the office's open only (an older backend has no other open parts: all open is `open`)", () => {
  const split = requestSplit(FEED, FEED.totals.open);
  assert.equal(split.parts.length, 5);
  assert.equal(split.open, FEED.totals.open);
});

test("rejects counting a lapsed consent as an Azaa AI decision, and rule refusals anywhere in the split", () => {
  const split = requestSplit(FEED, FEED.totals.open);
  assert.equal(split.parts.find((p) => p.key === "ai").count, homeTiles(FEED).ai - 1); // the 1 lapsed moved out
  assert.ok(!split.parts.some((p) => p.count === 51));
  // more lapsed than Azaa AI decisions cannot be right: nothing moves, never a negative count
  const odd = requestSplit(feed({ rejection_reasons: FEED.rejection_reasons.map((r) => (r.code === "consent_lapsed" ? { ...r, count: 99 } : r)) }), 0);
  assert.ok(odd.parts.every((p) => p.count >= 0));
});

/** The TV on 2026-12-18 14:18: «Хаана хүлээгдэж байна · 55». */
const TV_1418 = {
  open_by_office: [
    { office: "Сургалтын алба", count: 32, groups: 26 },
    { office: "Бүртгэл, чанарын алба", count: 10, groups: 0 },
    { office: "Ректорын туслах", count: 6, groups: 0 },
    { office: "Чөлөөлөх тушаал хүлээж буй", count: 6, groups: 0 },
    { office: "Оюутан", count: 1, groups: 0 },
  ],
  overdue: {
    open: [],
    by_office: [
      { office: "Сургалтын алба", open_overdue: 1, closed_late: 0 },
      { office: "Бүртгэл, чанарын алба", open_overdue: 1, closed_late: 0 },
    ],
  },
};

test("«Хаана хүлээгдэж байна»: the №10 groups are a row of their own, and the rows add up to the title (55)", () => {
  const rows = officeRows(feed(TV_1418));
  assert.deepEqual(rows, [
    { office: "№10 групп хүлээж буй", count: 26, overdue: 0 },
    { office: "Бүртгэл, чанарын алба", count: 10, overdue: 1 },
    { office: "Ректорын туслах", count: 6, overdue: 0 },
    { office: "Сургалтын алба", count: 6, overdue: 1 },
    { office: "Чөлөөлөх тушаал хүлээж буй", count: 6, overdue: 0 },
    { office: "Оюутан", count: 1, overdue: 0 },
  ]);
  assert.equal(rows.reduce((n, o) => n + o.count, 0), 55);
});

test("rejects rows that leave the №10 groups out (the TV's 6 + 10 + 6 + 6 + 1 = 29 of 55)", () => {
  const rows = officeRows(feed(TV_1418));
  assert.notEqual(rows.filter((o) => o.office !== "№10 групп хүлээж буй").reduce((n, o) => n + o.count, 0), 55);
});

test("a late group №10 is the group row's late one, not its office's", () => {
  const late = { request_id: 104, number: "10", title: "Голч ахиулах", office: "Сургалтын алба", due: "2026-12-10T00:00:00+08:00", days_late: 8 };
  const bot = feed({ ...TV_1418, deciding_ids: [104], deciding_group_ids: [104], overdue: { ...TV_1418.overdue, open: [late] } });
  const rows = officeRows(bot);
  assert.equal(rows.find((o) => o.office === "№10 групп хүлээж буй").overdue, 1);
  assert.equal(rows.find((o) => o.office === "Сургалтын алба").overdue, 0);
});

test("rejects the office card without the API's open_by_office (the reasons card stays)", () => {
  assert.equal(officeRows(FEED), null);
});
