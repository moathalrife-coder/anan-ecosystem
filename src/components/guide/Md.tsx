import { Fragment, type ReactNode } from "react";

/** عرض بسيط لنص الدليل: فقرات، قوائم، جداول، وخط عريض **…** */
function inline(text: string): ReactNode {
  const out: ReactNode[] = [];
  text.split(/(\*\*[^*]+\*\*)/g).forEach((t, i) => {
    if (!t) return;
    out.push(t.startsWith("**") && t.endsWith("**") ? <b key={i}>{t.slice(2, -2)}</b> : <Fragment key={i}>{t}</Fragment>);
  });
  return out;
}

const isBullet = (l: string) => /^-\s/.test(l);
const isNum = (l: string) => /^\d+\.\s/.test(l);
const isRow = (l: string) => l.startsWith("|");
const cells = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function Md({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i].trim();
    if (!l) { i++; continue; }
    if (isBullet(l) || isNum(l)) {
      const num = isNum(l);
      const items: string[] = [];
      while (i < lines.length && (num ? isNum(lines[i].trim()) : isBullet(lines[i].trim()))) {
        items.push(lines[i].trim().replace(/^(-|\d+\.)\s+/, ""));
        i++;
      }
      const Tag = num ? "ol" : "ul";
      blocks.push(
        <Tag key={i} className={`m-0 ps-5 flex flex-col gap-1.5 ${num ? "list-decimal" : "list-disc"} marker:text-muted`}>
          {items.map((it, k) => <li key={k} className="ps-1">{inline(it)}</li>)}
        </Tag>,
      );
      continue;
    }
    if (isRow(l)) {
      const rows: string[][] = [];
      while (i < lines.length && isRow(lines[i].trim())) {
        const r = cells(lines[i].trim());
        if (!r.every((c) => /^:?-{3,}:?$/.test(c))) rows.push(r);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <Fragment key={i}>
        {/* على الجوال: كل صف بطاقة بعناوين أعمدتها */}
        <ul className="sm:hidden m-0 p-0 list-none flex flex-col gap-2">
          {body.map((r, k) => (
            <li key={k} className="rounded-[12px] bg-page p-3 flex flex-col gap-1.5">
              <b className="text-[15px]">{inline(r[0])}</b>
              {r.slice(1).map((c, j) => (
                <span key={j} className="text-[14px] leading-6">
                  {r.length > 2 && <span className="text-muted">{head[j + 1]}: </span>}
                  {inline(c)}
                </span>
              ))}
            </li>
          ))}
        </ul>
        <div className="hidden sm:block overflow-x-auto -mx-1 px-1">
          <table className="w-full border-collapse text-[14px] leading-6">
            <thead>
              <tr>{head.map((h, k) => <th key={k} className="text-start font-semibold bg-page px-3 py-2 first:rounded-s-[8px] last:rounded-e-[8px]">{inline(h)}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, k) => (
                <tr key={k} className="border-t border-line">
                  {r.map((c, j) => <td key={j} className={`px-3 py-2 align-top ${j === 0 ? "font-semibold min-w-[110px]" : "min-w-[160px]"}`}>{inline(c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Fragment>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBullet(lines[i].trim()) && !isNum(lines[i].trim()) && !isRow(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push(<p key={i} className="m-0">{inline(para.join(" "))}</p>);
  }
  return <div className={`flex flex-col gap-3 text-[15px] leading-7 ${className}`}>{blocks}</div>;
}
