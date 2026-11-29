/**
 * قراءة جدول من ملف Excel (xlsx) أو CSV في المتصفح، بلا مكتبات خارجية:
 * ملف xlsx أرشيف zip؛ نقرأ فهرسه ونفك الورقة الأولى والنصوص المشتركة بـ DecompressionStream.
 */

export async function readSheet(file: File): Promise<string[][]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZip) return parseCsv(decodeText(buf));
  const files = zipIndex(buf);
  const read = async (name: string) => {
    const e = files.get(name);
    return e ? new TextDecoder().decode(await unzipEntry(buf, e)) : null;
  };
  const wb = await read("xl/workbook.xml");
  const rels = await read("xl/_rels/workbook.xml.rels");
  let sheetPath = "xl/worksheets/sheet1.xml";
  if (wb && rels) {
    const first = new DOMParser().parseFromString(wb, "application/xml").getElementsByTagName("sheet")[0];
    const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = [...new DOMParser().parseFromString(rels, "application/xml").getElementsByTagName("Relationship")]
      .find((r) => r.getAttribute("Id") === rid);
    const target = rel?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  }
  const sheet = await read(sheetPath);
  if (!sheet) throw new Error("لم نجد ورقة في الملف");
  const ssXml = await read("xl/sharedStrings.xml");
  const shared = ssXml
    ? [...new DOMParser().parseFromString(ssXml, "application/xml").getElementsByTagName("si")].map((si) =>
      [...si.getElementsByTagName("t")].map((t) => t.textContent ?? "").join(""))
    : [];
  const doc = new DOMParser().parseFromString(sheet, "application/xml");
  const out: string[][] = [];
  for (const row of [...doc.getElementsByTagName("row")]) {
    const r = Number(row.getAttribute("r") ?? out.length + 1) - 1;
    const cells: string[] = [];
    for (const c of [...row.getElementsByTagName("c")]) {
      const ref = c.getAttribute("r") ?? "";
      const col = colIndex(ref.replace(/[0-9]/g, "")) ?? cells.length;
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      let val = v;
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = [...c.getElementsByTagName("t")].map((x) => x.textContent ?? "").join("");
      else if (t === "b") val = v === "1" ? "نعم" : "لا";
      else if (/^-?\d+\.\d+$/.test(v)) val = String(Number(Number(v).toFixed(6)));
      cells[col] = val.trim();
    }
    out[r] = Array.from(cells, (x) => x ?? "");
  }
  return Array.from(out, (x) => x ?? []).filter((r) => r.some((c) => c));
}

function colIndex(letters: string) {
  if (!letters) return null;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function decodeText(buf: Uint8Array) {
  const utf8 = new TextDecoder("utf-8").decode(buf);
  // ملفات إكسل القديمة بالعربية قد تكون بترميز ويندوز
  if (utf8.includes("�")) {
    try { return new TextDecoder("windows-1256").decode(buf); } catch { /* يبقى utf-8 */ }
  }
  return utf8.replace(/^﻿/, "");
}

export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") && !first.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((c) => c));
}

type Entry = { method: number; size: number; offset: number };

function zipIndex(buf: Uint8Array) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("الملف تالف أو ليس ملف Excel");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const map = new Map<string, Entry>();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    map.set(name, { method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

async function unzipEntry(buf: Uint8Array, e: Entry): Promise<Uint8Array> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  const data = buf.slice(start, start + e.size);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new Error("صيغة ضغط غير مدعومة");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
