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
