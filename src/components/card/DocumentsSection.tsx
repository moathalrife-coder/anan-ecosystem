"use client";

import { stageLarge } from "@/lib/stage";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Group, Input, Select } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { FOLDERS, VIS, daysLeft, sizeLabel, type AutoDoc, type Doc, type Folder, type Vis } from "@/lib/marketing";
import { addDocument, removeDocument, replaceDocument, updateDocument } from "@/app/(app)/projects/[id]/card/actions";

type Dlg = { k: "up" } | { k: "doc"; id: string } | { k: "edit"; id: string } | { k: "replace"; id: string } | { k: "remove"; id: string } | null;

export function DocumentsSection({ projectId, docs, autoDocs, canUpload, leadersLevel, canEditAll, userId, today }: {
  projectId: string; docs: Doc[]; autoDocs: AutoDoc[]; canUpload: boolean; leadersLevel: boolean; canEditAll: boolean; userId: string; today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [q, setQ] = useState("");
  const [ff, setFf] = useState<Folder | null>(null);
  const close = () => { setDlg(null); setError(null); };
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      if (after) after(); else close();
      router.refresh();
    });

  const current = docs.filter((d) => !d.superseded);
  const t = q.trim();
  const match = (name: string) => !t || name.includes(t);
  const visOptions = (Object.keys(VIS) as Vis[]).filter((v) => v !== "leaders" || leadersLevel);
  const canEdit = (d: Doc) => canEditAll || d.uploaded_by === userId;
  const total = current.length + autoDocs.length;
  const doc = (id: string) => docs.find((d) => d.id === id)!;
  const versions = (d: Doc) => {
    const out: Doc[] = [];
    let cur: Doc | undefined = d;
    while (cur) { out.push(cur); cur = cur.previous_id ? docs.find((x) => x.id === cur!.previous_id) : undefined; }
    return out;
  };
  const expiry = (d: Doc) => {
    const n = daysLeft(d.expires_on, today);
    if (n === null) return null;
    return n < 0 ? <Badge tone="danger">انتهى</Badge> : n <= 30 ? <Badge tone="warning">ينتهي خلال {n} يوماً</Badge> : null;
  };

  return (
    <Section order={0} title="المستندات" lead="ملف المشروع: العقود والخطابات والعروض وغيرها. كل مستند يراه من حددت له."
      action={canUpload ? <Button onClick={() => setDlg({ k: "up" })}><Icon name="upload" size={16} />رفع مستند</Button> : undefined}>
      {!dlg && <FormError error={error} />}
      {total > 6 && (
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم المستند" aria-label="ابحث في المستندات" />
      )}
      <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
        <Pill on={ff === null} onClick={() => setFf(null)}>الكل</Pill>
        {FOLDERS.map((f) => <Pill key={f.key} on={ff === f.key} onClick={() => setFf(ff === f.key ? null : f.key)}>{f.label}</Pill>)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {FOLDERS.filter((f) => ff === null || ff === f.key).map((f) => {
          const mine = current.filter((d) => d.folder === f.key && match(d.name));
          const autos = autoDocs.filter((d) => d.folder === f.key && match(d.name));
          if (ff === null && t && !mine.length && !autos.length) return null;
          return (
            <Surface key={f.key} className="py-3">
              <h3 className="m-0 flex items-center gap-2 font-display text-[16px] font-semibold text-navy min-h-10">
                <Icon name={f.icon} size={20} className="text-blue" />{f.label}
                <span className="text-[13px] text-muted font-normal">{mine.length + autos.length || ""}</span>
              </h3>
              {f.note && <p className="m-0 text-[13px] text-muted">{f.note}</p>}
              {!mine.length && !autos.length ? (
                <p className="m-0 py-2 text-[14px] text-muted">لا مستندات.</p>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col">
                  {autos.map((d) => (
                    <li key={d.id} className="border-t border-line first:border-t-0">
                      <Link href={d.href} className="min-h-14 py-2 flex items-center gap-3 text-navy no-underline rounded-[12px] hover:bg-soft px-1">
                        <Icon name={f.icon} size={20} className="text-muted flex-none" />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold break-words">{d.name}</span>
                          <span className="text-[13px] text-muted">{d.by} · {formatDate(d.at)}</span>
                        </span>
                        <Badge tone="info">تلقائي</Badge>
                      </Link>
                    </li>
                  ))}
                  {mine.map((d) => (
                    <li key={d.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => setDlg({ k: "doc", id: d.id })}
                        className="w-full min-h-14 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1">
                        <Icon name={f.icon} size={20} className="text-muted flex-none" />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold break-words">{d.name}</span>
                          <span className="text-[13px] text-muted break-words">
                            {[d.by, formatDate(d.created_at), d.expires_on ? `ينتهي ${formatDate(d.expires_on)}` : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          {expiry(d)}
                          {d.visibility !== "team" && <Badge tone="info">{VIS[d.visibility].label}</Badge>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          );
        })}
      </div>

      {dlg?.k === "up" && (
        <DocForm title="رفع مستند" visOptions={visOptions} pending={pending} error={error} onClose={close} withFile
          initial={{ name: "", folder: ff && ff !== "designs" && ff !== "minutes" ? ff : "contracts", vis: "team", expires: null }}
          onSubmit={(fd) => { fd.set("project", projectId); run(async () => (await stageLarge(fd, `docs/${projectId}`).then((e) => e && { ok: false, error: e })) || addDocument(fd)); }} />
      )}
      {dlg?.k === "edit" && (() => {
        const d = doc(dlg.id);
        return (
          <DocForm title="تعديل بيانات المستند" visOptions={(Object.keys(VIS) as Vis[]).filter((v) => visOptions.includes(v) || v === d.visibility)}
            pending={pending} error={error} onClose={() => setDlg({ k: "doc", id: d.id })}
            initial={{ name: d.name, folder: d.folder, vis: d.visibility, expires: d.expires_on }}
            onSubmit={(fd) => run(() => updateDocument({
              project: projectId, id: d.id, name: String(fd.get("name") ?? ""), folder: String(fd.get("folder") ?? ""),
              vis: String(fd.get("vis") ?? ""), expires: String(fd.get("expires") ?? "") || null,
            }), () => setDlg({ k: "doc", id: d.id }))} />
        );
      })()}
      {dlg?.k === "replace" && (() => {
        const d = doc(dlg.id);
        return (
          <ReplaceDlg d={d} pending={pending} error={error} onClose={() => setDlg({ k: "doc", id: d.id })}
            onSubmit={(fd) => { fd.set("project", projectId); fd.set("id", d.id); run(async () => (await stageLarge(fd, `docs/${projectId}`).then((e) => e && { ok: false, error: e })) || replaceDocument(fd)); }} />
        );
      })()}
      {dlg?.k === "remove" && (
        <RemoveDlg pending={pending} error={error} onClose={() => setDlg({ k: "doc", id: dlg.id })}
          onSubmit={(reason) => run(() => removeDocument(projectId, dlg.id, reason))} />
      )}
      {dlg?.k === "doc" && (() => {
        const d = doc(dlg.id);
        if (!d) return null;
        const fo = FOLDERS.find((x) => x.key === d.folder)!;
        const vs = versions(d);
        return (
          <Modal open onClose={close} title={d.name} subtitle={fo.label} icon={fo.icon} size="lg"
            footer={canEdit(d) ? (
              <>
                <Button variant="link" onClick={() => setDlg({ k: "remove", id: d.id })}>حذف</Button>
                <span className="flex-1" />
                <Button variant="ghost" onClick={() => setDlg({ k: "edit", id: d.id })}><Icon name="edit" size={16} />تعديل البيانات</Button>
                <Button variant="ghost" onClick={() => setDlg({ k: "replace", id: d.id })}><Icon name="upload" size={16} />نسخة أحدث</Button>
              </>
            ) : null}>
            <FormError error={error} />
            <div className="flex flex-wrap gap-2">
              <Badge tone={d.visibility === "team" ? "neutral" : "info"}><Icon name={VIS[d.visibility].icon} size={14} />{VIS[d.visibility].label}</Badge>
              {expiry(d)}
            </div>
            <div className="flex flex-col">
              {[["رفعه", d.by ?? "غير معروف"], ["التاريخ", formatDate(d.created_at)], ["الملف", d.file_name], ...(d.size_bytes ? [["الحجم", sizeLabel(d.size_bytes)]] : []),
                ...(d.expires_on ? [["ينتهي", formatDate(d.expires_on)]] : [])].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2 border-t border-line first:border-t-0 text-[15px]">
                  <span className="text-muted flex-none">{k}</span><span dir="auto" className="text-end break-all min-w-0">{v}</span>
                </div>
              ))}
            </div>
            {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="self-start inline-flex items-center gap-2 min-h-10 px-4 rounded-[12px] bg-blue text-white font-semibold text-[14px] no-underline hover:text-white"><Icon name="view" size={16} />فتح الملف</a>}
            <Group label={vs.length > 1 ? `النسخ (${vs.length})` : "النسخ"}>
              <ul className="m-0 p-0 list-none flex flex-col">
                {vs.map((v, i) => (
                  <li key={v.id} className="flex items-center gap-3 py-2 border-t border-line first:border-t-0 text-[14px]">
                    <Badge tone={i === 0 ? "success" : "neutral"}>{i === 0 ? "الحالية" : "سابقة"}</Badge>
                    <span className="flex-1 min-w-0 text-muted break-words">{formatDate(v.created_at)} · {v.by ?? ""}</span>
                    {i > 0 && v.url && <a href={v.url} target="_blank" rel="noreferrer" className="min-h-10 inline-flex items-center font-semibold">فتح</a>}
                  </li>
                ))}
              </ul>
            </Group>
          </Modal>
        );
      })()}
    </Section>
  );
}

type FormInit = { name: string; folder: Folder; vis: Vis; expires: string | null };

function DocForm({ title, initial, visOptions, withFile, pending, error, onClose, onSubmit }: {
  title: string; initial: FormInit; visOptions: Vis[]; withFile?: boolean; pending: boolean; error: string | null;
  onClose: () => void; onSubmit: (fd: FormData) => void;
}) {
  const [v, setV] = useState(initial);
  const [hasExp, setHasExp] = useState(!!initial.expires);
  const [file, setFile] = useState<File | null>(null);
  const ok = v.name.trim().length >= 2 && (!withFile || !!file) && (!hasExp || !!v.expires);
  const submit = () => {
    const fd = new FormData();
    fd.set("name", v.name.trim());
    fd.set("folder", v.folder);
    fd.set("vis", v.vis);
    fd.set("expires", hasExp ? v.expires ?? "" : "");
    if (file) fd.set("file", file);
    onSubmit(fd);
  };
  return (
    <Modal open onClose={onClose} title={title} subtitle="ملف المشروع" icon={withFile ? "upload" : "edit"}
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={submit} disabled={!ok || pending}>{pending ? "جارٍ الحفظ…" : withFile ? "رفع" : "حفظ"}</Button></>}>
      <FormError error={error} />
      {withFile && (
        <label className="flex items-center gap-3 min-h-14 px-3 rounded-[12px] border border-dashed border-line-strong cursor-pointer">
          <Icon name="upload" size={20} className="text-blue" />
          <span className="flex-1 min-w-0 text-[15px] break-all">{file ? file.name : "اختر الملف (حتى 20 ميغابايت)"}</span>
          <input type="file" className="sr-only" onChange={(e) => {
            const x = e.target.files?.[0] ?? null;
            setFile(x);
            if (x && !v.name) setV({ ...v, name: x.name.replace(/\.[^.]+$/, "").slice(0, 150) });
          }} />
        </label>
      )}
      <Field label="اسم المستند"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={150} /></Field>
      <Field label="المجلد">
        <Select value={v.folder} onChange={(e) => setV({ ...v, folder: e.target.value as Folder })}>
          {FOLDERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </Select>
      </Field>
      <Group label="من يراه" hint={VIS[v.vis].hint}>
        <div className="flex flex-wrap gap-2">{visOptions.map((k) => <Pill key={k} on={v.vis === k} onClick={() => setV({ ...v, vis: k })}>{VIS[k].label}</Pill>)}</div>
      </Group>
      <Group label="له تاريخ انتهاء؟" hint="مثل التصاريح والعقود. يظهر تنبيه قبل انتهائه بشهر.">
        <div className="flex gap-2"><Pill on={!hasExp} onClick={() => setHasExp(false)}>لا</Pill><Pill on={hasExp} onClick={() => setHasExp(true)}>نعم</Pill></div>
      </Group>
      {hasExp && <Field label="ينتهي في"><Input type="date" value={v.expires ?? ""} onChange={(e) => setV({ ...v, expires: e.target.value })} /></Field>}
    </Modal>
  );
}

function ReplaceDlg({ d, pending, error, onClose, onSubmit }: { d: Doc; pending: boolean; error: string | null; onClose: () => void; onSubmit: (fd: FormData) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [exp, setExp] = useState(d.expires_on ?? "");
  return (
    <Modal open onClose={onClose} title="نسخة أحدث" subtitle={d.name} icon="upload"
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button disabled={!file || pending} onClick={() => { const fd = new FormData(); fd.set("file", file!); fd.set("expires", exp); onSubmit(fd); }}>{pending ? "جارٍ الرفع…" : "رفع النسخة"}</Button></>}>
      <FormError error={error} />
      <p className="m-0 text-[14px] text-muted">النسخة الحالية تبقى في سجل النسخ.</p>
      <label className="flex items-center gap-3 min-h-14 px-3 rounded-[12px] border border-dashed border-line-strong cursor-pointer">
        <Icon name="upload" size={20} className="text-blue" />
        <span className="flex-1 min-w-0 text-[15px] break-all">{file ? file.name : "اختر الملف"}</span>
        <input type="file" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <Field label="ينتهي في (اختياري)"><Input type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></Field>
    </Modal>
  );
}

function RemoveDlg({ pending, error, onClose, onSubmit }: { pending: boolean; error: string | null; onClose: () => void; onSubmit: (r: string) => void }) {
  const [r, setR] = useState("");
  return (
    <Modal open onClose={onClose} title="حذف المستند" subtitle="يختفي من ملف المشروع ويبقى في سجل التدقيق" icon="trash"
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={() => onSubmit(r)} disabled={r.trim().length < 3 || pending}>حذف</Button></>}>
      <FormError error={error} />
      <Field label="سبب الحذف"><Input value={r} onChange={(e) => setR(e.target.value)} maxLength={500} placeholder="مثال: رُفع بالخطأ" /></Field>
    </Modal>
  );
}
