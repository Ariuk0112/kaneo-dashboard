// Run with `npm test`. Never calls Kaneo or the chatbot: only the fixture and fixed strings.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chatbotDashboardSchema } from "../src/lib/chatbot/schema.ts";
import { signatureMatches } from "../src/lib/kaneo/signature.ts";
import { officeRows } from "../src/lib/home-charts.ts";
import { openBoard } from "../src/lib/open-requests.ts";

const fixture = JSON.parse(readFileSync(new URL("./chatbot-dashboard.fixture.json", import.meta.url), "utf8"));

test("the contract's response shape parses", () => {
  const parsed = chatbotDashboardSchema.parse(fixture);
  assert.equal(parsed.totals.overdue_open, 2);
  assert.equal(parsed.overdue.open[0].request_id, 42);
  // newer backends add today's / each type's staff rejections and today's cancellations
  const today = { ...fixture.today, staff_rejected: 1, cancelled: 2 };
  assert.deepEqual(chatbotDashboardSchema.parse({ ...fixture, today }).today, today);
  assert.equal(parsed.today.staff_rejected, undefined);
  // and who the open ones wait on, with the office's ids
  const totals = { ...fixture.totals, open_deciding: 1, open_approved: 2, open_student: 0 };
  const newer = chatbotDashboardSchema.parse({ ...fixture, totals, deciding_ids: [42] });
  assert.deepEqual([newer.totals.open_deciding, newer.totals.open_approved, newer.deciding_ids], [1, 2, [42]]);
  assert.equal(parsed.deciding_ids, undefined);
  // and the №10s waiting for a group among the office's
  const grouped = chatbotDashboardSchema.parse({ ...fixture, totals: { ...totals, open_deciding_groups: 1 }, deciding_ids: [42], deciding_group_ids: [42] });
  assert.deepEqual([grouped.totals.open_deciding_groups, grouped.deciding_group_ids], [1, [42]]);
  // and where the open ones wait
  const offices = [{ office: "Сургалтын алба", count: 3, groups: 1 }];
  assert.deepEqual(chatbotDashboardSchema.parse({ ...fixture, open_by_office: offices }).open_by_office, offices);
  assert.equal(parsed.open_by_office, undefined);
});

test("an office the backend sends as null parses as «Тодорхойгүй», everywhere it appears", () => {
  const late = { ...fixture.overdue.open[0], office: null };
  const answer = {
    ...fixture,
    overdue: { open: [late], by_office: [{ office: null, open_overdue: 1, closed_late: 0 }] },
    open_by_office: [{ office: null, count: 1, groups: 0 }],
  };
  const parsed = chatbotDashboardSchema.parse(answer); // before: a ZodError, and the TV on Kaneo only
  assert.equal(parsed.overdue.open[0].office, "Тодорхойгүй");
  assert.equal(parsed.overdue.by_office[0].office, "Тодорхойгүй");
  assert.equal(parsed.open_by_office[0].office, "Тодорхойгүй");
  // and it renders: the late row and the office card name it
  assert.equal(openBoard([], parsed, new Date("2026-12-18T04:00:00Z")).rows[0].office, "Тодорхойгүй");
  assert.deepEqual(officeRows(parsed), [{ office: "Тодорхойгүй", count: 1, groups: 0, overdue: 1 }]);
});

test("accepts an explicit AI resolution breakdown without treating auto decisions as AI", () => {
  assert.equal(chatbotDashboardSchema.parse(fixture).decided_by.ai_resolved, undefined);
  const decided_by = { ...fixture.decided_by, ai_resolved: 2 };
  assert.equal(chatbotDashboardSchema.parse({ ...fixture, decided_by }).decided_by.ai_resolved, 2);
});

test("keeps staff decision reasons when the service supplies their aggregate", () => {
  const staff_rejection_reasons = [{ label: "Баримт дутуу", count: 2 }];
  const parsed = chatbotDashboardSchema.parse({ ...fixture, staff_rejection_reasons });
  assert.deepEqual(parsed.staff_rejection_reasons, staff_rejection_reasons);
});

test("a changed shape is refused, not shown half-read", () => {
  assert.equal(chatbotDashboardSchema.safeParse({ ...fixture, totals: { arrived: 1 } }).success, false);
  assert.equal(chatbotDashboardSchema.safeParse({ ...fixture, daily: [{ date: "19/11", arrived: 0, resolved: 0, rejected: 0 }] }).success, false);
  assert.equal(chatbotDashboardSchema.safeParse({ ...fixture, decided_by: { auto: -1, person: 0 } }).success, false);
  const late = { ...fixture.overdue.open[0], due: "16/11/2026" };
  assert.equal(chatbotDashboardSchema.safeParse({ ...fixture, overdue: { ...fixture.overdue, open: [late] } }).success, false);
});

// The same signing Kaneo does in apps/api/src/plugins/generic-webhook/client.ts.
const body = JSON.stringify({ event: "task.status_changed", data: { taskId: "t1", title: "Чөлөө" } });
const sign = (secret, text) => createHmac("sha256", secret).update(text).digest("hex");

test("Kaneo's signature is accepted", () => {
  assert.equal(signatureMatches("s3cret", body, sign("s3cret", body)), true);
  assert.equal(signatureMatches("s3cret", body, ` ${sign("s3cret", body).toUpperCase()} `), true);
});

test("unsigned, wrongly signed, altered or unconfigured deliveries are refused", () => {
  assert.equal(signatureMatches("s3cret", body, null), false);
  assert.equal(signatureMatches("s3cret", body, ""), false);
  assert.equal(signatureMatches("s3cret", body, sign("other", body)), false);
  assert.equal(signatureMatches("s3cret", body + " ", sign("s3cret", body)), false);
  assert.equal(signatureMatches("s3cret", body, sign("s3cret", body).slice(0, 10)), false);
  assert.equal(signatureMatches("", body, sign("", body)), false);
});
