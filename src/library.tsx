import { useState } from "react";
import {
  schema,
  types,
  merge,
  parse,
  group,
  csvText,
  type Item,
  type Data,
} from "./core";
import { Picture } from "./rich";
import { Star } from "lucide-react";
export type Props = {
  d: Data;
  commit: (fn: (x: Data) => void) => Promise<boolean>;
};
export function download(name: string, data: unknown) {
  const a = document.createElement("a");
  a.download = "Recall-" + name;
  a.href = URL.createObjectURL(
    new Blob([typeof data === "string" ? data : JSON.stringify(data)], {
      type: name.endsWith("csv")
        ? "text/csv;charset=utf-8"
        : "application/json",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const read = async (f: File) =>
  new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer());
export function Transfer({ d, commit }: Props) {
  const [p, P] = useState<ReturnType<typeof parse>>(),
    [msg, M] = useState("");
  const existing = new Set(d.rows.map((r) => r.item.id));
  return (
    <section>
      <h2>导入与导出</h2>
      <div className="flex gap-2 flex-wrap">
        <label className="btn primary">
          导入题库
          <input
            hidden
            type="file"
            accept=".csv,.json"
            onChange={async (e) => {
              let f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              P(undefined);
              M("");
              try {
                P(parse(await read(f), /\.csv$/i.test(f.name)));
              } catch (err) {
                M("请检查 UTF-8 编码及文件格式。" + String(err).slice(0, 400));
              }
            }}
          />
        </label>
        <button
          onClick={() =>
            download("cards.json", {
              schemaVersion: 1,
              cards: d.rows.map((r) => r.item),
            })
          }
        >
          导出 JSON
        </button>
        <button
          onClick={() =>
            download("cards.csv", csvText(d.rows.map((r) => r.item)))
          }
        >
          导出 CSV
        </button>
      </div>
      {msg}
      <small>支持 UTF-8 CSV 和 JSON · 首次已载入 20 张示例卡</small>
      {p && (
        <article>
          <h3>预览 · 有效 {p.items.length} 张</h3>库内重复{" "}
          {p.items.filter((i) => existing.has(i.id)).length} · 文件内重复{" "}
          {p.duplicates}（保留首条） · 错误 {p.errors.length}
          {p.errors.slice(0, 5).map((x) => (
            <p key={x}>{x}</p>
          ))}
          {p.items.slice(0, 3).map((i) => (
            <p key={i.id}>
              {i.subject} / {i.chapter} · {i.front.slice(0, 60)}
            </p>
          ))}
          {!p.errors.length &&
            [false, true].map((u) => (
              <button
                key={+u}
                onClick={async () => {
                  if (await commit((x) => merge(x, p.items, u))) {
                    P(undefined);
                    M("导入完成");
                  }
                }}
              >
                {u ? "更新并保留记录" : "跳过重复并导入"}
              </button>
            ))}
          <button onClick={() => P(undefined)}>取消</button>
        </article>
      )}
    </section>
  );
}
export function Library({ d, commit }: Props) {
  let [s, S] = useState(""),
    [c, C] = useState(""),
    [q, Q] = useState(""),
    [tag, T] = useState(""),
    [star, F] = useState(false),
    [sel, A] = useState<string[]>([]),
    [edit, E] = useState<Partial<Item>>(),
    [max, N] = useState(40);
  let g = d.groups.find((g) => g.subject === s);
  let rows = d.rows.filter(
    ({ item: i, star: f }) =>
      (!s || i.subject === s) &&
      (!c || i.chapter === c) &&
      (!tag || i.tags.includes(tag)) &&
      (!star || f) &&
      [i.front, i.back, i.explanation, ...i.tags]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  async function category(ch: boolean, op: string) {
    let old = ch ? c : s,
      del = op === "删除",
      add = op === "新增";
    if (del && !confirm("删除 " + old + " 及其中全部卡片？")) return;
    let v = del
      ? ""
      : prompt(op + (ch ? "章节" : "课程"), add ? "" : old)?.trim();
    if (
      !del &&
      (!v ||
        v.length > 120 ||
        (ch ? g!.chapters.includes(v) : d.groups.some((a) => a.subject === v)))
    )
      return alert("名称为空、重复或过长");
    if (
      await commit((x) => {
        if (add) return group(x, ch ? s : v!, ch ? v : undefined);
        const a = x.groups.find((y) => y.subject === s)!;
        if (ch)
          a.chapters = del
            ? a.chapters.filter((y) => y !== c)
            : a.chapters.map((y) => (y === c ? v! : y));
        else if (del) x.groups = x.groups.filter((y) => y !== a);
        else a.subject = v!;
        x.rows = x.rows.filter(({ item: i }) => {
          if (i.subject !== s || (ch && i.chapter !== c)) return true;
          if (del) return false;
          i[ch ? "chapter" : "subject"] = v!;
          return true;
        });
      })
    ) {
      if (!ch) S(v!);
      C(ch ? v! : "");
      A([]);
    }
  }
  if (edit)
    return (
      <section>
        <h2>编辑闪卡</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            let obj = Object.fromEntries(new FormData(e.currentTarget));
            let v = schema.safeParse({
              ...edit,
              ...obj,
              tags: String(obj.tags)
                .split(/[,，|]/)
                .filter((t) => t.trim()),
            });
            if (!v.success)
              return alert(
                v.error.issues[0].path + " " + v.error.issues[0].message,
              );
            if (await commit((x) => merge(x, [v.data], true))) E(undefined);
          }}
        >
          {(
            [
              "subject",
              "chapter",
              "front",
              "back",
              "explanation",
              "related",
              "source",
              "tags",
            ] as const
          ).map((k, i) => (
            <label key={k}>
              {
                [
                  "课程",
                  "章节",
                  "问题",
                  "答案",
                  "解析",
                  "关联知识",
                  "来源",
                  "标签（逗号分隔）",
                ][i]
              }
              {i >= 2 && i <= 5 ? (
                <textarea name={k} defaultValue={edit[k]} />
              ) : (
                <input name={k} defaultValue={edit[k]?.toString()} list={k} />
              )}
            </label>
          ))}
          <datalist id="subject">
            {d.groups.map((a) => (
              <option key={a.subject}>{a.subject}</option>
            ))}
          </datalist>
          <datalist id="chapter">
            {[...new Set(d.groups.flatMap((a) => a.chapters))].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </datalist>
          <select name="type" defaultValue={edit.type}>
            {Object.entries(types).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Picture item={edit} change={E} hide />
          <button className="primary">保存</button>
          <button type="button" onClick={() => E(undefined)}>
            取消
          </button>
        </form>
      </section>
    );
  return (
    <>
      <Transfer d={d} commit={commit} />
      <section>
        {[false, true].map(
          (ch) =>
            (!ch || g) && (
              <div key={+ch} className="flex gap-1 items-center">
                <select
                  value={ch ? c : s}
                  onChange={(e) => {
                    if (!ch) {
                      S(e.target.value);
                      C("");
                    } else C(e.target.value);
                  }}
                >
                  <option value="">全部{ch ? "章节" : "课程"}</option>
                  {(ch ? g!.chapters : d.groups.map((a) => a.subject)).map(
                    (y) => (
                      <option key={y}>{y}</option>
                    ),
                  )}
                </select>
                {["新增", "改名", "删除"].map(
                  (a, i) =>
                    (!i || (ch ? c : s)) && (
                      <button key={a} onClick={() => category(ch, a)}>
                        {a}
                      </button>
                    ),
                )}
              </div>
            ),
        )}
        <input
          placeholder="搜索问题、答案或标签"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <div className="flex gap-2 items-center">
          <select value={tag} onChange={(e) => T(e.target.value)}>
            <option value="">全部标签</option>
            {[...new Set(d.rows.flatMap((r) => r.item.tags))].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button className={star ? "active" : ""} onClick={() => F(!star)}>
            收藏
          </button>
          <button
            className="primary"
            onClick={() =>
              E({ id: crypto.randomUUID(), subject: s, chapter: c })
            }
          >
            ＋ 新卡
          </button>
        </div>
        <button onClick={() => A(sel.length ? [] : rows.map((r) => r.item.id))}>
          {sel.length ? "取消选择 " + sel.length : "全选 " + rows.length}
        </button>
        {!!sel.length &&
          ["收藏", "取消收藏", "删除"].map((v, j) => (
            <button
              key={v}
              onClick={async () => {
                if (j === 2 && !confirm("删除所选 " + sel.length + " 张？"))
                  return;
                if (
                  await commit((x) => {
                    const ids = new Set(sel);
                    x.rows = x.rows.filter((r) => {
                      if (!ids.has(r.item.id)) return true;
                      r.star = !j;
                      return j !== 2;
                    });
                  })
                )
                  A([]);
              }}
            >
              {v}
            </button>
          ))}
        {!rows.length && <p>暂无匹配卡片</p>}
        {rows.slice(0, max).map(({ item: i, star, schedule }) => (
          <article className="flex items-center gap-2" key={i.id}>
            <input
              type="checkbox"
              checked={sel.includes(i.id)}
              onChange={(e) =>
                A(
                  e.target.checked
                    ? [...sel, i.id]
                    : sel.filter((id) => id !== i.id),
                )
              }
            />
            <button
              className="plain flex-1 text-left"
              onClick={() => {
                E(i);
                scrollTo(0, 0);
              }}
            >
              <small>
                {i.subject} · {i.chapter}
              </small>
              <small>
                {!schedule
                  ? "未学习"
                  : schedule.completed
                    ? "已掌握"
                    : !schedule.stage
                      ? "当日巩固"
                      : (schedule.worst ? "巩固中 · " : "") +
                        "长期第 " +
                        schedule.stage +
                        " 阶段 · " +
                        schedule.rolling}
                {schedule?.extra && " · 强化 " + schedule.extra}
              </small>
              {i.front}
            </button>
            <button
              aria-label="切换收藏"
              onClick={() =>
                commit((x) => {
                  x.rows.find((r) => r.item.id === i.id)!.star = !star;
                })
              }
            >
              <Star size={17} fill={star ? "currentColor" : "none"} />
            </button>
          </article>
        ))}
        {rows.length > max && (
          <button onClick={() => N(max + 40)}>显示更多</button>
        )}
      </section>
    </>
  );
}
