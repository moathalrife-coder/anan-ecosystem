"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { UNITS, type StockItem } from "@/lib/needs";
import { saveWarehouseItem } from "@/app/(app)/needs/actions";

/** المستودع: الأصناف والمتوفر منها. يديره مسؤول المستودع ومدير المشاريع. */
export function WarehouseCard({ stock, canManage }: { stock: StockItem[]; canManage: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<StockItem | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const t = q.trim();
  const rows = stock.filter((s) => !t || s.name.includes(t) || (s.location ?? "").includes(t));
  const save = (v: Parameters<typeof saveWarehouseItem>[0]) =>
    start(async () => {
      setError(null);
      const r = await saveWarehouseItem(v);
      if (!r.ok) return setError(r.error);
      setEdit(null);
      router.refresh();
    });
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <Icon name="archive" size={22} className="text-blue" />
          المستودع
        </CardTitle>
        {canManage && (
          <Button variant="ghost" onClick={() => setEdit("new")}>
            <Icon name="plus" size={16} />
            إضافة صنف
          </Button>
        )}
      </div>
      <Caption>المتوفر هو الكمية ناقص المحجوز والمسلَّم الذي لم يرجع. الصنف المحجوز يختفي عن غيره حتى يُرجع.</Caption>
      <FormError error={error} />
      {stock.length > 6 && <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالصنف أو المكان" aria-label="ابحث في المستودع" />}
      {rows.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
          {stock.length ? "لا نتائج." : canManage ? "المستودع فارغ. أضف أول صنف." : "لا أصناف في المستودع بعد."}
        </div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full border-collapse text-[14px] whitespace-nowrap">
            <thead>
              <tr className="text-muted text-[13px]">
                <th className="p-2 text-start font-semibold">الصنف</th>
                <th className="p-2 text-start font-semibold hidden sm:table-cell">المكان</th>
                <th className="p-2 text-center font-semibold">الكمية</th>
                <th className="p-2 text-center font-semibold">المتوفر</th>
                {canManage && <th className="p-2"><span className="sr-only">تعديل</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="p-2 font-semibold whitespace-normal">{s.name}{s.location && <span className="block sm:hidden text-[12px] text-muted font-normal">{s.location}</span>}</td>
                  <td className="p-2 text-muted hidden sm:table-cell">{s.location ?? "—"}</td>
                  <td className="p-2 text-center">{s.qty} {s.unit}</td>
                  <td className="p-2 text-center">
                    <Badge tone={s.available <= 0 ? "danger" : s.available < s.qty ? "warning" : "success"}>{Math.max(s.available, 0)}</Badge>
                  </td>
                  {canManage && (
                    <td className="p-1 text-end">
                      <button type="button" onClick={() => setEdit(s)} aria-label={`تعديل ${s.name}`}
                        className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-blue hover:bg-page cursor-pointer">
                        <Icon name="edit" size={18} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ItemDialog item={edit === "new" ? null : edit} pending={pending} onClose={() => setEdit(null)} onSave={save} />}
    </Card>
  );
}

function ItemDialog({ item, pending, onClose, onSave }: {
  item: StockItem | null; pending: boolean; onClose: () => void; onSave: (v: Parameters<typeof saveWarehouseItem>[0]) => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "قطعة");
  const [location, setLocation] = useState(item?.location ?? "");
  const [qty, setQty] = useState(String(item?.qty ?? ""));
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [confirm, setConfirm] = useState(false);
  const v = { id: item?.id ?? null, name, unit, location, qty, notes };
  return (
    <Modal open onClose={onClose} title={item ? item.name : "صنف جديد"} subtitle="المستودع" icon="archive"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span>
            {item && (confirm ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={() => onSave({ ...v, active: false })}>تأكيد الحذف</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>
                <Icon name="trash" size={16} />
                حذف الصنف
              </Button>
            ))}
          </span>
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>إلغاء</Button>
            <Button disabled={pending || name.trim().length < 2 || qty.trim() === ""} onClick={() => onSave({ ...v, active: true })}>حفظ</Button>
          </span>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Field label="اسم الصنف">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="مثال: بروجكتر" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الكمية">
            <Input type="number" inputMode="numeric" min={0} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="الوحدة">
            <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {[...new Set([unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="المكان">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={100} placeholder="مثال: المستودع الرئيسي" />
        </Field>
        <Field label="ملاحظات (اختياري)">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        {item && <Caption>الحذف يخفي الصنف، ولا يُسمح وفيه شيء محجوز.</Caption>}
      </div>
    </Modal>
  );
}
