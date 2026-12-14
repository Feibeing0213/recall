import { openDB } from "idb";
import example from "./example.json";
import { migrate, empty, merge, schema, type Data } from "./core";
const db = openDB("recall:" + new URL(".", location.href).pathname, 1, {
  upgrade(db, old) {
    if (old < 1) db.createObjectStore("data");
  },
});
export async function load(): Promise<Data> {
  let b = await db,
    tx = b.transaction("data", "readwrite");
  let d = await tx.store.get("state");
  if (!d) {
    d = empty();
    merge(
      d,
      example.cards.map((c) => schema.parse(c)),
    );
    await tx.store.put(d, "state");
  } else if (
    !d.prefs.intervals ||
    d.rows.some(
      (r: Data["rows"][number]) =>
        (r.card.reps && !r.schedule) ||
        (r.schedule?.rolling && !r.schedule.stage),
    )
  ) {
    migrate(d);
    d.rev++;
    await tx.store.put(d.rev, "rev");
    await tx.store.put(d, "state");
  }
  await tx.done;
  return d;
}
export async function save(d: Data) {
  const tx = (await db).transaction("data", "readwrite");
  if (
    ((await tx.store.get("rev")) ?? (await tx.store.get("state")).rev) !== d.rev
  )
    throw Error("其他窗口已修改数据，请刷新页面");
  d.rev++;
  await tx.store.put(d.rev, "rev");
  await tx.store.put(d, "state");
  await tx.done;
}
