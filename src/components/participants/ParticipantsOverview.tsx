"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Input } from "@/components/settings/form";
import { PAY, countLabel, type Pay } from "@/lib/participants";

export type OverviewProject = { id: string; name: string; active: number; confirmed: number; pending: number; withdrawn: number; target: number };
export type OverviewPerson = { id: string; name: string; age: number | null; pay: Pay; withdrawn: boolean; project_id: string; project: string };

/** المشاركون عبر المشاريع: لكل مشروع أعداده، وبحث بالاسم أو الجوال في كل ما تراه */
export function ParticipantsOverview({ projects, people }: { projects: OverviewProject[]; people: OverviewPerson[] }) {
  const [q, setQ] = useState("");
  const t = q.trim();
  const hits = t.length >= 2 ? people.filter((p) => p.name.includes(t)).slice(0, 30) : [];
  return (
    <>
      <Card>
        <CardTitle><Icon name="search" size={22} className="text-blue" />ابحث عن مشارك</CardTitle>
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اكتب حرفين من الاسم على الأقل" aria-label="ابحث عن مشارك" />
        {t.length >= 2 && (hits.length === 0 ? <Caption>لا نتائج.</Caption> : (
          <ul className="m-0 p-0 list-none flex flex-col">
            {hits.map((p) => (
              <li key={p.id} className="border-t border-line first:border-t-0">
                <Link href={`/projects/${p.project_id}/participants`} className="no-underline text-navy min-h-12 py-2 flex items-center gap-3 hover:bg-soft rounded-[10px] px-1">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[15px] font-semibold break-words">{p.name}</span>
                    <span className="text-[13px] text-muted">{[p.project, p.age ? `${p.age} سنة` : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  {p.withdrawn ? <Badge>منسحب</Badge> : <Badge tone={PAY[p.pay].tone}>{PAY[p.pay].label}</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </Card>
      <Card>
        <CardTitle><Icon name="users" size={22} className="text-blue" />المشاريع</CardTitle>
        <Caption>المسجلون في كل مشروع تراه. افتح المشروع لإدارة مشاركيه ومجموعاته.</Caption>
        {projects.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">حين يبدأ التسجيل في مشروع يظهر هنا.</div>
        ) : (
          <ul className="m-0 p-0 list-none flex flex-col">
            {projects.map((p) => {
              const pct = p.target ? Math.min(100, Math.round((p.confirmed / p.target) * 100)) : 0;
              return (
                <li key={p.id} className="border-t border-line first:border-t-0">
                  <Link href={`/projects/${p.id}/participants`} className="no-underline text-navy py-3 flex flex-col gap-2 hover:bg-soft rounded-[10px] px-1">
                    <span className="flex items-start gap-3">
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="text-[15px] font-semibold break-words">{p.name}</span>
                        <span className="text-[13px] text-muted">
                          {[p.active ? countLabel(p.active) : "لا مسجلين بعد", p.pending ? `${p.pending} بانتظار الدفع` : null, p.withdrawn ? `${p.withdrawn} منسحب` : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="flex flex-col items-end flex-none">
                        <span className="text-[15px] font-semibold">{p.confirmed}{p.target ? ` من ${p.target}` : ""}</span>
                        <span className="text-[13px] text-muted">مؤكد</span>
                      </span>
                    </span>
                    {p.target > 0 && (
                      <span className="h-2 rounded-full bg-page overflow-hidden flex" aria-hidden>
                        <span className={pct >= 80 ? "bg-success" : "bg-blue"} style={{ width: `${pct}%` }} />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
