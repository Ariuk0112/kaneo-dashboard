// Pure maths for the home page's «Шийдвэрлээгүй хүсэлт» list. No "server-only" and no runtime `@/`
// imports, so `npm test` can load it with plain Node.
import { tz } from "@date-fns/tz";
import { differenceInCalendarDays, format, isAfter } from "date-fns";
import type { ChatbotDashboard } from "./chatbot/schema";
import type { StudentRequest } from "./kaneo/requests";

const ub = { in: tz("Asia/Ulaanbaatar") };
/** «Due soon» (amber) = within 72 h, the same as DUE_SOON_HOURS on /tasks (no runtime import, so plain Node can test it). */
const SOON_MS = 72 * 3_600_000;

/**
 * One line on the TV. PRIVACY: the TV hangs in a public office, so this type has no student name
 * or code on purpose: only the request number, type, status, staff assignee and lateness.
 */
export type OpenRow = {
  key: string;
  /** Kaneo card number; null for chatbot requests. */
  number: number | null;
  /** Chatbot request id (the staff page's and the scripts' #); null for a card the chatbot did not make. */
  requestId: number | null;
  type: string;
  status: string;
  /** Staff member holding a Kaneo card. */
  assignee: string | null;
  /** Office holding a chatbot request (an office, not a person). */
  office: string | null;
  overdue: boolean;
  /** Open, not late yet, due within 72 h (amber on the TV). */
  soon: boolean;
  /** MM/dd in Ulaanbaatar time. */
  due: string | null;
  dueText: string;
  dueMs: number | null;
};

/** Overdue = still open past its due date, or closed after it. */
export function isOverdue(r: StudentRequest, now: Date) {
  return r.dueAt !== null && isAfter(r.closedAt ?? now, r.dueAt);
}

/** Closed (resolved or rejected) after its due date. */
export function isClosedLate(r: StudentRequest) {
  return r.outcome !== "open" && r.dueAt !== null && r.closedAt !== null && isAfter(r.closedAt, r.dueAt);
}

/** The chatbot request id a chatbot Kaneo card names in its description («Чатботын хүсэлт #123»). */
export function chatbotRequestId(description: string | null): number | null {
  const m = /Чатботын хүсэлт #(\d+)/.exec(description ?? "");
  return m ? Number(m[1]) : null;
}

/** The «**Батлах дараалал:** …» line the chatbot writes into a card's description (chatbot-backend board.py), e.g. "Сургалтын алба". */
export function approvalChain(description: string | null): string | null {
  const m = /\*\*Батлах дараалал:\*\*[ \t]*(\S[^\n]*)/.exec(description ?? "");
  return m ? m[1].trim() : null;
}

function kaneoRow(r: StudentRequest, now: Date): OpenRow {
  const late = isOverdue(r, now);
  const daysLeft = r.dueAt ? differenceInCalendarDays(r.dueAt, now, ub) : null;
  return {
    key: `${r.number}-${r.createdAt.getTime()}`,
    number: r.number,
    requestId: r.botId,
    type: r.type,
    status: r.status,
    assignee: r.assignee,
    // No staff member on the card yet: name who approves it instead of «Хариуцагчгүй».
    office: r.chain,
    overdue: late,
    soon: !late && r.dueAt !== null && r.dueAt.getTime() - now.getTime() <= SOON_MS,
    due: r.dueAt ? format(r.dueAt, "MM/dd", ub) : null,
    dueText:
      daysLeft === null
        ? "Хугацаагүй"
        : late
          ? `${Math.max(1, -daysLeft)} хоног хэтэрсэн`
          : daysLeft === 0
            ? "Өнөөдөр дуусна"
            : `${daysLeft} хоног үлдсэн`,
    dueMs: r.dueAt?.getTime() ?? null,
  };
}

/**
 * The current backlog: every open Kaneo request (whatever the period) plus the chatbot's open ones.
 * `botCards` are the chatbot's own Kaneo cards: they give the chatbot rows (joined to the API by
 * request id) but never change `total` / `overdue`, which come from the API (`total` less the test cards). Rows are most overdue
 * first, then nearest due date, then those without a due date. With the API's `deciding_ids` (хэрэглэгчийн шийдвэр,
 * 2026-12-18) only what the office has to decide counts and is listed; the approved (waiting on InfoSys) and those
 * waiting on the student are `waiting`, side figures. So are the №10s waiting for their course's group
 * (`deciding_group_ids`): the office opens a group for them, it does not decide them one by one.
 */
export function openBoard(
  all: StudentRequest[],
  bot: ChatbotDashboard | null,
  now: Date,
  botCards: StudentRequest[] = [],
  /** Chatbot request ids of the open cards the dashboard hid as tests; the API still counts them as open. */
  testOpenIds: number[] = [],
) {
  const groups = new Set(bot?.deciding_group_ids ?? []);
  const deciding = bot?.deciding_ids ? new Set(bot.deciding_ids.filter((id) => !groups.has(id))) : null;
  const kaneoOpen = all.filter((r) => r.outcome === "open");
  const kaneoRows = kaneoOpen.map((r) => kaneoRow(r, now));

  const listed = bot?.overdue.open ?? [];
  const cut = !!bot && bot.totals.overdue_open > listed.length;
  // shortcut: a group №10 late past the API's 50 listed stays in `overdue`; exact once the API counts them apart
  const lateGroups = listed.filter((o) => groups.has(o.request_id)).length;
  const late = new Map(listed.filter((o) => !groups.has(o.request_id)).map((o) => [o.request_id, o]));
  const openCards = botCards.filter((r) => r.outcome === "open" && (!deciding || (r.botId !== null && deciding.has(r.botId))));
  const cardRows = openCards.map((r): OpenRow => {
    const row = kaneoRow(r, now);
    const o = r.botId === null ? undefined : late.get(r.botId);
    if (o) return { ...row, overdue: true, soon: false, due: format(new Date(o.due), "MM/dd", ub), dueText: `${Math.max(1, o.days_late)} хоног хэтэрсэн`, dueMs: new Date(o.due).getTime() };
    // shortcut: API lists max 50 late; past that a card's own due date decides, exact once the backend lists all open ids
    if (row.overdue && !cut) return { ...row, overdue: false, soon: false, due: null, dueText: "Хугацаагүй", dueMs: null };
    return row;
  });
  const carded = new Set(openCards.map((r) => r.botId));
  const botRows = [...late.values()]
    .filter((o) => !carded.has(o.request_id))
    .map(
      (o): OpenRow => ({
        key: `bot-${o.request_id}`,
        number: null,
        requestId: o.request_id,
        type: `№${o.number} ${o.title}`,
        status: "Чатбот",
        assignee: null,
        office: o.office,
        overdue: true,
        soon: false,
        due: format(new Date(o.due), "MM/dd", ub),
        dueText: `${Math.max(1, o.days_late)} хоног хэтэрсэн`,
        dueMs: new Date(o.due).getTime(),
      }),
    );

  const rows = [...kaneoRows, ...cardRows, ...botRows].sort(
    (a, b) =>
      (a.dueMs ?? Infinity) - (b.dueMs ?? Infinity) ||
      (a.number ?? Infinity) - (b.number ?? Infinity) ||
      a.key.localeCompare(b.key),
  );
  const office = (bot?.totals.open_deciding ?? deciding?.size ?? 0) - (bot?.totals.open_deciding_groups ?? groups.size);
  const counted = kaneoOpen.length + (deciding ? office : (bot?.totals.open ?? 0));
  // shortcut: tests among the approved / student-side ones stay in `waiting`; exact once the API flags tests
  const tests = deciding ? testOpenIds.filter((id) => deciding.has(id)).length : testOpenIds.length;
  // Taking the tests off never drops the total below the rows listed (an API total already below them stays: see `unlisted`).
  const total = bot ? Math.max(Math.min(rows.length, counted), counted - tests) : counted;
  return {
    total,
    overdue: kaneoRows.filter((r) => r.overdue).length + (bot ? bot.totals.overdue_open - lateGroups : 0),
    rows,
    /** >0: chatbot requests with no open card in Kaneo. <0: open chatbot cards the chatbot already closed. */
    unlisted: total - rows.length,
    /** Open, but not the office's to decide one by one: №10s waiting for a group, approved and waiting on InfoSys, or
     * waiting on the student; null without `deciding_ids`. */
    waiting:
      deciding && bot
        ? { groups: bot.totals.open_deciding_groups ?? groups.size, approved: bot.totals.open_approved ?? 0, student: bot.totals.open_student ?? 0 }
        : null,
  };
}

export function unlistedText(n: number): string | null {
  return n > 0 ? `Чатботын ${n} хүсэлт жагсаалтад ороогүй (Kaneo-д карт алга)` : n < 0 ? `Kaneo-д ${-n} чатбот карт хаагдаагүй үлдсэн` : null;
}
