import "server-only";
import { tz } from "@date-fns/tz";
import { format, isAfter, startOfDay, subDays } from "date-fns";
import { connection } from "next/server";
import { getChatbotDashboard } from "@/lib/chatbot/client";
import { homeTiles, officeArrived, officeRows, officeToday, requestSplit, STAFF_REJECTION_CODES, sumCheck, todayOf } from "@/lib/home-charts";
import { getStudentRequests } from "@/lib/kaneo/requests";
import { openBoard } from "@/lib/open-requests";

/** All dates are grouped by Ulaanbaatar local time. */
const ub = { in: tz("Asia/Ulaanbaatar") };

export const PERIODS = {
  "7d": { label: "7 хоног", days: 7 },
  "1m": { label: "1 сар", days: 30 },
  "6m": { label: "6 сар", days: 182 },
} as const;
export type PeriodKey = keyof typeof PERIODS;

export type Ranked = { label: string; value: number };

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

export async function getDashboard(period: PeriodKey) {
  const { requests: kaneo, fetchedAt, project, testOpenIds } = await getStudentRequests();
  const status = await getChatbotDashboard(period);
  const bot = typeof status === "object" ? status : null;
  await connection(); // the rest depends on the current time, so run it per request
  const now = new Date();

  // When the chatbot API answers, every count comes from it and the Kaneo cards only feed the open
  // list (`botCards`); while it is unset or failing, the cards are counted instead.
  const cards = bot ? [] : kaneo;
  const botCards = bot ? kaneo : [];

  const from = startOfDay(subDays(now, PERIODS[period].days - 1), ub);
  const requests = cards.filter((r) => !isAfter(from, r.createdAt));
  const tiles = bot ? homeTiles(bot) : null;
  const open = openBoard(cards, bot, now, botCards, testOpenIds); // the current backlog, whatever the period (open-requests.ts)

  return {
    period,
    /** When the data was last loaded from Kaneo / the chatbot API, and from which project. */
    loaded: {
      fetchedAt: format(fetchedAt, "HH:mm", ub),
      project,
      chatbotAt: bot ? format(new Date(bot.generated_at), "HH:mm", ub) : null,
      /** Why the chatbot API was not used, when it should have been. */
      chatbotProblem: status === "error" || status === "denied" ? status : null,
      /** Which chatbot counts do not add up with each other (shown, never patched over). */
      chatbotMismatch: bot ? sumCheck(bot) : null,
    },
    today: bot ? officeToday(bot.today) : todayOf(kaneo, now),
    /** Every request that reached the office by how it ended (requestSplit), adding up to «Ирсэн»; null without the API. */
    decided: bot && requestSplit(bot, open.total),
    /** The four tiles; without the API the cards give arrived / approved (done) / rejected, and no split or cancelled. */
    kpi: tiles ?? {
          arrived: requests.length,
          approved: requests.filter((r) => r.outcome === "resolved").length,
          rejected: requests.filter((r) => r.outcome === "rejected").length,
          staffRejected: null as number | null,
          ruleRejected: null as number | null,
          cancelled: null as number | null,
        },
    topTypes: rank([
      ...requests.map((r) => ({ label: r.type, value: 1 })),
      ...(bot?.by_type ?? []).map((t) => ({ label: `№${t.number} ${t.title}`, value: officeArrived(t) })),
    ]),
    /** «Хаана хүлээгдэж байна» (officeRows); null without the API's `open_by_office`: the reasons card instead. */
    offices: bot ? officeRows(bot) : null,
    // Counts per reason; one request can have several, so they may add up to more than `rejected`.
    rejectReasons: rank([
      ...requests.flatMap((r) => r.rejectReasons.map((label) => ({ label, value: 1 }))),
      // Only the rule refusals' reasons: staff rejections are the «Татгалзсан» tile, rule ones are left out of it.
      ...(bot?.rejection_reasons ?? []).filter((r) => !STAFF_REJECTION_CODES.includes(r.code)).map((r) => ({ label: r.label, value: r.count })),
    ]),
    open,
  };
}

export type OpenBoard = Dashboard["open"];

/** Top 5 labels by summed value. */
function rank(items: Ranked[], top = 5): Ranked[] {
  const totals = new Map<string, number>();
  for (const { label, value } of items) totals.set(label, (totals.get(label) ?? 0) + value);
  return [...totals]
    .map(([label, value]) => ({ label, value }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, top);
}
