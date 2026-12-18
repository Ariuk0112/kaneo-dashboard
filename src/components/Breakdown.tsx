import type { Dashboard } from "@/lib/dashboard";

/**
 * Two cards side by side: the top request types (bars) and «Хаана хүлээгдэж байна» (every open request by who must act
 * now, `data.offices`), the rule refusals' reasons a small line under it when there are any; from an older backend,
 * the top rejection reasons as before. Rows are counted to fit the TV card (4 types, 5 offices, 3 reasons); a name is
 * one line with «…», a reason at most two lines. Look: the original «Хүсэлтийн задаргаа» lists (d9ba140): a coloured
 * dot before each title, blue for types, red for reasons.
 */
export function Breakdown({ data }: { data: Dashboard }) {
  const types = data.topTypes.slice(0, 4);
  const reasons = data.rejectReasons.slice(0, 3);
  const max = Math.max(1, ...types.map((t) => t.value));

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-[1.39em]">
      <section className="flex min-h-0 min-w-0 flex-col gap-[0.7em] overflow-hidden rounded-[1.5em] bg-raised px-[1.39em] py-[1.16em] shadow-home-card">
        <Title dot="bg-home-blue">Хамгийн их ирсэн</Title>
        {types.length === 0 ? (
          <Empty />
        ) : (
          <ul className="flex flex-col gap-[0.6em]">
            {types.map((t) => (
              <li key={t.label} className="flex flex-col gap-[0.23em]">
                <div className="flex items-baseline justify-between gap-[0.7em]">
                  <span title={t.label} className="min-w-0 truncate text-[1.6em] leading-tight">
                    {t.label}
                  </span>
                  <b className="shrink-0 text-[1.74em] leading-tight text-home-blue">{t.value}</b>
                </div>
                <div aria-hidden className="h-[0.35em] rounded-full bg-home-line">
                  <div className="h-full rounded-full bg-linear-to-r from-home-blue-light to-home-blue" style={{ width: `${(t.value / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.offices ? (
        <Offices offices={data.offices} reasons={reasons} />
      ) : (
        <section className="flex min-h-0 min-w-0 flex-col gap-[0.8em] overflow-hidden rounded-[1.5em] bg-raised px-[1.39em] py-[1.16em] shadow-home-card">
          <Title dot="bg-late">Дүрмээр татгалзсан шалтгаан</Title>
          {reasons.length === 0 ? (
            <Empty />
          ) : (
            <ul className="flex flex-col gap-[0.8em]">
              {reasons.map((r) => (
                <li key={r.label} className="flex items-center justify-between gap-[0.7em]">
                  <span title={r.label} className="line-clamp-2 min-w-0 text-[1.45em] leading-[1.2]">
                    {r.label}
                  </span>
                  <b className="shrink-0 text-[2.03em] leading-none text-late">{r.value}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** One row per office, most first: its own count, the №10s waiting for a group muted beside it, the late ones in red. */
function Offices({ offices, reasons }: { offices: NonNullable<Dashboard["offices"]>; reasons: Dashboard["rejectReasons"] }) {
  const shown = offices.slice(0, 5);
  const rest = offices.slice(5).reduce((n, o) => n + o.count + o.groups, 0);
  const total = offices.reduce((n, o) => n + o.count + o.groups, 0);
  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-[0.7em] overflow-hidden rounded-[1.5em] bg-raised px-[1.39em] py-[1.16em] shadow-home-card">
      <Title dot="bg-amber">
        Хаана хүлээгдэж байна <span className="font-normal text-home-muted">· {total}</span>
      </Title>
      {shown.length === 0 ? (
        <Empty />
      ) : (
        <ul className="flex flex-col gap-[0.55em]">
          {shown.map((o) => (
            <li key={o.office} className="flex items-baseline justify-between gap-[0.6em]">
              <span title={o.office} className="min-w-0 truncate text-[1.45em] leading-tight">
                {o.office}
                {o.groups > 0 && <span className="text-home-muted"> +{o.groups} №10 групп</span>}
              </span>
              <span className="flex shrink-0 items-baseline gap-[0.5em]">
                {o.overdue > 0 && <span className="text-[1.2em] font-semibold text-late">{o.overdue} хэтэрсэн</span>}
                <b className="text-[2.03em] leading-none">{o.count}</b>
              </span>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && <p className="text-[1.2em] text-home-muted">Бусад {rest}</p>}
      {reasons.length > 0 && (
        <p title="Дүрмээр татгалзсан шалтгаан" className="mt-auto line-clamp-2 text-[1.2em] leading-tight text-home-muted">
          Дүрмээр татгалзсан: {reasons.map((r) => `${r.label} ${r.value}`).join(" · ")}
        </p>
      )}
    </section>
  );
}

const Empty = () => <p className="text-[1.6em] text-home-muted">Мэдээлэл алга</p>;

const Title = ({ dot, children }: { dot: string; children: React.ReactNode }) => (
  <h2 className="flex items-start gap-[0.5em] text-[1.5em] font-semibold leading-tight">
    <span aria-hidden className={`mt-[0.4em] size-[0.4em] shrink-0 rounded-full ${dot}`} />
    {children}
  </h2>
);
