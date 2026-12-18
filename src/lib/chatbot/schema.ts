import { z } from "zod";

// No "server-only" / "@/" imports here, so `npm test` can load this file with plain Node.

const count = z.number().int().nonnegative();
// Formatted with date-fns, which throws on an unparsable date.
const datetime = z.iso.datetime({ offset: true, local: true });
// Older backends send null for a role nobody holds; one null must not fail the whole answer (the TV would fall back to Kaneo).
const office = z.string().nullable().transform((name) => name ?? "Тодорхойгүй");

/** GET {CHATBOT_API_URL}/api/v1/requests/dashboard/service?period=… (see README). */
export const chatbotDashboardSchema = z.object({
  generated_at: datetime,
  period: z.object({ key: z.string(), from: z.string(), to: z.string(), tz: z.string() }),
  totals: z.object({
    arrived: count,
    resolved: count,
    rejected: count,
    cancelled: count,
    open: count,
    overdue_open: count,
    closed_late: count,
    // Who the open ones wait on (newer backends, 2026-12-18): the office, InfoSys (approved), the student.
    open_deciding: count.optional(),
    open_approved: count.optional(),
    open_student: count.optional(),
    // Of open_deciding, the №10s waiting for their course's group, not a person (2026-12-18).
    open_deciding_groups: count.optional(),
  }), // no arrived ≥ closed check: in 7d, decisions on older arrivals can exceed arrivals (sumCheck covers real mismatches)
  by_type: z.array(
    z.object({
      number: z.string(), title: z.string(), arrived: count, resolved: count, rejected: count, open: count,
      staff_rejected: count.optional(),
    }),
  ),
  rejection_reasons: z.array(z.object({ code: z.string(), label: z.string(), count })),
  // Optional, aggregated decision notes approved for display on the public dashboard.
  staff_rejection_reasons: z.array(z.object({ label: z.string().trim(), count })).optional(),
  overdue: z.object({
    open: z.array(
      z.object({
        request_id: z.number().int(),
        number: z.string(),
        title: z.string(),
        office,
        due: datetime,
        days_late: z.number(),
      }),
    ),
    by_office: z.array(z.object({ office, open_overdue: count, closed_late: count })),
  }),
  decision_time: z.object({ avg_hours: z.number().nonnegative(), median_hours: z.number().nonnegative(), count }),
  decided_by: z.object({
    auto: count,
    person: count,
    // Optional backend breakdown for DONE requests specifically, excluding rule refusals.
    ai_resolved: count.optional(),
    person_resolved: count.optional(),
  }),
  daily: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      arrived: count,
      resolved: count,
      rejected: count,
      ai_resolved: count.optional(),
      person_resolved: count.optional(),
    }),
  ),
  // staff_rejected / cancelled: newer backends only (2026-12-18), so «Өнөөдөр» can leave rule refusals out like the tiles.
  today: z.object({ arrived: count, resolved: count, rejected: count, open: count, staff_rejected: count.optional(), cancelled: count.optional() }),
  /** Ids of the open requests the office has to decide (AWAITING_DECISION, ESCALATED); newer backends only. */
  deciding_ids: z.array(z.number().int()).optional(),
  /** Of `deciding_ids`, the №10s waiting for their course's group (grade_groups); newer backends only. */
  deciding_group_ids: z.array(z.number().int()).optional(),
  /** Every open request by who must act on it now, most first; `groups` = of them the №10s waiting for a group. Newer backends only. */
  open_by_office: z.array(z.object({ office, count, groups: count })).optional(),
});

export type ChatbotDashboard = z.infer<typeof chatbotDashboardSchema>;
