import test from "node:test";
import a from "node:assert/strict";
import {
  empty,
  merge,
  parse,
  rate,
  undo,
  options,
  plan,
  csvText,
} from "./src/core.ts";
import example from "./src/example.json" with { type: "json" };
const items = parse(JSON.stringify(example)).items;
import { restore } from "./src/backup.ts";
test("backup, practice and limits", () => {
  let d = setup();
  d.rows[0].star = true;
  d.prefs.limit = 1;
  let t = Date.now();
  rate(d, items[0].id, 4, t);
  let orig = structuredClone(d.rows);
  rate(d, items[0].id, 1, t, true);
  a.deepEqual(d.rows, orig);
  a.equal(plan(d, t).queue.length, 0);
  let copy = restore(JSON.stringify({ backupVersion: 1, data: d }));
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
  a.deepEqual(d.rows[0].card, before.rows[0].card);
  a.deepEqual(d.logs, before.logs);
});
test("4 grades, undo", () => {
  let dues = new Set();
  for (let g = 1; g <= 4; g++) {
    let d = setup(),
      t = Date.now(),
      orig = structuredClone(d),
      expected = options(d.rows[0], t, d.prefs)[g].card;
    let prev = rate(d, items[0].id, g, t);
    a.deepEqual(d.rows[0].card, expected);
    dues.add(+expected.due - t);
    undo(d, prev);
    a.deepEqual(d, orig);
  }
  a.equal(dues.size, 4);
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
