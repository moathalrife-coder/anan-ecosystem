import { getCurrentUser } from "@/lib/auth/session";
import { getProject } from "@/lib/data/projects";
import { getParticipants } from "@/lib/data/participants";
import { canEditProject } from "@/lib/proposals";
import { DISCOUNT, PAY, SOURCE, toCsv, type Participant } from "@/lib/participants";
import { riyadhToday } from "@/lib/team";

const NAMES: Record<string, string> = { list: "قائمة المشاركين", groups: "قوائم المجموعات", phones: "أرقام أولياء الأمور", health: "الملف الصحي" };

/** تصدير المشاركين ملفاً يفتحه إكسل. ما يصل محكوم بـ RLS (كل واحد يصدّر ما يحق له رؤيته). */
export async function GET(req: Request, { params }: RouteContext<"/projects/[id]/participants/export">) {
  const { id } = await params;
  const what = new URL(req.url).searchParams.get("what") ?? "list";
  if (!NAMES[what]) return new Response("غير موجود", { status: 404 });
  const [user, project] = await Promise.all([getCurrentUser(), getProject(id)]);
  if (!project) return new Response("غير موجود", { status: 404 });
  const { participants, groups } = await getParticipants(id, canEditProject(user.id, user.assignments, project));
  const g = (pid: string | null) => groups.find((x) => x.id === pid)?.name ?? "بلا مجموعة";
  const active = participants.filter((p) => p.status === "active");
  const pay = (p: Participant) => (p.pay === "grant" && p.discount ? DISCOUNT[p.discount] : PAY[p.pay].label);
  let rows: (string | number | null)[][];
  if (what === "list") {
    rows = [["الاسم", "العمر", "المجموعة", "ولي الأمر", "الجوال", "الدفع", "المصدر", "الحالة"],
      ...participants.filter((p) => p.status !== "review").map((p) => [p.name, p.age, p.status === "active" ? g(p.group_id) : "", p.guardian_name, p.guardian_phone,
        pay(p), SOURCE[p.source], p.status === "withdrawn" ? "منسحب" : "مسجل"])];
  } else if (what === "groups") {
    rows = [["المجموعة", "المشرف", "الاسم", "العمر", "جوال ولي الأمر"]];
    for (const gr of groups) for (const p of active.filter((x) => x.group_id === gr.id)) rows.push([gr.name, gr.supervisor, p.name, p.age, p.guardian_phone]);
    for (const p of active.filter((x) => !x.group_id)) rows.push(["بلا مجموعة", "", p.name, p.age, p.guardian_phone]);
  } else if (what === "phones") {
    rows = [["المشارك", "ولي الأمر", "الجوال", "المجموعة"], ...active.map((p) => [p.name, p.guardian_name, p.guardian_phone, g(p.group_id)])];
  } else {
    // الملف الصحي: فقط ما وصل من القاعدة (لمن يحق له)
    rows = [["المشارك", "المجموعة", "الحالة", "الحساسية", "الأدوية", "الحاجة الغذائية", "للطوارئ"],
      ...active.filter((p) => p.health).map((p) => [p.name, g(p.group_id), p.health!.condition, p.health!.allergy, p.health!.meds, p.diet, p.health!.emergency])];
  }
  const name = encodeURIComponent(`${NAMES[what]} - ${project.name} ${riyadhToday()}.csv`);
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="participants.csv"; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
