import { z } from "zod";
import Papa from "papaparse";
import { fsrs, createEmptyCard, type Card } from "ts-fsrs";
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
export type Row = { item: Item; card: Card; star: boolean };
export type Grade = 1 | 2 | 3 | 4;
export type Data = {
  rev: number;
  rows: Row[];
  groups: { subject: string; chapters: string[] }[];
  logs: {
    id: string;
    time: number;
    grade: Grade;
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
export const day = (t: number) => new Date(t).toDateString();
export function plan(d: Data, t: number) {
  let done = d.logs.filter((l) => !l.practice && day(l.time) === day(t));
  let due = d.rows
    .filter((r) => r.card.reps && +r.card.due <= t)
    .sort((a, b) => +a.card.due - +b.card.due);
  let fresh = d.rows
    .filter((r) => !r.card.reps)
    .slice(
      0,
      Math.max(0, d.prefs.newLimit - done.filter((l) => l.fresh).length),
    );
  return {
    done,
    queue: due.concat(fresh).slice(0, Math.max(0, d.prefs.limit - done.length)),
  };
}
export const options = (row: Row, t: number, p: Data["prefs"]) =>
  fsrs({ request_retention: p.retention / 100, enable_fuzz: false }).repeat(
    row.card,
    new Date(t),
  );
export function rate(
  d: Data,
  id: string,
  grade: Grade,
  time: number,
  practice = false,
) {
  let r = d.rows.find((r) => r.item.id === id)!;
  let previous = r.card;
  if (!practice) r.card = options(r, time, d.prefs)[grade].card;
  d.logs.push({ id, grade, time, fresh: !previous.reps, practice });
  return previous;
}
export function undo(d: Data, previous: Card) {
  let l = d.logs.pop()!;
  d.rows.find((r) => r.item.id === l.id)!.card = previous;
}
