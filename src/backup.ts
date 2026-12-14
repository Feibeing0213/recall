import { z } from "zod";
import { schema, migrate, type Data } from "./core.ts";
const int = z.int().nonnegative(),
  name = z.string().trim().min(1).max(120),
  date = z.iso.datetime().transform((s) => new Date(s));
const card = z
  .object({
    due: date,
    last_review: date.optional(),
    reps: int,
    lapses: int,
    learning_steps: int,
    state: int.max(3),
    scheduled_days: int,
    difficulty: z.number().min(0).max(10),
    stability: z.number().nonnegative(),
  })
  .refine((c) => !c.reps || !!c.last_review);
const civil = z.iso.date();
const schedule = z
  .object({
    first: civil,
    initial: int.min(1).max(3).optional(),
    mastered: civil.optional(),
    lastReview: civil.optional(),
    pending: civil.optional(),
    extra: civil.optional(),
    rolling: civil.optional(),
    forgotten: int,
    tail: int.optional(),
  })
  .refine(
    (s) =>
      Boolean(s.mastered) === Boolean(s.rolling) && !!(s.pending || s.rolling),
  );
const format = z.object({
  backupVersion: z.literal([1, 2]),
  data: z.object({
    rev: int,
    rows: z.array(
      z.object({
        item: schema,
        star: z.boolean(),
        card,
        schedule: schedule.optional(),
      }),
    ),
    groups: z.array(z.object({ subject: name, chapters: z.array(name) })),
    logs: z.array(
      z.object({
        id: name,
        time: int.max(8640000000000000),
        grade: int.min(1).max(4),
        fresh: z.boolean(),
        practice: z.boolean(),
      }),
    ),
    prefs: z.object({
      theme: z.enum(["auto", "dark", "light"]),
      size: int.min(14).max(32),
      limit: int.max(9999),
      newLimit: int.max(9999),
      retention: int.min(70).max(99),
    }),
  }),
});
export function restore(s: string): Data {
  let { data: d, backupVersion } = format.parse(JSON.parse(s));
  let groups = new Map(d.groups.map((g) => [g.subject, new Set(g.chapters)]));
  if (
    groups.size !== d.groups.length ||
    d.groups.some((g) => groups.get(g.subject)!.size !== g.chapters.length) ||
    new Set(d.rows.map((r) => r.item.id)).size !== d.rows.length ||
    d.rows.some(({ item: i }) => !groups.get(i.subject)?.has(i.chapter))
  )
    throw Error("ID 或分类冲突");
  if (backupVersion === 2 && d.rows.some((r) => r.card.reps && !r.schedule))
    throw Error("缺少调度信息");
  return migrate(d as Data);
}
