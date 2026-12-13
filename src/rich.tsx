import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";
import { memo, useRef, type PointerEvent } from "react";
import type { Item } from "./core";
const md = new MarkdownIt({ breaks: true, html: false }).disable([
  "image",
  "link",
  "autolink",
]);
md.inline.ruler.before("escape", "formula", (state, silent) => {
  let s = state.src,
    start = state.pos;
  if (s[start] !== "$") return false;
  let sep = s.startsWith("$$", start) ? "$$" : "$",
    end = s.indexOf(sep, start + sep.length);
  if (end < 0) return false;
  if (!silent) {
    let token = state.push("formula", "", 0);
    token.content = s.slice(start + sep.length, end);
    token.markup = sep;
  }
  state.pos = end + sep.length;
  return true;
});
md.renderer.rules.formula = (tokens, i) => {
  let t = tokens[i];
  try {
    return katex.renderToString(t.content, {
      displayMode: t.markup === "$$",
      output: "html",
      trust: false,
      maxExpand: 200,
      maxSize: 10,
      throwOnError: false,
    });
  } catch {
    return md.utils.escapeHtml(t.content);
  }
};
md.renderer.rules.text = (tokens, i) =>
  md.utils
    .escapeHtml(tokens[i].content)
    .replace(/\^([^\^\n]+)\^/g, "<sup>$1</sup>")
    .replace(/~([^~\n]+)~/g, "<sub>$1</sub>");
export const Rich = memo(({ value }: { value: string }) => (
  <div
    className="rich"
    dangerouslySetInnerHTML={{
      __html: DOMPurify.sanitize(md.render(value), {
        FORBID_TAGS: ["img", "a", "style", "iframe", "script"],
      }),
    }}
  />
));
export function Picture({
  item,
  hide,
  change,
}: {
  item: Partial<Item>;
  hide: boolean;
  change?: (x: Partial<Item>) => void;
}) {
  const start = useRef<number[]>([]);
  function point(e: PointerEvent) {
    let r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height].map(
      (v) => Math.min(1, Math.max(0, v)),
    );
  }
  let m = item.mask;
  return (
    <>
      {change && (
        <>
          <label className="btn">
            选择图片
            <input
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                let f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 5000000) return alert("图片请小于 5 MB");
                let reader = new FileReader();
                reader.onload = () =>
                  change({
                    ...item,
                    image: String(reader.result),
                    mask: undefined,
                  });
                reader.readAsDataURL(f);
              }}
            />
          </label>
          {item.image && (
            <>
              <button
                type="button"
                onClick={() => change({ ...item, image: "", mask: undefined })}
              >
                移除图片
              </button>
              <small>图片遮挡卡请在图上拖动框选区域</small>
            </>
          )}
        </>
      )}
      {item.image && (
        <div
          className="relative my-3 select-none"
          style={{ touchAction: change ? "none" : "auto" }}
          onPointerDown={(e) => {
            if (change) {
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = point(e);
            }
          }}
          onPointerMove={(e) => {
            if (!change || !e.currentTarget.hasPointerCapture(e.pointerId))
              return;
            let [x, y] = point(e),
              [a, b] = start.current;
            change({
              ...item,
              mask: [
                Math.min(x, a),
                Math.min(y, b),
                Math.abs(x - a),
                Math.abs(y - b),
              ],
            });
          }}
        >
          <img
            className="w-full"
            draggable={false}
            src={item.image}
            alt="学习配图"
          />
          {hide && m && (
            <div
              data-mask
              className="absolute rounded-sm bg-[#436754]"
              style={{
                left: m[0] * 100 + "%",
                top: m[1] * 100 + "%",
                width: m[2] * 100 + "%",
                height: m[3] * 100 + "%",
              }}
            />
          )}
        </div>
      )}
    </>
  );
}
