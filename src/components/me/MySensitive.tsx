"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card, Caption } from "@/components/ui/Card";
import { Section } from "@/components/ui/Section";
import { Alert } from "@/components/ui/Alert";
import { Field, FormError, Input, Select } from "@/components/settings/form";
import { stageLarge } from "@/lib/stage";
import { DOC_KIND_LABEL, formatIban } from "@/lib/sensitive";
import type { DocKind, Sensitive } from "@/lib/data/sensitive";
import { removeMyDoc, saveMySensitive, uploadMyDoc } from "@/app/(app)/me/actions";

export function MySensitive({ data, locked, userId }: { data: Sensitive; locked: boolean; userId: string }) {
  const router = useRouter();
  const [form, setForm] = useState({
    national_id: data.national_id ?? "",
    iban: data.iban ? formatIban(data.iban) : "",
    passport: data.passport ?? "",
    birth_date: data.birth_date ?? "",
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: k === "iban" || k === "passport" ? e.target.value.toUpperCase() : e.target.value }));

  return (
    <>
      {locked && <Alert tone="info">أنت داخل بحساب غيرك، فلا تُعرض بياناته هنا ولا تُعدَّل. يعبّئها صاحبها بحسابه.</Alert>}

      <Section num={1} title="بياناتك الرسمية" lead="تُطلب للتكليف الرسمي وتحويل المستحقات والعهد. اترك ما لا ينطبق عليك فارغاً.">
        <Card>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                setMsg(null);
                const r = await saveMySensitive(form);
                if (!r.ok) return setMsg({ ok: false, text: r.error });
                setMsg({ ok: true, text: "حُفظت بياناتك." });
                router.refresh();
              });
            }}
          >
            {msg && (msg.ok ? <Alert tone="success">{msg.text}</Alert> : <FormError error={msg.text} />)}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="رقم الهوية أو الإقامة" hint="10 أرقام">
                <Input value={form.national_id} onChange={set("national_id")} inputMode="numeric" dir="ltr" maxLength={10}
                  autoComplete="off" disabled={locked} className="text-start" />
              </Field>
              <Field label="الآيبان" hint="من تطبيق البنك، يبدأ بـSA">
                <Input value={form.iban} onChange={set("iban")} dir="ltr" placeholder="SA00 0000 0000 0000 0000 0000" maxLength={34}
                  autoComplete="off" disabled={locked} className="text-start" />
              </Field>
              <Field label="رقم الجواز">
                <Input value={form.passport} onChange={set("passport")} dir="ltr" maxLength={12} autoComplete="off" disabled={locked} className="text-start" />
              </Field>
              <Field label="تاريخ الميلاد" hint="بالميلادي">
                <Input type="date" value={form.birth_date} onChange={set("birth_date")} disabled={locked} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={pending || locked}>
                <Icon name="check" size={18} />
                {pending ? "جارٍ الحفظ…" : "حفظ"}
              </Button>
              <span className="text-[13px] text-muted inline-flex items-center gap-1.5">
                <Icon name="lock" size={16} />
                {data.updated_at ? `آخر تحديث ${new Date(data.updated_at).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" })}` : "لم تُحفظ بعد"}
              </span>
            </div>
          </form>
        </Card>
      </Section>

      <Section num={2} title="صور الوثائق" lead="صورة واضحة للهوية والجواز، وأي وثيقة أخرى يُطلب منك رفعها. صورة أو PDF.">
        <Card>
          <DocsList docs={data.docs} locked={locked} />
          {!locked && <UploadDoc userId={userId} />}
        </Card>
      </Section>
    </>
  );
}

function DocsList({ docs, locked }: { docs: Sensitive["docs"]; locked: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (docs.length === 0) return <Caption>لم ترفع وثائق بعد.</Caption>;
  return (
    <>
      <FormError error={error} />
      <ul className="m-0 p-0 list-none flex flex-col">
        {docs.map((d) => (
          <li key={d.path} className="flex flex-wrap items-center gap-3 py-2.5 border-t border-line first:border-t-0">
            <Icon name={d.name.toLowerCase().endsWith(".pdf") ? "pdf" : "image"} size={20} className="text-blue" />
            <span className="flex-1 min-w-[160px] flex flex-col">
              <span className="font-semibold text-[15px]">{DOC_KIND_LABEL[d.kind]}</span>
              <span className="text-[13px] text-muted truncate" dir="auto">{d.name}</span>
            </span>
            {d.url && (
              <a href={d.url} target="_blank" rel="noreferrer" className="text-[14px] min-h-10 inline-flex items-center gap-1">
                <Icon name="view" size={16} />
                عرض
              </a>
            )}
            {!locked && (
              <Button variant="ghost" disabled={pending}
                onClick={() => start(async () => {
                  setError(null);
                  const r = await removeMyDoc(d.path);
                  if (!r.ok) return setError(r.error);
                  router.refresh();
                })}>
                <Icon name="close" size={18} />
                حذف
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function UploadDoc({ userId }: { userId: string }) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<DocKind>("national_id");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      ref={ref}
      className="flex flex-col gap-3 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          setError(null);
          const r = (await stageLarge(fd, `people/${userId}`).then((x) => x && { ok: false as const, error: x })) || (await uploadMyDoc(fd));
          if (!r.ok) return setError(r.error);
          ref.current?.reset();
          router.refresh();
        });
      }}
    >
      <FormError error={error} />
      <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr_auto] gap-3 items-end">
        <Field label="نوع الوثيقة">
          <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>
            {(Object.keys(DOC_KIND_LABEL) as DocKind[]).map((k) => <option key={k} value={k}>{DOC_KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        <Field label="الملف">
          <Input type="file" name="file" required accept="image/*,application/pdf" className="py-2" />
        </Field>
        <Button type="submit" disabled={pending}>
          <Icon name="upload" size={18} />
          {pending ? "جارٍ الرفع…" : "رفع"}
        </Button>
      </div>
    </form>
  );
}
