import { z } from "zod";
import Papa from "papaparse";
import { createEmptyCard, type Card } from "ts-fsrs";
export const types = {
  memory: "基础记忆",
  reasoning: "机制推理",
  connection: "知识关联",
  comparison: "易错辨析",
  image_occlusion: "图片遮挡",
};
const name = z.string().trim().min(1).max(120),
  body = z.string().trim().min(1).max(50000),
  opt = z.string().max(50000).default("");
const unit = z.number().min(0).max(1);
export const schema = z
  .strictObject({
    id: name,
    subject: name,
    chapter: name,
    type: z.enum(Object.keys(types) as (keyof typeof types)[]),
    front: body,
    back: body,
    explanation: opt,
    related: opt,
    source: opt,
    tags: z.array(name).max(100).default([]),
    image: z
      .string()
      .max(7000000)
      .regex(/^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2})?$/)
      .default(""),
    mask: z.tuple([unit, unit, unit, unit]).optional(),
  })
  .refine(
    (c) =>
      c.type !== "image_occlusion" ||
      (c.image &&
        c.mask &&
        c.mask[2] > 0 &&
        c.mask[3] > 0 &&
        c.mask[0] + c.mask[2] <= 1.000001 &&
        c.mask[1] + c.mask[3] <= 1.000001),
    "遮挡卡需要图片及有效矩形",
  );
export type Item = z.infer<typeof schema>;
export type Row = {
  item: Item;
  card: Card;
  star: boolean;
  schedule?: Schedule;
};
export type Grade = 1 | 2 | 3;
export type Schedule = {
  first: string;
  initial?: Grade;
  mastered?: string;
  lastReview?: string;
  pending?: string;
  extra?: string;
  rolling?: string;
  forgotten: number;
  tail?: number;
};

export type Data = {
  rev: number;
  rows: Row[];
  groups: { subject: string; chapters: string[] }[];
  logs: {
    id: string;
    time: number;
    grade: Grade | 4;
    fresh: boolean;
    practice: boolean;
  }[];
  prefs: {
    theme: string;
    size: number;
    retention: number;
    newLimit: number;
    limit: number;
  };
};
export const empty = (): Data => ({
  rev: 0,
  rows: [],
  groups: [],
  logs: [],
  prefs: { theme: "auto", size: 18, retention: 90, newLimit: 20, limit: 100 },
});
export function group(d: Data, s: string, c?: string) {
  let g = d.groups.find((x) => x.subject === s);
  if (!g) {
    g = { subject: s, chapters: [] };
    d.groups.push(g);
  }
  if (c && !g.chapters.includes(c)) g.chapters.push(c);
}
export function merge(d: Data, items: Item[], update = false) {
  let map = new Map(d.rows.map((r) => [r.item.id, r]));
  for (let item of items) {
    const old = map.get(item.id);
    if (old && !update) continue;
    group(d, item.subject, item.chapter);
    if (old) old.item = item;
    else {
      let row = { item, card: createEmptyCard(), star: false };
      d.rows.push(row);
      map.set(item.id, row);
    }
  }
}
export function parse(text: string, csv = false) {
  let raw: unknown[];
  if (csv) {
    let p = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: "greedy",
      delimiter: ",",
      transformHeader: (h) => h.trim(),
    });
    if (p.errors.length || p.meta.renamedHeaders)
      throw Error(
        "CSV 列数、引号或重复表头错误 " + JSON.stringify(p.errors.slice(0, 2)),
      );
    raw = p.data.map((r, i) => {
      try {
        for (const k in r) r[k] = r[k].replace(/^'(?=[=+@\-])/, "");
        if (!r.mask) delete r.mask;
        return {
          ...r,
          tags: r.tags?.startsWith("[")
            ? JSON.parse(r.tags)
            : r.tags?.split(/[,;|，]/).filter(Boolean),
          ...(r.mask ? { mask: JSON.parse(r.mask) } : {}),
        };
      } catch {
        throw Error("第 " + (i + 1) + " 条标签或遮挡格式错误");
      }
    });
  } else
    raw = z
      .strictObject({
        schemaVersion: z.literal(1),
        cards: z.array(z.unknown()),
      })
      .parse(JSON.parse(text)).cards;
  let items: Item[] = [],
    errors: string[] = [],
    seen = new Set<string>(),
    duplicates = 0;
  if (!raw.length) throw Error("题库为空");
  raw.forEach((x, i) => {
    let v = schema.safeParse(x);
    if (!v.success) {
      let e = v.error.issues[0];
      errors.push(
        "第 " + (i + 1) + " 条 " + e.path.join(".") + " " + e.message,
      );
    } else if (seen.has(v.data.id)) duplicates++;
    else {
      seen.add(v.data.id);
      items.push(v.data);
    }
  });
  return { items, errors, duplicates };
}
export function csvText(items: Item[]) {
  return (
    "\ufeff" +
    Papa.unparse(
      items.map((i) => ({
        ...i,
        tags: JSON.stringify(i.tags),
        mask: JSON.stringify(i.mask) || "",
      })),
      { escapeFormulae: true },
    )
  );
}
// Store civil dates so midnight and daylight saving changes never shift a task.
export function day(t: number, offset = 0) {
  const date = new Date(t);
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function dates(s?: Schedule) {
  return [s?.pending, s?.extra, s?.rolling]
    .filter((v): v is string => !!v)
    .sort();
}
export function category(s: Schedule, today: string) {
  const due = dates(s)[0];
  if (!due || due > today) return;
  if (due < today) return "逾期复习";
  if (s.pending === today) return "今日巩固";
  return s.extra === today ? "昨日强化" : "三天滚动";
}
export function plan(d: Data, t: number) {
  const today = day(t);
  const learned = d.rows.filter((r) => r.schedule?.first === today).length;
  const fresh = d.rows
    .filter((r) => !r.schedule)
    .slice(0, Math.max(0, d.prefs.newLimit - learned));
  const queue = d.rows
    .filter((r) => r.schedule && category(r.schedule, today))
    .sort(
      (a, b) =>
        (a.schedule!.tail ?? 0) - (b.schedule!.tail ?? 0) ||
        dates(a.schedule)[0].localeCompare(dates(b.schedule)[0]),
    );
  const reviewed = d.rows.filter(
    (r) => r.schedule?.lastReview === today && !category(r.schedule, today),
  ).length;
  return { fresh, learned, queue, reviewed, today };
}
// Replay official v1 grades, retaining the original log and FSRS snapshot.
export function migrate(d: Data) {
  const history = new Map<string, Data["logs"]>();
  for (const l of d.logs) {
    if (l.practice) continue;
    if (l.fresh || !history.has(l.id)) history.set(l.id, []);
    history.get(l.id)!.push(l);
  }
  for (const r of d.rows) {
    if (r.schedule || !r.card.reps) continue;
    const logs = (history.get(r.item.id) ?? []).slice(-r.card.reps);
    const first = logs[0],
      last = logs.at(-1);
    const t = first?.time ?? +r.card.last_review!;
    const s: Schedule = {
      first: day(t),
      forgotten: logs.filter((l) => l.grade === 1).length,
    };
    if (first) s.initial = first.grade === 4 ? 3 : first.grade;
    if (logs.length > 1 || !last) s.lastReview = day(last?.time ?? t);
    const successes = logs.filter((l) => l.grade >= 3);
    if (successes.length) {
      s.mastered = day(successes[0].time);
      s.rolling = day(successes.at(-1)!.time, 3);
    }
    if (!last || last.grade < 3) s.pending = day(last?.time ?? t);
    if (first?.grade === 1 && !successes.some((l) => day(l.time) > s.first))
      s.extra = day(t, 1);
    r.schedule = s;
  }
  return d;
}
export function advance(
  old: Schedule | undefined,
  grade: Grade,
  t: number,
  order: number,
): Schedule {
  const today = day(t);
  if (!old) {
    const s: Schedule = {
      first: today,
      initial: grade,
      forgotten: grade === 1 ? 1 : 0,
    };
    if (grade === 1) s.extra = day(t, 1);
    if (grade === 3) {
      s.mastered = today;
      s.rolling = day(t, 3);
    } else s.pending = today;
    return s;
  }
  const s = { ...old, lastReview: today };
  if (grade !== 3) {
    if (grade === 1) s.forgotten++;
    s.tail = order;
    return s;
  }
  delete s.tail;
  delete s.pending;
  if (s.extra && s.extra <= today) delete s.extra;
  if (!s.mastered || !s.rolling || s.rolling <= today) s.rolling = day(t, 3);
  s.mastered ??= today;
  return s;
}
export function hint(old: Schedule | undefined, g: Grade, t: number) {
  if (g !== 3) return !old && g === 1 ? "今日＋明日" : "今日复习";
  const next = advance(old, g, t, 0);
  if (next.extra === day(t, 1)) return "明日巩固";
  if (next.rolling === day(t, 3)) return "3 天后复习";
  return next.rolling!.slice(5) + " 复习";
}
export function rate(
  d: Data,
  id: string,
  grade: Grade,
  time: number,
  practice = false,
) {
  if (![1, 2, 3].includes(grade)) throw Error("无效评分");
  const r = d.rows.find((r) => r.item.id === id)!;
  const previous = r.schedule;
  if (!practice) {
    if (previous && !category(previous, day(time)))
      throw Error("该卡今天没有待复习任务");
    r.schedule = advance(previous, grade, time, d.logs.length + 1);
  }
  d.logs.push({ id, grade, time, fresh: !previous, practice });
  return { previous };
}
export function undo(d: Data, snapshot: ReturnType<typeof rate>) {
  const l = d.logs.pop()!;
  const r = d.rows.find((r) => r.item.id === l.id)!;
  if (snapshot.previous) r.schedule = snapshot.previous;
  else delete r.schedule;
}
