import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { env } from "@/lib/env";
import { approvalChain, chatbotRequestId } from "@/lib/open-requests";
import { KANEO_REVALIDATE_SECONDS } from "@/lib/timing";
import { getActivities, getAllTasks, getProjects, type KaneoActivity, type KaneoTask } from "./client";

/** A student request, simplified from a Kaneo task. */
export type StudentRequest = {
  /** Kaneo project name. */
  project: string;
  number: number | null;
  /** The task title, e.g. "№8 Төлбөрийн тодорхойлолт — Овог Нэр (B24FM1234)". */
  title: string;
  /** Board column name, e.g. "Шалгаж байна". */
  status: string;
  assignee: string | null;
  type: string;
  outcome: "resolved" | "rejected" | "open";
  rejectReasons: string[];
  createdAt: Date;
  closedAt: Date | null;
  /** False when the task arrived in Kaneo already closed, so its processing time is unknown. */
  durationKnown: boolean;
  dueAt: Date | null;
  /** Chatbot request id from the card description; null for app cards. */
  botId: number | null;
  /** «Батлах дараалал» from the card description (who approves it), e.g. "Сургалтын алба"; null when the card has none. */
  chain: string | null;
};

/** Red labels are rejection reasons ("Баримт дутуу", …). */
const REJECT_LABEL_COLOR = "red";

// `eventData` is untyped in the API spec; this is its shape for status changes.
const statusChange = z.object({ newStatus: z.string() });

/**
 * The request type line the request form writes into the description:
 * "**Хүсэлтийн төрөл:** …" (old form) or "**Хүсэлт:** …" (СЭЗИС app).
 */
function requestType(task: KaneoTask): string | null {
  const match = /\*\*(?:Хүсэлтийн төрөл|Хүсэлт):\*\*\s*(.+)/.exec(task.description ?? "");
  return match ? match[1].trim() : null;
}

function isTestSubmission(task: KaneoTask): boolean {
  const text = `${task.title} ${task.description ?? ""}`.toLowerCase();
  return env.testMarkers.some((marker) => text.includes(marker));
}

/** The last time the task was moved to done/rejected. */
function lastClose(activity: KaneoActivity[]) {
  return activity
    .filter((a) => a.type === "status_changed")
    .map((a) => ({ ...a, change: statusChange.safeParse(a.eventData).data }))
    .filter((a) => a.change?.newStatus === "done" || a.change?.newStatus === "rejected")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
}

function toStudentRequest(
  project: string,
  task: KaneoTask,
  activity: KaneoActivity[],
  columns: Record<string, string>,
): StudentRequest {
  const outcome = task.status === "done" ? "resolved" : task.status === "rejected" ? "rejected" : "open";
  const statusClose = outcome === "open" ? undefined : lastClose(activity);
  // Some integrations (e.g. the СЭЗИС app) create tasks directly in a final column, with no
  // status change logged. Then the "created" entry is the best close time we have.
  const close = statusClose ?? (outcome === "open" ? undefined : activity.find((a) => a.type === "created"));

  return {
    project,
    number: task.number,
    title: task.title,
    status: columns[task.status] ?? task.status,
    assignee: task.assigneeName ?? null,
    type: requestType(task) ?? "Тодорхойгүй",
    outcome,
    rejectReasons: task.labels.filter((l) => l.color === REJECT_LABEL_COLOR).map((l) => l.name),
    createdAt: new Date(task.createdAt),
    closedAt: close ? new Date(close.createdAt) : outcome === "open" ? null : new Date(task.createdAt),
    durationKnown: statusClose !== undefined,
    dueAt: task.dueDate ? new Date(task.dueDate) : null,
    botId: chatbotRequestId(task.description ?? null),
    chain: approvalChain(task.description ?? null),
  };
}

/** Tag on the cached Kaneo data; `updateTag(KANEO_CACHE_TAG)` forces a fresh load. */
export const KANEO_CACHE_TAG = "kaneo";

/**
 * All real student requests of the one project KANEO_PROJECT_ID («Chatbot prod») in the Kaneo workspace,
 * plus when they were fetched and the project's name and card count.
 * Cached on the server for KANEO_REVALIDATE_SECONDS (src/lib/timing.ts), so Kaneo is called at most that often.
 */
export async function getStudentRequests() {
  "use cache";
  cacheLife({ stale: 30, revalidate: KANEO_REVALIDATE_SECONDS, expire: 24 * 3600 });
  cacheTag(KANEO_CACHE_TAG);

  const projects = (await getProjects(env.KANEO_WORKSPACE_ID)).filter((p) => p.id === env.KANEO_PROJECT_ID);
  if (projects.length === 0) throw new Error("Kaneo: KANEO_PROJECT_ID not in workspace");
  const perProject = await Promise.all(
    projects.map(async (p) => {
      const board = await getAllTasks(p.id);
      // tasks without a request type are internal work, not student requests
      const requests = board.tasks.filter((t) => t.status !== "archived" && requestType(t) !== null);
      const tests = requests.filter(isTestSubmission);
      return {
        name: p.name,
        columns: board.columns,
        tasks: requests.filter((t) => !isTestSubmission(t)),
        // The chatbot API counts these as open (it has no test flag), so the open total subtracts them.
        testOpenIds: tests
          .filter((t) => t.status !== "done" && t.status !== "rejected")
          .map((t) => chatbotRequestId(t.description ?? null))
          .filter((id) => id !== null),
      };
    }),
  );
  const tasks = perProject.flatMap((p) => p.tasks.map((task) => ({ project: p.name, columns: p.columns, task })));
  const activities = await getActivities(tasks.map((t) => t.task.id));

  return {
    requests: tasks.map(({ project, task, columns }, i) => toStudentRequest(project, task, activities[i], columns)),
    fetchedAt: new Date(),
    project: { name: perProject[0].name, count: perProject[0].tasks.length },
    /** Chatbot request ids of the open cards hidden as test submissions (KANEO_TEST_MARKERS). */
    testOpenIds: perProject.flatMap((p) => p.testOpenIds),
  };
}
