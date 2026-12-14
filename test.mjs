import test from "node:test";
import a from "node:assert/strict";
import {
  empty,
  merge,
  parse,
  rate,
  undo,
  day,
  category,
  dates,
  migrate,
  restart,
  intervalSchema,
  hint,
  plan,
  csvText,
} from "./src/core.ts";
import example from "./src/example.json" with { type: "json" };
const items = parse(JSON.stringify(example)).items;
import { restore } from "./src/backup.ts";
test("backup, practice and limits", () => {
  let d = setup();
  d.rows[0].star = true;
  d.prefs.newLimit = 1;
  let t = Date.now();
  rate(d, items[0].id, 3, t);
  let orig = structuredClone(d.rows);
  rate(d, items[0].id, 1, t, true);
  a.deepEqual(d.rows, orig);
  a.equal(plan(d, t).fresh.length, 0);
  let copy = restore(JSON.stringify({ backupVersion: 2, data: d }));
  a.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(d)));
  a.ok(copy.rows[0].card.due instanceof Date);
  a.throws(() => restore("{}"));
});
const setup = () => {
  let d = empty();
  merge(d, items);
  return d;
};
test("1200 JSON and CSV, duplicate and update", () => {
  let many = Array.from({ length: 1200 }, (_, i) => ({
    ...items[i % 20],
    id: String(i),
    front: '问,题"\n' + i,
  }));
  let d = empty();
  merge(d, parse(JSON.stringify({ schemaVersion: 1, cards: many })).items);
  let again = parse(csvText(many), true).items;
  a.deepEqual(again, many);
  merge(d, again);
  a.equal(d.rows.length, 1200);
  rate(d, "0", 3, Date.now());
  let before = structuredClone(d);
  merge(d, [{ ...many[0], front: "新版" }], true);
  a.equal(d.rows[0].item.front, "新版");
  a.deepEqual(d.rows[0].schedule, before.rows[0].schedule);
  a.deepEqual(d.logs, before.logs);
});
test("images, malformed CSV and stable IDs", () => {
  let i = {
    ...items[0],
    id: "-test",
    type: "image_occlusion",
    image: "data:image/png;base64,AAAA",
    mask: [0, 0, 0.5, 0.6],
  };
  a.deepEqual(parse(csvText([i]), true).items, [i]);
  a.equal(
    parse(
      JSON.stringify({
        schemaVersion: 1,
        cards: [
          { ...i, mask: [1, 1, 1, 1] },
          { ...i, image: "https://example.org" },
        ],
      }),
    ).errors.length,
    2,
  );
  a.throws(() => parse("id,subject\na,b,c", true));
});
test("validation", () => {
  a.throws(() => parse("{}"));
  a.equal(
    parse(JSON.stringify({ schemaVersion: 1, cards: [{}, ...items, ...items] }))
      .duplicates,
    20,
  );
  a.equal(
    parse(JSON.stringify({ schemaVersion: 1, cards: [{}] })).errors.length,
    1,
  );
  a.equal(plan(empty(), Date.now()).queue.length, 0);
});
const at = (n, h = 12, m = 0) => +new Date(2026, 11, n, h, m);
const date = (n) => day(at(n));
const state = (d) => d.rows[0].schedule;
const mark = (d, g, n = 14, i = 0) => rate(d, items[i].id, g, at(n));
const due = (d, n) => plan(d, at(n)).queue.map((r) => r.item.id);
test("A/B/C/D: distinct first rounds, tomorrow and three days", () => {
  const d = setup();
  d.prefs.newLimit = 4;
  mark(d, 1);
  mark(d, 2, 14, 1);
  mark(d, 3, 14, 2);
  a.equal(plan(d, at(14)).learned, 3);
  a.deepEqual(plan(d, at(14)).fresh, [d.rows[3]]);
  a.deepEqual(due(d, 14), ["recall-1", "recall-2"]);
  for (const g of [1, 1, 2]) {
    mark(d, g);
    a.deepEqual(due(d, 14), ["recall-2", "recall-1"]);
    a.equal(plan(d, at(14)).reviewed, 0);
    a.ok(!state(d).rolling);
  }
  a.equal(state(d).forgotten, 3);
  mark(d, 3);
  mark(d, 3, 14, 1);
  a.equal(plan(d, at(14)).reviewed, 2);
  a.deepEqual(due(d, 15), ["recall-1"]);
  mark(d, 3, 15);
  a.equal(state(d).rolling, date(17));
  a.deepEqual(due(d, 17), ["recall-1", "recall-2", "recall-3"]);
  a.equal(d.rows[3].schedule, undefined);
  a.equal(plan(d, at(17)).fresh[0].item.id, "recall-4");
});
test("late partial mastery starts a new three-day window", () => {
  const d = setup();
  mark(d, 2);
  a.equal(category(state(d), date(15)), "逾期复习");
  mark(d, 3, 15);
  a.equal(state(d).mastered, date(15));
  a.deepEqual(dates(state(d)), [date(18)]);
});
test("overlapping extra + rolling after long absence count once", () => {
  const d = setup();
  mark(d, 1);
  mark(d, 3);
  a.deepEqual(due(d, 25), ["recall-1"]);
  mark(d, 2, 25);
  mark(d, 1, 25);
  a.deepEqual(dates(state(d)), [date(15), date(17)]);
  mark(d, 3, 25);
  a.deepEqual(dates(state(d)), [date(28)]);
  a.equal(plan(d, at(25)).reviewed, 1);
});
test("same day success clears overdue initial and extra together", () => {
  const d = setup();
  mark(d, 1);
  mark(d, 3, 15);
  a.deepEqual(dates(state(d)), [date(18)]);
});
test("undo each transition restores full snapshot and order", () => {
  const d = setup();
  for (const [g, n] of [
    [1, 14],
    [2, 14],
    [3, 14],
    [1, 15],
    [3, 15],
    [2, 17],
    [3, 17],
  ]) {
    const before = structuredClone(d);
    undo(d, mark(d, g, n));
    a.deepEqual(d, before);
    a.deepEqual(plan(d, at(n)), plan(before, at(n)));
    mark(d, g, n);
  }
});
test("midnight and year boundary", () => {
  const d = setup();
  rate(d, items[0].id, 1, at(31, 23, 59));
  a.equal(state(d).extra, "2027-01-01");
  a.equal(plan(d, at(32, 0)).learned, 0);
  rate(d, items[0].id, 3, at(32, 0));
  a.equal(state(d).rolling, "2027-01-04");
});
test("v1 backup preserves grades, FSRS, prefs, stars and ignores practice", () => {
  const d = setup();
  d.prefs.retention = 88;
  for (let i = 0; i < 4; i++) {
    const r = d.rows[i];
    r.star = true;
    Object.assign(r.card, {
      reps: 1,
      last_review: new Date(at(14)),
      due: new Date(at(29)),
      state: 2,
    });
    d.logs.push({
      id: r.item.id,
      practice: false,
      grade: i + 1,
      time: at(14),
      fresh: true,
    });
  }
  rate(d, items[4].id, 1, at(14), true);
  const copy = restore(JSON.stringify({ backupVersion: 1, data: d }));
  a.deepEqual(copy.logs, d.logs);
  a.equal(copy.prefs.retention, 88);
  a.equal(copy.rows[3].card.reps, 1);
  a.equal(copy.rows[3].star, true);
  a.deepEqual(due(copy, 14), ["recall-1", "recall-2"]);
  a.equal(copy.rows[3].schedule.rolling, date(17));
  a.equal(copy.rows[4].schedule, undefined);
  const original = structuredClone(copy);
  migrate(copy);
  a.deepEqual(copy, original);
});
test("extra failure does not postpone rolling; no minute labels", () => {
  const d = setup();
  mark(d, 1);
  mark(d, 3);
  mark(d, 2, 15);
  a.equal(hint(state(d), 3, at(15)), "12-17 复习");
  mark(d, 3, 16);
  a.equal(state(d).rolling, date(17));
});

test("old FSRS state without complete logs is not reset or guessed mastered", () => {
  const d = setup(),
    r = d.rows[0];
  Object.assign(r.card, {
    reps: 2,
    last_review: new Date(at(12)),
    due: new Date(at(31)),
    state: 2,
  });
  migrate(d);
  a.equal(state(d).initial, undefined);
  a.equal(state(d).mastered, undefined);
  a.equal(category(state(d), date(14)), "逾期复习");
  a.equal(plan(d, at(14)).fresh.length, 19);
  a.throws(() => mark(d, 4));
});
test("rolling failure and partial stay due until success, even with old cap zero", () => {
  const d = setup();
  d.prefs.limit = 0;
  mark(d, 3);
  a.deepEqual(due(d, 16), []);
  mark(d, 1, 17);
  mark(d, 2, 17);
  a.equal(plan(d, at(17)).reviewed, 0);
  a.deepEqual(due(d, 18), ["recall-1"]);
  mark(d, 3, 18);
  a.deepEqual(dates(state(d)), [date(21)]);
  a.equal(state(d).mastered, date(14));
  a.equal(state(d).lastReview, date(18));
});

test("3/10/24 days, final undo, practice and explicit restart", () => {
  const d = setup();
  mark(d, 3);
  for (const [stage, n] of [
    [1, 17],
    [2, 24],
    [3, 38],
  ]) {
    a.equal(state(d).stage, stage);
    a.equal(state(d).rolling, date(n));
    a.deepEqual(due(d, n - 1), []);
    const before = structuredClone(d);
    undo(d, mark(d, 3, n));
    a.deepEqual(d, before);
    mark(d, 3, n);
  }
  a.equal(state(d).completed, date(38));
  a.deepEqual(dates(state(d)), []);
  a.deepEqual(due(d, 999), []);
  rate(d, items[0].id, 1, at(40), true);
  const restored = restore(JSON.stringify({ backupVersion: 3, data: d }));
  a.equal(state(restored).completed, date(38));
  restart(restored, items[0].id, at(41));
  a.equal(state(restored).stage, 1);
  a.equal(state(restored).rolling, date(44));
  a.deepEqual(restored.logs, d.logs);
  a.equal(state(restored).mastered, date(14));
});
test("stage 3 worst grade survives backup and midnight, undo restores worst", () => {
  let d = setup();
  for (const n of [14, 17, 24]) mark(d, 3, n);
  mark(d, 2, 38);
  undo(d, mark(d, 1, 38));
  a.equal(state(d).worst, 2);
  mark(d, 1, 38);
  mark(d, 2, 38);
  d = restore(JSON.stringify({ backupVersion: 3, data: d }));
  a.equal(state(d).worst, 1);
  mark(d, 3, 39);
  a.equal(state(d).stage, 1);
  a.equal(state(d).rolling, date(42));
  a.equal(state(d).worst, undefined);
});
test("partial repeats original stage and duration after settings change", () => {
  const d = setup();
  mark(d, 3);
  mark(d, 3, 19);
  a.equal(state(d).rolling, date(26));
  d.prefs.intervals = [1, 2, 5, 10];
  mark(d, 2, 26);
  mark(d, 2, 26);
  mark(d, 3, 27);
  a.equal(state(d).stage, 2);
  a.equal(state(d).rolling, date(34));
  mark(d, 3, 34);
  a.equal(state(d).rolling, date(39));
  d.prefs.intervals = [1];
  mark(d, 3, 39);
  a.equal(state(d).completed, date(39));
});
test("custom single day overlaps extra; extra-only attempts never penalize next stage", () => {
  const d = setup();
  d.prefs.intervals = [1];
  mark(d, 1);
  mark(d, 3);
  a.equal(due(d, 15).length, 1);
  mark(d, 3, 15);
  a.equal(state(d).completed, date(15));
  const b = setup();
  mark(b, 1);
  mark(b, 3);
  mark(b, 1, 15);
  mark(b, 3, 15);
  a.equal(state(b).stage, 1);
  mark(b, 3, 17);
  a.equal(state(b).stage, 2);
  for (const list of [[], [0], [1.5], [-1]])
    a.equal(intervalSchema.safeParse(list).success, false);
});
test("v2 migration keeps due date and recovers worst from official retries", () => {
  const d = setup();
  mark(d, 3);
  mark(d, 1, 17);
  mark(d, 2, 17);
  delete d.prefs.intervals;
  for (const k of ["stage", "interval", "worst"]) delete state(d)[k];
  const b = restore(JSON.stringify({ backupVersion: 2, data: d }));
  a.equal(state(b).worst, 1);
  a.equal(state(b).rolling, date(17));
  a.equal(state(b).interval, 3);
  mark(b, 3, 18);
  a.equal(state(b).rolling, date(21));
});

test("old FSRS due attempt remains incomplete and cannot advance by retry", () => {
  const d = setup();
  const r = d.rows[0];
  Object.assign(r.card, {
    reps: 3,
    last_review: new Date(at(18)),
    due: new Date(at(19)),
    state: 3,
  });
  for (const [n, g] of [
    [14, 4],
    [17, 1],
    [18, 2],
  ])
    d.logs.push({
      id: r.item.id,
      time: at(n),
      grade: g,
      fresh: n === 14,
      practice: false,
    });
  migrate(d);
  a.equal(state(d).worst, 1);
  mark(d, 3, 18);
  a.equal(state(d).stage, 1);
  a.equal(state(d).rolling, date(21));
});
