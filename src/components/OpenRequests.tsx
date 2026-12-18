import clsx from "clsx";
import type { OpenBoard } from "@/lib/dashboard";
import { unlistedText, type OpenRow } from "@/lib/open-requests";
import { AutoScroll } from "./AutoScroll";

/**
 * Requests that are not done yet: the goal of the home page is to see what is NOT resolved, big.
 * PRIVACY: public office TV, so rows carry no student name or code (see OpenRow). Look: the original white card (d9ba140).
 */
export function OpenRequests({ board }: { board: OpenBoard }) {
  const { total, overdue, rows, unlisted, waiting } = board;
  const note = unlistedText(unlisted);

  return (
    <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.5em] bg-raised shadow-home-card">
      <div className="flex h-[5em] shrink-0 items-center justify-between gap-[1em] border-b border-home-line px-[1.62em]">
        <Stat as="h2" label="Шийдвэрлээгүй" value={total} />
        {overdue > 0 ? (
          <p className="flex shrink-0 items-center gap-[0.45em] rounded-full bg-late-soft px-[0.73em] py-[0.36em] text-[1.6em] font-bold text-late">
            <span aria-hidden className="size-[0.55em] rounded-full bg-late" />
            {overdue} хугацаа хэтэрсэн
          </p>
        ) : (
          total > 0 && <p className="text-[1.6em] font-semibold text-done">Хугацаа хэтэрсэн алга</p>
        )}
      </div>
      {waiting && (waiting.groups > 0 || waiting.approved > 0 || waiting.student > 0) && (
        <p className="flex shrink-0 flex-wrap gap-x-[0.8em] border-b border-home-line px-[1.62em] py-[0.35em] text-[1.45em] leading-tight text-home-muted">
          <span>Үүнээс гадна:</span>
          {waiting.groups > 0 && (
            <span>
              №10 групп хүлээж буй <b className="text-home-ink">{waiting.groups}</b>
            </span>
          )}
          <span>
            зөвшөөрсөн, бүртгэл хүлээж буй <b className="text-home-ink">{waiting.approved}</b>
          </span>
          <span>
            оюутныг хүлээж буй <b className="text-home-ink">{waiting.student}</b>
          </span>
        </p>
      )}

      {total === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[0.4em] text-[2.25em] font-semibold text-home-muted">
          <svg className="size-[2em] text-done" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <path d="M22 4 12 14.01l-3-3" />
          </svg>
          <p>Шийдвэрлээгүй хүсэлт алга</p>
        </div>
      ) : rows.length === 0 ? (
        <p className="flex min-h-0 flex-1 items-center justify-center text-[2em] text-home-muted">Жагсаалтад харуулах хүсэлт алга</p>
      ) : (
        <AutoScroll>
          {rows.map((r) => (
            <Row key={r.key} r={r} />
          ))}
        </AutoScroll>
      )}
      {total > 0 && note && <p className="shrink-0 truncate border-t border-home-line px-[1.4em] py-[0.35em] text-[1.45em] text-home-muted">{note}</p>}
    </section>
  );
}

/** The meaning comes first, then the number. */
function Stat({ label, value, as: Label }: { label: string; value: number; as: "h2" | "p" }) {
  return (
    <div className="flex min-w-0 items-baseline gap-[0.93em]">
      <Label className="truncate text-[1.74em] font-semibold">{label}</Label>
      <span className="text-[2.17em] font-bold leading-none tabular-nums">{value}</span>
      {/* the backlog right now, whatever period the tiles above count */}
      <span className="text-[1.6em] text-home-muted">одоо</span>
    </div>
  );
}

/** Status colour, always with the words: late red, due within 72 h amber, otherwise blue; no due date grey. */
function tone(r: OpenRow) {
  if (r.overdue) return { text: "text-late", dot: "bg-late" };
  if (r.soon) return { text: "text-amber", dot: "bg-amber" };
  if (r.due) return { text: "text-home-blue", dot: "bg-home-blue" };
  return { text: "text-home-muted", dot: "bg-home-muted" };
}

/** The original row: «#number type» and the lateness on top, then who holds it, the Kaneo status pill and the due date. */
function Row({ r }: { r: OpenRow }) {
  const owner = r.assignee ?? r.office ?? "Хариуцагчгүй";
  const t = tone(r);
  return (
    <li className="flex h-[6.1em] flex-col justify-center gap-[0.3em] border-b border-home-line px-[1.62em]">
      <div className="flex items-baseline justify-between gap-[1em]">
        <p title={r.type} className="min-w-0 truncate text-[1.74em] font-semibold leading-tight">
          <span className="text-home-muted">{r.requestId !== null ? `#${r.requestId}` : r.number === null ? "Чатбот" : `#${r.number}`} </span>
          {r.type}
        </p>
        <p className={clsx("flex max-w-[45%] shrink-0 items-center gap-[0.42em] text-[1.74em] font-semibold leading-tight", t.text)}>
          <span aria-hidden className={clsx("size-[0.5em] shrink-0 rounded-full", t.dot)} />
          <span className="truncate">{r.dueText}</span>
        </p>
      </div>
      <div className="flex items-center justify-between gap-[1em] text-[1.6em] leading-tight">
        <p className="flex min-w-0 items-center gap-[0.5em]">
          <span title={owner} className="min-w-0 truncate text-home-muted">
            {owner}
          </span>
          {r.number !== null && (
            <span title={r.status} className="max-w-[12em] shrink-0 truncate rounded-full bg-home-blue-soft px-[0.6em] py-[0.1em] text-[1.12em] font-medium text-home-blue">
              {r.status}
            </span>
          )}
        </p>
        {r.due && <p className="shrink-0 text-home-muted">Дуусах {r.due}</p>}
      </div>
    </li>
  );
}
