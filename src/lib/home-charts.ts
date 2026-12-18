// Pure maths for the home page's charts. No "server-only" and no runtime `@/` imports, so `npm test`
// can load it with plain Node.
import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import type { ChatbotDashboard } from "./chatbot/schema";
import type { StudentRequest } from "./kaneo/requests";

const ub = { in: tz("Asia/Ulaanbaatar") };

/** Today's (Ulaanbaatar) arrivals and decisions from Kaneo cards; used when the chatbot API is off. */
export function todayOf(cards: StudentRequest[], now: Date) {
  const day = (d: Date | null) => d !== null && format(d, "yyyy-MM-dd", ub) === format(now, "yyyy-MM-dd", ub);
  return {
    arrived: cards.filter((r) => day(r.createdAt)).length,
    resolved: cards.filter((r) => r.outcome === "resolved" && day(r.closedAt)).length,
    rejected: cards.filter((r) => r.outcome === "rejected" && day(r.closedAt)).length,
  };
}

/** Rejection reason codes a person chose (the rest are chatbot rules refusing at once, with no Kaneo card). */
export const STAFF_REJECTION_CODES = ["staff", "parent", "consent_lapsed"];

/**
 * The home tiles, all from the chatbot API. Rule refusals (Azaa turned them down at once; their card goes straight to
 * «Татгалзсан») are left out and counted on their own (`ruleRejected`). approved + rejected = the period's decisions
 * (ai + person). arrived counts requests sent in the period, approved / rejected / cancelled those decided or
 * cancelled in it (some sent earlier), so they need not add up to arrived.
 */
export function homeTiles(bot: ChatbotDashboard) {
  const { arrived, resolved, rejected, cancelled } = bot.totals;
  const staffRejected = bot.rejection_reasons
    .filter((r) => STAFF_REJECTION_CODES.includes(r.code))
    .reduce((n, r) => n + r.count, 0);
  const ruleRejected = rejected - staffRejected;
  const { auto, person } = bot.decided_by;
  // Rule refusals never reach the office (no Kaneo card), so they are left out of every tile and of the AI/staff split.
  if (ruleRejected < 0 || ruleRejected > auto) {
    return { arrived, approved: resolved, rejected, staffRejected, ruleRejected, cancelled, ai: auto, person };
  }
  return { arrived: arrived - ruleRejected, approved: resolved, rejected: staffRejected, staffRejected, ruleRejected, cancelled, ai: auto - ruleRejected, person };
}

/** Text naming the first chatbot count that does not add up with the others; null when they all agree. */
export function sumCheck(bot: ChatbotDashboard): string | null {
  const { arrived, resolved, rejected, overdue_open } = bot.totals;
  const decided = resolved + rejected;
  const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((n, r) => n + f(r), 0);
  const checks: [boolean, string][] = [
    [sum(bot.daily, (d) => d.arrived) === arrived, `өдөр бүрийн ирсэн ${sum(bot.daily, (d) => d.arrived)} ≠ ирсэн ${arrived}`],
    [sum(bot.daily, (d) => d.resolved + d.rejected) === decided, `өдөр бүрийн шийдсэн ${sum(bot.daily, (d) => d.resolved + d.rejected)} ≠ ${decided}`],
    [bot.decided_by.auto + bot.decided_by.person === decided, `Azaa AI + ажилтан ${bot.decided_by.auto + bot.decided_by.person} ≠ зөвшөөрсөн + татгалзсан ${decided}`],
    [bot.decision_time.count === decided, `шийдсэн хугацааны тоо ${bot.decision_time.count} ≠ ${decided}`],
    [sum(bot.by_type, (t) => t.arrived) === arrived, `төрлөөр ирсэн ${sum(bot.by_type, (t) => t.arrived)} ≠ ирсэн ${arrived}`],
    [bot.overdue.open.length <= overdue_open, `хоцорсон жагсаалт ${bot.overdue.open.length} > хоцорсон ${overdue_open}`],
    [homeTiles(bot).ruleRejected >= 0, `ажилтны татгалзал ${homeTiles(bot).staffRejected} > татгалзсан ${rejected}`],
  ];
  const bad = checks.find(([ok]) => !ok);
  return bad ? `Чатботын тоо зөрж байна: ${bad[1]}` : null;
}

/**
 * The four home tiles. «Татгалзсан» joins the staff refusals and the cancellations (both ended without approval); rule
 * refusals stay out, as in homeTiles. `open` is the backlog shown in the open list (all of it, not the period's), so
 * Зөвшөөрсөн + Татгалзсан + Шийдвэрлээгүй is not Ирсэн. Without the chatbot API `cancelled` is null and counts as 0.
 */
export function heroTiles(kpi: { arrived: number; approved: number; rejected: number; cancelled: number | null }, open: number) {
  return { arrived: kpi.arrived, approved: kpi.approved, rejected: kpi.rejected + (kpi.cancelled ?? 0), open };
}

/**
 * A type's arrivals as the «Ирсэн» tile counts them: less its rule refusals (rejected − staff_rejected). Older backends
 * send no `staff_rejected`; then the raw count stays (rule refusals included).
 */
export function officeArrived(t: ChatbotDashboard["by_type"][number]) {
  return t.staff_rejected === undefined ? t.arrived : Math.max(0, t.arrived - (t.rejected - t.staff_rejected));
}

/**
 * «Өнөөдөр» counted like the tiles: rule refusals left out, татгалзсан = staff refusals + cancellations. Older backends
 * send no `staff_rejected`; then the raw day stays (rule refusals in, cancellations out).
 */
export function officeToday({ arrived, resolved, rejected, staff_rejected, cancelled }: ChatbotDashboard["today"]) {
  if (staff_rejected === undefined) return { arrived, resolved, rejected };
  return { arrived: Math.max(0, arrived - (rejected - staff_rejected)), resolved, rejected: staff_rejected + (cancelled ?? 0) };
}

/**
 * «Хаана хүлээгдэж байна»: each office with its open requests, the №10s waiting for a group apart (`groups`, shown
 * «+N №10 групп» as on the tile) and how many of them are late (`overdue.by_office`). Null from an older backend.
 */
export function officeRows(bot: ChatbotDashboard) {
  if (!bot.open_by_office) return null;
  const late = new Map(bot.overdue.by_office.map((o) => [o.office, o.open_overdue]));
  return bot.open_by_office.map((o) => ({ office: o.office, count: o.count - o.groups, groups: o.groups, overdue: late.get(o.office) ?? 0 }));
}

export type SplitPart = { key: "ai" | "person" | "lapsed" | "cancelled" | "open"; label: string; count: number };

/**
 * The period's decisions and cancellations plus today's backlog: Azaa AI decided, a person decided (staff, a Kaneo card
 * move, a parent), the parent's consent never came (the system closed it: no one decided), cancelled (by the student,
 * or by Azaa on a №10 grade that cannot improve), or still open (`open`, the open list's total). It adds up to
 * Зөвшөөрсөн + Татгалзсан + Шийдвэрлээгүй, not to «Ирсэн»: decisions include older arrivals and the open list is
 * all-time (an exact split needs an arrival cohort from the backend). Rule refusals stay out, as in homeTiles.
 * `decided_by.auto` holds the lapsed ones too (no person), so they move out of Azaa AI.
 */
export function requestSplit(bot: ChatbotDashboard, open: number): { parts: SplitPart[]; total: number; ruleRejected: number } {
  const t = homeTiles(bot);
  const lapsedCount = bot.rejection_reasons.find((r) => r.code === "consent_lapsed")?.count ?? 0;
  const lapsed = lapsedCount <= t.ai ? lapsedCount : 0; // shortcut: if the counts disagree, leave them in Azaa AI (sumCheck shows it)
  const parts: SplitPart[] = [
    { key: "ai", label: "Azaa AI шийдсэн", count: t.ai - lapsed },
    { key: "person", label: "Ажилтан шийдсэн", count: t.person },
    { key: "lapsed", label: "Зөвшөөрөл ирээгүй", count: lapsed },
    { key: "cancelled", label: "Цуцалсан", count: t.cancelled },
    { key: "open", label: "Шийдвэрлээгүй", count: open },
  ];
  return { parts, total: parts.reduce((n, p) => n + p.count, 0), ruleRejected: t.ruleRejected };
}
