# Сургалтын албаны хүсэлтийн тойм

Next.js dashboard for the student requests that come in through the Azaa chatbot, for the office TV: the
chatbot backend's numbers plus the cards of one Kaneo project (`KANEO_PROJECT_ID`, default «Chatbot prod»
`uiua2so3apkvs7cvsngwu3rw`, in workspace `KANEO_WORKSPACE_ID`). A second page, `/tasks`, shows work progress.

## Run

```bash
nvm use                       # Node 22 (see .nvmrc)
npm install
cp .env.example .env.local    # then set KANEO_API_TOKEN (the only required value)
npm run dev                   # http://localhost:3000
```

Production: `npm run build && npm start`.

## Code map

```
src/
  lib/
    env.ts               settings from .env.local, validated with zod
    defaults.ts          non-secret settings in code (API URL, workspace ids, project names); .env only needs the secrets (KANEO_API_TOKEN, KANEO_WEBHOOK_SECRET, CHATBOT_DASHBOARD_TOKEN). Public repo: never put a secret here
    home-charts.ts       home page maths: the four tiles (`homeTiles`, `heroTiles`), every request by how it ended (`requestSplit`), today from Kaneo cards (`todayOf`); pure
    open-requests.ts     home page's «Шийдвэрлээгүй хүсэлт» list (Kaneo cards + open chatbot cards joined to the API by `Чатботын хүсэлт #id` + API late requests → rows, totals); pure, no student names by design
    tasks-progress.ts    «Ажлын явц» maths (tasks + columns + members → totals, per project, per system (`bySystem`, `systemOptions`), per person), filter links (`filterHref`), avatar tone and initials (`toneOf`, `initials`), subtask nesting (`subtaskParents`, `nestSubtasks`) and the status-change check (`canMoveTask`); pure, no network
    kaneo/
      schema.d.ts        Kaneo API types — GENERATED, run `npm run kaneo:types`
      client.ts          typed Kaneo API calls (openapi-fetch); the only write is `setTaskStatus` (PUT /task/status/{id})
      requests.ts        the KANEO_PROJECT_ID project's tasks → StudentRequest; cached with "use cache"
      tasks.ts           every task + board columns + members of KANEO_TASKS_WORKSPACE_ID, and the subtask links (`getSubtaskParents`); cached with "use cache"
      signature.ts       checks Kaneo's webhook signature
    chatbot/
      schema.ts          the chatbot API's response, validated with zod
      client.ts          GET from the chatbot backend; cached with "use cache"
    live.ts              open SSE streams (one process, in memory)
    dashboard.ts         all dashboard numbers (date-fns, Ulaanbaatar time)
  components/            one file per widget: HomeTopBar, HomeHero (four big numbers), OpenRequests (AutoScroll scrolls it down in a loop; lib/auto-scroll.ts, SCROLL_SECONDS_PER_ROW in lib/timing.ts), DecidedBy («Хүсэлт хэрхэн шийдэгдсэн бэ?»: a ring of every request that reached the office, `requestSplit`: Azaa AI шийдсэн, Ажилтан шийдсэн (staff, Kaneo moves, parents), Зөвшөөрөл ирээгүй (consent_lapsed, moved out of the API's `auto`), Цуцалсан (the student, or Azaa on a №10 grade that cannot improve), then every open request: Шийдвэрлээгүй (the office's own, the tile's), №10 групп хүлээж буй, Бүртгэл хүлээж буй, Оюутныг хүлээж буй (newer backends). Its centre says «шийдсэн + нээлттэй» and a line under it the two sums: it is not Ирсэн and cannot be, the period's decisions include older arrivals and the open are all-time, so an exact split needs an arrival cohort from the backend), Breakdown (top types + «Хаана хүлээгдэж байна» or, from an older backend, the rejection reasons; two cards); shared: UfeBand (the slanted navy band), Segmented, Card + Corner, LiveStatus, RefreshButton
  app/page.tsx           reads ?period=7d|1m|6m and renders the TV board in the design mock's look (see «Look» below): the slanted navy band (title, «Шууд», load times, «Шинэчлэх»), the «Өнөөдөр» counts with the period switch, then left four number cards from one population (`homeTiles`: Ирсэн «сүүлийн 1 сар» (rule refusals left out), Зөвшөөрсөн, Татгалзсан (staff refusals + cancellations, `heroTiles`), Шийдвэрлээгүй «одоо» (the open list's total); they need not add up (Ирсэн = sent in the period; Зөвшөөрсөн / Татгалзсан = decided in it, some sent earlier; Шийдвэрлээгүй = all open now); `sumCheck` shows an amber line in the top bar when the chatbot's counts disagree) over the open-request list (what is NOT resolved, auto-scrolling), right a large «Хүсэлт хэрхэн шийдэгдсэн бэ?» ring and the top types / rejection reasons (the daily/weekly chart was removed on request, 2026-12-08: its `daily[]` counts include rule refusals, so it never matched the tiles); TV-sized: `.home-tv` makes 1em follow the screen, so all home components use em, never px text (tests/home-tv-scale.test.mjs)
  app/tasks/             «Ажлын явц» page (/tasks) + its loading.tsx / error.tsx; reads ?project=<id>&assignee=<user id|none>&system=<label name|none>&tv=0; actions.ts = `changeTaskStatus` (server action)
  app/tasks/export/      «Excel татах» (ExportForm on both views): GET /tasks/export?month=YYYY-MM&project&assignee&system → .xlsx, one row per task (subtasks name their parent); month = `createdAt` in Ulaanbaatar time, empty = all, bad month → 400; read-only. Sheet written by src/lib/xlsx.ts (no dependency)
  components/StatusSelect.tsx   /tasks only: the task's column as a select; choosing one saves it to Kaneo
  components/tv/         the TV view of /tasks: TvShell (full screen, em units), TvTopBar, TvFilterBar + PersonMenu (the filter row), TvHero, TvLanes, TvPeople, TvLate, TvPersonTasks, Avatar, StackBar, Rotator; the list view uses TasksHeader, TaskFilters, TaskSummary, ProjectProgress, PeopleSummary, LateList, AssigneeCards
  app/api/kaneo/webhook  Kaneo → drop caches → tell open pages
  app/api/events         server-sent events for open pages
scripts/register-kaneo-webhook.mjs   point a Kaneo project's webhook here (dry run by default)
tests/                   `npm test`: chatbot schema, webhook signature, «Ажлын явц» maths; no network
```

Data flows one way: **Kaneo API → `client.ts` → `requests.ts` → `dashboard.ts` → components**, and
**chatbot API → `chatbot/client.ts` → `dashboard.ts`**.
Everything in `lib/` runs on the server only (`server-only`), so the token never reaches the browser.

## Packages

| Package | Used for |
|---|---|
| `openapi-fetch` + `openapi-typescript` | Kaneo API calls typed from Kaneo's own OpenAPI spec |
| `zod` | validating env vars and Kaneo's untyped `eventData` |
| `date-fns` + `@date-fns/tz` | date math in Ulaanbaatar time |
| `p-limit` | at most 8 parallel Kaneo requests |
| `recharts` | no longer used (the chart is plain CSS bars since the mock redesign); still in package.json, can be removed |
| `clsx` | conditional class names |

If Kaneo's API changes, run `npm run kaneo:types`; TypeScript will then point at any code that needs updating.

## Where each number comes from

The home page shows one source: the Azaa chatbot's requests.

- **Chatbot API** — `GET {CHATBOT_API_URL}/api/v1/requests/dashboard/service?period=…` (server-side,
  `Authorization: Bearer CHATBOT_DASHBOARD_TOKEN`). When it answers, **every number** comes from it; no
  student names, codes or texts come back, only counts and request ids.
- **Kaneo cards** of the one project `KANEO_PROJECT_ID` («Chatbot prod»). Other projects of the workspace
  are not read (if the id is not in the workspace the page errors: «Kaneo: KANEO_PROJECT_ID not in
  workspace»). While the API answers, the cards only feed the open list (joined by request id); they never
  change a count.

If the chatbot API is not configured, or the call fails or its answer does not match the schema,
the cards are counted instead, and on failure the top bar says «Чатботын өгөгдөл авахад алдаа гарлаа»
(or «Чатботын өгөгдөл тохируулаагүй/эрхгүй» when the backend answers 404 — no service token set there —
or 401 — wrong token). «Хэн шийдсэн бэ?» and the chart then say «Чатботын өгөгдөл алга» /
«Чатботын өдрийн мэдээлэл алга». The page never fails because of the chatbot.

Chatbot API semantics to know: the API wins every count; Kaneo columns do not match it and are never
counted while it answers. «Зөвшөөрсөн» (`totals.resolved`) is requests that reached DONE only (APPROVED /
APPLYING still count as open). «Татгалзсан» (`totals.rejected`) = staff rejections (reason codes `staff`,
`parent`, `consent_lapsed`; these get a Kaneo card) + rule refusals (Azaa AI refuses at once, no card, ~0 h).
So Kaneo's «Татгалзсан» column (staff only) is much smaller than the tile, and Kaneo's «Шийдвэрлэсэн»
column also holds cards of cancelled requests and of drafts withdrawn before submit (a backend bug, below).
«Цуцалсан» = `totals.cancelled`. The four tiles count requests that got their final state in the period,
so Ирсэн ≠ Зөвшөөрсөн + Татгалзсан + Цуцалсан + open (older requests decided now, new ones still open).
No average time is shown: the rule refusals pull it to ~14 h (median 0) and say nothing about staff speed.
A request can have several rejection reasons, so the reason counts may add up to more than «Татгалзсан».
The backend does not drop test submissions: the open total subtracts the open chatbot cards that
`KANEO_TEST_MARKERS` hides (`testOpenIds`; with `deciding_ids` only those among the office's), never below the rows listed.

| Widget | Kaneo source | Chatbot API source |
|---|---|---|
| Ирсэн / Зөвшөөрсөн / Татгалзсан / Цуцалсан | cards created in the period; `done` → Зөвшөөрсөн, `rejected` → Татгалзсан, Цуцалсан «—» | Rule refusals (Azaa refused at once; the card goes straight to «Татгалзсан»: дүрмээр = rejected − ажилтан, ажилтан = Σ `rejection_reasons[code ∈ staff, parent, consent_lapsed].count`) are left out of every tile, as the office asked: Ирсэн = `totals.arrived` − дүрмээр, Зөвшөөрсөн = `resolved`, Татгалзсан = ажилтан, Цуцалсан = `cancelled` (shown inside Татгалзсан, «N цуцалсан»). They need not add up to Ирсэн (see app/page.tsx above). «Хэн шийдсэн бэ?» splits Зөвшөөрсөн + Татгалзсан into Azaa AI (`decided_by.auto` − дүрмээр) and Ажилтан (`decided_by.person`) and names the rule refusals on their own line. If дүрмээр is negative or above `auto`, nothing is subtracted (`homeTiles`) |
| Хамгийн их ирсэн (top 4, bars) | the `**Хүсэлт:**` (or older `**Хүсэлтийн төрөл:**`) line in the description | `by_type[].arrived` less the type's rule refusals (`rejected − staff_rejected`, `officeArrived`), so the types add up to Ирсэн; shown as `№number title` so it adds up with Kaneo's. A backend without `staff_rejected` gives the raw count |
| Хаана хүлээгдэж байна (5 rows, card beside the types) | — (the reasons card) | `open_by_office[]` (newer backends): every open request by who must act now - the holding role's office, an order batch's next person, InfoSys, the student, a №4.1's release order (`officeRows`). The №10s waiting for a group are a row of their own («№10 групп хүлээж буй», their late ones with it); each office shows its own count, its late ones (`overdue.by_office[].open_overdue`) in red under it; past 5 rows, 4 and «Бусад N». The rows add up to the number beside the title, every open request. A name may take two lines. The rule refusals' reasons below are one small line, only when there are any. Without `open_by_office` the card is «Дүрмээр татгалзсан шалтгаан» as below |
| Дүрмээр татгалзсан шалтгаан (top 3) | red labels on the task | `rejection_reasons[]` counts without the staff codes (staff, parent, consent_lapsed), zero rows hidden |
| Шийдвэрлээгүй … одоо (list, whole backlog, any period) | every Kaneo card not done/rejected; «хугацаа хэтэрсэн» = due date passed | Only what the office has to decide (хэрэглэгчийн шийдвэр, 2026-12-18): `totals.open_deciding` (AWAITING_DECISION + ESCALATED) and only the cards whose request id is in `deciding_ids`; approved ones waiting on InfoSys (`open_approved`) and those waiting on the student (`open_student`: a hold, a return) are one line under the header, «Үүнээс гадна: №10 групп хүлээж буй N · зөвшөөрсөн, бүртгэл хүлээж буй N · оюутныг хүлээж буй N». The №10s waiting for their course's group (`deciding_group_ids`, `open_deciding_groups`; grade_groups) are the office's but not decided one by one: they are left out of the tile, the list and «хугацаа хэтэрсэн», named in that line and as the tile's caption «+N №10 групп». A backend without `deciding_ids` gives `totals.open` and every open card, as before. Less the open test cards hidden by `KANEO_TEST_MARKERS` (never below the rows listed), and `totals.overdue_open` (cards never change them). Every open chatbot Kaneo card is listed, joined to the API by the `Чатботын хүсэлт #id` line in its description; its lateness comes from the API (`overdue.open`, max 50), not the card's due date. An API late request with no card is still listed, as «Чатбот», by office. The footer shows the gap both ways: «Чатботын N хүсэлт жагсаалтад ороогүй» (no card) or «Kaneo-д N чатбот карт хаагдаагүй үлдсэн» (card still open, chatbot closed it). Rows carry no student name or code: the TV is in a public office |
| Өнөөдөр (top bar: ирсэн · зөвшөөрсөн · татгалзсан) | arrivals by `createdAt`, resolved / rejected by close date, Ulaanbaatar today | counted like the tiles (`officeToday`): ирсэн = `today.arrived` − today's rule refusals, татгалзсан = `today.staff_rejected + cancelled`; a backend without them gives the raw `today.arrived / resolved / rejected` |
| Хэн шийдсэн бэ? (Azaa AI vs Ажилтан) | — («Чатботын өгөгдөл алга») | `decided_by.auto` (Azaa AI / rules) vs `decided_by.person` (a staff member): the period's final decisions, «N шийдвэр» = auto + person = Зөвшөөрсөн + Татгалзсан; % rounded so both add up to 100 (`decidedShare`) |

Checked on every load (`sumCheck`, shown as an amber line, never patched over): Σ`daily.arrived` = arrived;
Σ`daily.resolved + rejected` = resolved + rejected = `decided_by.auto + person` = `decision_time.count`;
Σ`by_type.arrived` = arrived; `overdue.open.length` ≤ `overdue_open`; staff rejections ≤ rejected.

**Ask the chatbot-backend team:**
1. In `board._sync`, don't create a Kaneo card when the state is CANCELLED and there is no card yet: drafts
   withdrawn before submit become phantom cards in «Шийдвэрлэсэн» (7 in the last month).
2. Clear a card's due date when the request leaves DECIDING (#10, #28, #35 look late on the board after they were decided).
3. A cohort block `by_arrival {arrived, approved, rejected, cancelled, open}` (requests that arrived in the period and
   where they are now), so the tiles add up for 7 days too.
4. `decision_time.person {avg, median, count}`: staff speed without the instant rule refusals.
5. A test flag per open request id, so the `KANEO_TEST_MARKERS` correction disappears; and a full `open` list (all
   open ids, no student fields) so lateness is exact past 50.

The open list counts the whole backlog, not the period. A chatbot request's `days_late` and a Kaneo
card's calendar days can differ by one.

Excluded: archived tasks, tasks with no request-type line (internal work), and test
submissions matching `KANEO_TEST_MARKERS`.

Kaneo data is cached for 60 s and chatbot data for 30 s, and open pages reload every 5 minutes; all timers live in `src/lib/timing.ts`. The top bar
shows when each was last loaded («Kaneo HH:mm · Чатбот HH:mm»); the **Шинэчлэх** button reloads both right away.

## Ажлын явц (`/tasks`)

A second page, in the same style, that shows how far the work in a **different** Kaneo workspace
(the UFE workspace, `KANEO_TASKS_WORKSPACE_ID`) has got: by project and by person. The header of each
page links to the other. It is separate from the student-request overview and does not change it.

- **Data** (`src/lib/kaneo/tasks.ts`, cached 60 s with the same `kaneo` tag, so «Шинэчлэх» reloads it):
  `GET /project` (archived projects are not returned; names matching `KANEO_EXCLUDE_PROJECTS` are
  skipped), every page of `GET /task/tasks/{projectId}` for each project (board columns come with it),
  and `GET /workspace/{id}/members` to turn `task.userId` into a name.
- **Done:** a task is done when the board column it sits in has `isFinal`. Column slugs and names are
  never used, because every project names its columns differently. Any other column (or one that is
  no longer on the board) is open. Archived tasks are not counted.
- **Overdue:** open, with a due date before now. Done tasks are never overdue.
- **Assignee:** the member's name; no assignee → «Хариуцагчгүй»; an assignee who is no longer a member
  keeps the name Kaneo sends, or shows «Тодорхойгүй хариуцагч».
- **Progress %:** done ÷ total, rounded; 0 when there are no tasks.
- **Systems («Системүүд»):** every Kaneo **label** on a task is one of UFE's systems (Mobile App, Infosys, eOffice, AI
  development, Entra, Moodle, Admission, UFE web, UFE Tech, UFE Net, …), except «Strategic» / «Non-strategic»: those
  rank work, they are not systems (owner's call, 2026-12-08), so `isCategoryLabel` drops them and a task with only
  them counts as «Системгүй». Source: `labels[].name` of each board task. `bySystem` gives one row per label
  name with the same totals as a project; a task with several labels counts in **each** of its rows (so the rows can add
  up to more than the task count; the summary never does); tasks with no label go to «Системгүй», always last. Order:
  the most late first, then the most open work, then by name (like «Албад»). Label colours are not used (they are
  Kaneo hexes, not our tokens).
- **Filters:** `?project=<project id>&assignee=<user id | none>&system=<label name | none>` (shareable link;
  `filterHref` builds it, URL-encodes every value — label names have spaces — and leaves empty values out). `none` for
  `system` = «Системгүй». An unknown value is ignored (= Бүгд); label names must match exactly. Summary, «Албад»,
  «Системүүд», «Хүмүүс», the late list and person mode all follow the filter. On the TV the filter row and the rows set
  it; the list view (`?tv=0`) keeps its two selects (a chosen system rides along as a hidden field and is named under
  them).
- **Excel татах:** the «Сар» select + button (TV band and list view, `ExportForm`) downloads `/tasks/export?month=YYYY-MM`
  with the page's filter: the same tasks as the page, only those created (`createdAt`, Ulaanbaatar time) in that month;
  «Бүх хугацаа» = no month. Columns: `EXPORT_HEADERS` in tasks-progress.ts (Он/Сар are numbers). `src/lib/xlsx.ts` is a
  tiny writer (zip + inline strings, no styles), no package.
- **Look (both TV pages and the list view)** — follows the design mock «UFE Tech — Хүсэлт ба ажлын самбар»: a light
  page (`surface`) with square white cards (`raised`, `hairline` outline, no shadows, no rounded corners), a dark navy
  band (`UfeBand`) that runs to the screen edges behind the title with a slanted bottom edge (it is only a background:
  the content stays inside the 3.5 cm `px-tv-side py-tv-top` gaps; `<main>` is `relative isolate`), UFE blue (`brand`)
  for the one bold block («Хэн шийдсэн бэ?») and the active choice, and a neon green accent (`neon`: the live dot, the
  small corner triangles, Azaa AI's share, the «Өнөөдөр» tag on black) that is only ever text on navy, brand or ink.
  **Fonts:** Montserrat (text) and Geologica (headings, big numbers; class `font-heading`), both SIL OFL, loaded with
  `next/font/local` from `src/fonts/*.woff2` (the variable Google Fonts subsets latin / cyrillic / cyrillic-ext
  embedded in the mock; licence and copyright lines in `src/fonts/OFL.txt`), no network at build. **Colours** are only
  the tokens in `dashboard.css`: `surface`, `raised`, `subtle`, `hairline`, `divider`, `control`, `rule`, `track`,
  `selected`, `ink`, `ink-muted`, `navy`, `on-navy-muted`, `brand`, `brand-deep`, `on-brand-muted`, `neon`, `arrived`,
  `done`, `open`, `late`, `late-soft`, `amber`, and `tone-1…6`; every text token is ≥ 4.5:1 on white and on `surface`,
  and white / muted / neon text on navy and brand (tests/palette.test.mjs). Status text always has words next to its
  colour (green = done, red = late, amber = due within 72 h, blue = in progress). The tones are pastel identity
  colours, never status: each person gets a stable one (`toneOf`, a hash of the user id) for their round `Avatar`
  with ink initials («Б.Түвшинжаргал» → «БТ»); «Хариуцагчгүй» has no tone (a muted ring with «?»).
- **TV view (default)** — a situation board for the wall screen (seen from 2–4 m). No scrolling: `TvShell` sets the
  font size to `min(0.94vw, 1.5965vh)` and everything inside is in `em`, so 1920×1080, 1280×720 and 3840×2160 look the
  same. It answers three questions and nothing else. The band says «Ажлын явц» and «UFE-ийн бүх төсөл · N алба · N хүн»
  (N хүн = people with tasks; with a filter «Шүүлтүүр: <project> · <person> · Систем: <label>»), «Шууд», «Шинэчилсэн
  HH:mm», a «× Бүгд рүү» link back to `/tasks` when a system is chosen, and an outlined «Жагсаалтаар харах» link
  to the list view (keeping the filter). Under the band the **filter row** of the design mock (`TvFilterBar`):
  «Төсөл» chips in ONE row (Бүгд + every project; they never wrap: inactive chips shrink and end in «…», full name on
  hover) and «Хүн» (`PersonMenu`): a button with an avatar stack and «Бүх хүн · N» that opens a menu of links, «Бүх хүн»
  first, then **every** person (all members and anyone with tasks, never capped) and «Хариуцагчгүй» last; a «×» next
  to it drops the chosen person. Each choice keeps the other filters. The rows below are filters too (plain links, the
  URL is the state; each row is the whole touch target). A chosen system is named in the band subtitle
  («Шүүлтүүр: Систем: Mobile App», or «Шүүлтүүр: Системгүй») with «× Бүгд рүү» back to `/tasks`. Then three cards
  (grid 520fr · 580fr · 660fr):
  1. **How far along are we?** (`TvHero`, «Ерөнхий явц»): % done, one stacked bar (done green | open and not late
     blue | late red, thin gaps, always filling its track) and the three counts. Under it **What is late, and whose
     is it?** (`TvLate`, «Хамгийн их хоцорсон»): the 6 most late open tasks (`lateTasks`: most days late first, ties
     by the earlier due date): title over «Хэн · Алба» (two lines: the card is too narrow for one), days on the right.
  2. **Which office / system is behind?** (`TvLanes`): «Албад» (one row per project, the most late first,
     `mostLateFirst`; equal counts keep Kaneo's order) and «Системүүд» (`bySystem`) take turns in ONE card: its pages
     rotate through «Албад» then «Системүүд» (the head changes with the page). Chosen over two half-height cards so
     every row keeps the full TV size and long label names («AI development») still fit at 1920×1080 and 1280×720. A row:
     name, bar, %, «N хоцорсон» (head «хоцорсноор»). A row opens `?project=` / `?system=`.
  3. **Who carries the most open work?** (`TvPeople`, «Хүмүүс»): most open tasks first, «Хариуцагчгүй» always last
     (`unassignedLast`): avatar, name, bar, «N дутуу» «N хоцорсон». A row opens `?assignee=` (keeping the chosen
     project and system).
  «Албад» / «Системүүд» and «Хүмүүс» show 10 rows per screen (each an equal share of the card); more rows are split with `paginate`
  and `Rotator` switches page every `ROTATE_SECONDS` (15 s, `src/lib/timing.ts`) with «▬ ▬ 1/2» in the card head
  (no marks when one page is enough). Type scale in em of `TvShell` (1em ≈ 17 px at 1080p): band title 2.3, card
  head 1.39, hero % 5.57, row text 1.39, row numbers 1.62 bold Geologica, captions ≥ 1.28. Motion: bars grow once on
  first load and pages crossfade; both are off with reduced motion. The page reloads itself like «/» (`LiveStatus`,
  every `POLL_SECONDS`).
- **Person mode (TV):** with `?assignee=` set, the cards give way to that person (`TvPersonTasks`): left a card
  with their avatar, name and offices, «N%» next to «дууссан / M ажлаас», the bar, the counts Хоцорсон / Хийгдэж буй / Дууссан and
  «Шүүлтүүр цэвэрлэх»; right their **every** task in sections «Хоцорсон N», «Хийгдэж буй N», «Дууссан N»
  (`withSections`; open late first, then nearest due date, then done), subtasks under their parent with a «└»
  connector, 10 rows per screen (3.6em, under the filter row), rotating like the rest (page marks in the corner). A row: status dot, title
  (+ «2/5 дууссан» on a parent; ends in «…»), project, ONE status cell («N хоног хоцорсон» red; the due MM/dd in amber when
  within 72 h; otherwise MM/dd or «—»), the status select. The select is the only place the Kaneo column name shows;
  its column is as wide as the workspace's longest column name, so no name is cut. With a project chosen too, only
  that project's tasks.
- **Subtasks:** in Kaneo a `subtask` relation's source is the parent and its target the child. Kaneo has no bulk
  relation route, so `getSubtaskParents` calls `GET /task-relation/{taskId}` once per task (8 at a time) and is
  cached 5 minutes (`RELATIONS_REVALIDATE_SECONDS`) under its own tag `kaneo-relations`: «Шинэчлэх» and webhooks do
  not reload it, so a new subtask link shows up within 5 minutes. A subtask is shown right under its parent,
  indented with «└», when the parent is in the same list (person list on the TV; the open and the done list of a
  card in the list view); otherwise it stays in its own place. The parent shows «2/5 дууссан», counted over all its
  subtasks in the workspace. One level only. Subtasks are still counted in every total. If the links fail to load,
  the page shows the tasks flat.
- **Status change:** the person list (TV) and the list view have a «солих» select with the columns of the task's
  own project; choosing one moves the task right away (`changeTaskStatus` → `PUT /task/status/{id}`, never
  `/task/move`) and says «✓ Хадгалсан» or what went wrong (on the TV as a chip exactly as wide as the select, right under it, so it never covers the project or date; it goes away after 4 s, an error after 8 s). **No login, by the owner's decision**: anyone who can open
  /tasks can change a status, and Kaneo records the change under the API token's user. The server refuses tasks
  outside `KANEO_TASKS_WORKSPACE_ID`, tasks of excluded projects, archived tasks and columns of another project
  («Энэ ажлын төлвийг эндээс өөрчлөх боломжгүй»), logs every change to the server console (`[tasks] status
  changed: …`), then drops the `kaneo` cache and tells open pages to reload. Only on /tasks: the home page's
  chatbot board never changes Kaneo (tests/tasks-status-only.test.mjs). The TV page does not rotate while a select
  has focus.
- **List view:** `/tasks?tv=0` for a desktop or a phone (no sideways scrolling at 360 px): the slanted navy band
  («UFE-ийн бүх төсөл», «Шинэчилсэн HH:mm», «Ажлын явц», «Шинэчлэх»), two filter selects (a GET form; choosing applies
  at once, «Шүүх» without JavaScript), «Ерөнхий явц», «Албад» (most late first), «Системүүд» (`bySystem` order,
  each row a link to `?system=…&tv=0`), «Хүмүүс» (8 people, each a link to
  their tasks; counts wrap under the name instead of running off the screen; «Бүх N хүнийг харах» jumps to the cards),
  «Хамгийн их хоцорсон», then one card per person with all their tasks, each with its status select, and links to
  «Хүсэлтийн тойм» / «Дэлгэцийн харагдац» at the bottom.
- **Setup:** `KANEO_TASKS_WORKSPACE_ID` (same `KANEO_API_TOKEN`). Empty → the page says «Ажлын явц
  тохируулаагүй байна» instead of failing.

## Realtime («Шууд»)

1. Kaneo sends a card change to `POST /api/kaneo/webhook`. The route checks
   `X-Kaneo-Signature = hex(HMAC-SHA256(KANEO_WEBHOOK_SECRET, raw body))` (Kaneo's generic-webhook
   scheme, the same check the chatbot backend does); unsigned or wrong → 401, unset secret → every
   delivery refused.
2. It expires the `kaneo` and `chatbot` caches and sends `event: change` to every open page over
   `GET /api/events` (server-sent events, a `: ping` every 25 s).
3. Each page (`LiveStatus`, the «Шууд» dot) reloads its data 2 s after the last change. While the
   stream is down the dot says «Шууд биш». Either way every open page also reloads every 5 minutes
   (`POLL_SECONDS` in `src/lib/timing.ts`), so without any webhook a change shows up within about 5 minutes.
   The green dot only means the page is connected to this server, not that Kaneo is sending webhooks.

**Limitation:** the open streams are kept in memory in one Node process (`src/lib/live.ts`). Run a
single `next start` instance; with several instances or serverless, a webhook reaches only the pages
connected to the instance that received it (the others catch up when their cache expires). A shared
pub/sub (e.g. Redis) would lift this. A proxy in front must not buffer `text/event-stream`.

### Pointing Kaneo at the dashboard

Kaneo has **one** outgoing webhook per project, and setting it replaces the old one. So:

- **REQ** — if nothing else uses its webhook, register the dashboard:
  ```bash
  export DASHBOARD_URL=https://<dashboard host> KANEO_WEBHOOK_SECRET=<secret>
  node scripts/register-kaneo-webhook.mjs <REQ project id>            # dry run: prints the plan
  KANEO_API_TOKEN=<token> node scripts/register-kaneo-webhook.mjs <REQ project id> --apply
  ```
  With `--apply` the script first reads the project's webhook and leaves it alone if one is already
  set (add `--replace` only when you mean to overwrite it).
- **chatbot-prod** already sends its webhook to the chatbot backend, which needs it. Do not replace
  it; have the backend pass each verified delivery on to `POST /api/kaneo/webhook` with the same body
  and `X-Kaneo-Signature` (same secret on both). The chatbot backend does this (branch
  `tool-calling-loop`, `app/services/kaneo/relay.py`) when its env `KANEO_DASHBOARD_RELAY_URL` is set to
  `https://<dashboard host>/api/kaneo/webhook`. Without it, an open page shows chatbot changes with the
  next REQ change, on «Шинэчлэх», or at the 5-minute reload.

Kaneo only delivers to public URLs, so a local `npm run dev` cannot be registered; test it with a
signed `curl` (`tests/contract.test.mjs` shows the signing).
