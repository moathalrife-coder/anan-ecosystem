import type { Committee } from "@/lib/team";

/** حقول عناصر الخطة حسب اللجنة والجزء. المفاتيح تطابق private.plan_parts في القاعدة. */
export type FieldDef =
  | { key: string; label: string; type: "text" | "textarea" | "number" | "date"; hint?: string; placeholder?: string }
  | { key: string; label: string; type: "select"; options: string[]; hint?: string };

export type PartDef = {
  key: string;
  label: string;
  desc: string;
  itemLabel: string;      // اسم العنصر: «جلسة»، «وجبة»…
  titleLabel: string;     // تسمية حقل العنوان
  meeting?: boolean;      // العنصر مرتبط بلقاء
  fields: FieldDef[];
};

export type PlanStatus = "draft" | "submitted" | "approved" | "returned";
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  draft: "قيد الإعداد",
  submitted: "بانتظار الاعتماد",
  approved: "معتمد",
  returned: "مُعاد للتعديل",
};
export const PLAN_STATUS_TONE = {
  draft: "neutral",
  submitted: "warning",
  approved: "success",
  returned: "danger",
} as const;

const RATING = ["أ", "ب", "ج", "د"];

const SESSION_FIELDS: FieldDef[] = [
  { key: "main_goal", label: "الهدف الرئيس", type: "textarea" },
  { key: "project_goals", label: "أهداف المشروع التي تخدمها", type: "textarea" },
  { key: "axes", label: "المحاور والأنشطة", type: "textarea", hint: "محور في كل سطر: العنوان، ثم النشاط." },
  { key: "tools", label: "الأدوات", type: "text", placeholder: "مثال: عرض، بطاقات، أقلام" },
  { key: "pre_post", label: "الأسئلة القبلية والبعدية", type: "textarea", hint: "تُرسل للمشاركين برابط." },
];

export const PLAN_PARTS: Record<Committee, PartDef[]> = {
  development: [
    { key: "course", label: "عنوان الدورة", desc: "عنوان دورة المشروع وهدفها العام.", itemLabel: "دورة", titleLabel: "عنوان الدورة",
      fields: [{ key: "goal", label: "الهدف العام للدورة", type: "textarea" }] },
    { key: "sessions", label: "خطة الجلسات", desc: "لكل لقاء عنوان، وأهداف من أهداف المشروع، ومحاور، ونشاط وأدوات لكل محور، وأسئلة قبلية وبعدية.",
      itemLabel: "جلسة", titleLabel: "عنوان الجلسة", meeting: true, fields: SESSION_FIELDS },
    { key: "consultants", label: "جدول المستشارين", desc: "متى يأتي كل مستشار ومتى يغادر وماذا يقدّم. الحجوزات والسكن تتابعها لجنة التطوير.",
      itemLabel: "مستشار", titleLabel: "الاسم", meeting: true,
      fields: [
        { key: "role", label: "الصفة", type: "text" },
        { key: "session", label: "الجلسة", type: "text" },
        { key: "arrive", label: "الوصول", type: "text", placeholder: "مثال: 3:30 م" },
        { key: "leave", label: "المغادرة", type: "text", placeholder: "مثال: 6:00 م" },
        { key: "status", label: "الحالة", type: "select", options: ["بانتظار التأكيد", "مؤكد", "اعتذر"] },
      ] },
  ],
  educational: [
    { key: "goals", label: "الأهداف التربوية", desc: "الأهداف العامة ومؤشراتها تُصاغ إدارياً، واللجنة تحوّلها هنا إلى خطة تنفيذية.",
      itemLabel: "هدف", titleLabel: "الهدف",
      fields: [
        { key: "value", label: "القيمة المرتبطة", type: "text" },
        { key: "indicators", label: "المؤشرات", type: "textarea" },
      ] },
    { key: "sessions", label: "الجلسات التربوية", desc: "نفس بنية الجلسات، مع السلوك المستهدف والموقف التربوي ومؤشراته.",
      itemLabel: "جلسة", titleLabel: "عنوان الجلسة", meeting: true,
      fields: [
        SESSION_FIELDS[0],
        { key: "behavior", label: "السلوك المستهدف", type: "text" },
        { key: "situation", label: "الموقف التربوي", type: "textarea", hint: "الموقف أو القصة ومؤشراته." },
        ...SESSION_FIELDS.slice(1),
      ] },
    { key: "observation", label: "معايير الملاحظة", desc: "مؤشرات واضحة يرصدها مشرفو المجموعات، بدون نماذج مرهقة.",
      itemLabel: "معيار", titleLabel: "المعيار",
      fields: [
        { key: "indicators", label: "المؤشرات", type: "textarea" },
        { key: "who", label: "من يرصده", type: "text", placeholder: "مشرفو المجموعات" },
      ] },
  ],
  events: [
    { key: "events", label: "فعاليات اللقاءات", desc: "الغالب فعالية في كل لقاء، وقد تكون أكثر. النقاط: الأول 10، والثاني 7، والثالث 5.",
      itemLabel: "فعالية", titleLabel: "اسم الفعالية", meeting: true,
      fields: [
        { key: "scope", label: "النطاق", type: "select", options: ["لقاء واحد", "عدة لقاءات", "البرنامج كله"] },
        { key: "form", label: "شكل الفعالية", type: "select", options: ["فردية", "مجموعات", "فرق"] },
        { key: "result", label: "طريقة النتائج", type: "select", options: ["نقاط", "ترتيب", "فائز واحد"] },
        { key: "story", label: "القصة", type: "textarea" },
        { key: "rules", label: "القواعد", type: "textarea", hint: "قواعد اللعب واحتساب النتائج." },
        { key: "stages", label: "المراحل والألعاب", type: "textarea" },
        { key: "collab", label: "تعاون مع", type: "text", placeholder: "مثال: اللجنة الرياضية" },
      ] },
    { key: "long_comp", label: "المسابقة الممتدة", desc: "مسابقة تمتد على البرنامج كله، ويُعلن فائزوها بعد آخر مرحلة.",
      itemLabel: "مسابقة", titleLabel: "اسم المسابقة",
      fields: [
        { key: "stages", label: "المراحل واللقاءات", type: "textarea" },
        { key: "scoring", label: "احتساب النقاط", type: "textarea", placeholder: "الأول 10، والثاني 7، والثالث 5" },
        { key: "prizes", label: "الجوائز", type: "text" },
      ] },
    { key: "coordination", label: "الاحتياجات والتنسيق", desc: "ما تحتاجه الفعاليات من اللجان الأخرى.",
      itemLabel: "بند", titleLabel: "البند", meeting: true,
      fields: [
        { key: "with", label: "مع", type: "text", placeholder: "مثال: اللجنة اللوجستية" },
        { key: "details", label: "التفاصيل", type: "textarea" },
      ] },
  ],
  sports: [
    { key: "games", label: "الألعاب والقيم", desc: "الهدف بناء الشخصية لا الاحتراف، مع توازن بين إمكانات الفريق والطموح.",
      itemLabel: "لعبة", titleLabel: "اللعبة",
      fields: [
        { key: "values", label: "القيم التي نعززها", type: "text", placeholder: "الصدق، ضبط النفس، العمل الجماعي…" },
        { key: "positions", label: "المراكز", type: "text" },
        { key: "tools", label: "الأدوات", type: "text" },
      ] },
    { key: "tournaments", label: "البطولات", desc: "البطولات ونظامها. الجداول والنتائج تُسجَّل أثناء التنفيذ.",
      itemLabel: "بطولة", titleLabel: "اسم البطولة",
      fields: [
        { key: "game", label: "اللعبة", type: "text" },
        { key: "format", label: "النظام", type: "select", options: ["دوري", "خروج المغلوب", "مجموعات ثم خروج المغلوب"] },
        { key: "teams", label: "عدد الفرق", type: "number" },
        { key: "meetings", label: "اللقاءات", type: "text", placeholder: "مثال: من اللقاء 2 إلى 6" },
      ] },
  ],
  food: [
    { key: "meals", label: "خطة الوجبات", desc: "وجبة رئيسية لكل لقاء مع مطاعم مرشحة. الكميات من عدد المشاركين والفريق.",
      itemLabel: "وجبة", titleLabel: "الوجبة", meeting: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: ["وجبة رئيسية", "وجبة خفيفة"] },
        { key: "count", label: "العدد", type: "number", hint: "المشاركون والفريق." },
        { key: "restaurants", label: "المطاعم المرشحة", type: "textarea" },
        { key: "source", label: "المصدر", type: "select", options: ["شراء", "رعاية", "تحضير ذاتي"] },
      ] },
    { key: "hospitality", label: "خطة الضيافة", desc: "سناكات دائمة أو بفترة. حدد لكل صنف وحدته ثم عدده، وكم شخصاً يكفي.",
      itemLabel: "صنف", titleLabel: "الصنف", meeting: true,
      fields: [
        { key: "unit", label: "الوحدة", type: "text", placeholder: "كرتون، علبة، حبة…" },
        { key: "qty", label: "العدد", type: "number" },
        { key: "serves", label: "يكفي لـ", type: "number", hint: "عدد الأشخاص." },
        { key: "timing", label: "التوقيت", type: "select", options: ["بداية اللقاء", "الاستراحة", "نهاية اللقاء", "طوال اللقاء"] },
        { key: "source", label: "المصدر", type: "select", options: ["شراء", "من المستودع", "رعاية", "تحضير ذاتي"] },
      ] },
    { key: "vendors", label: "المطاعم والموردون", desc: "المطاعم المعتمدة لهذا المشروع، وتقييم كل مطعم بعد التعامل معه.",
      itemLabel: "مطعم", titleLabel: "اسم المطعم أو المورد",
      fields: [
        { key: "kind", label: "النوع", type: "text" },
        { key: "city", label: "المدينة", type: "text" },
        { key: "phone", label: "الجوال", type: "text" },
        { key: "sponsor", label: "الرعاية", type: "select", options: ["يقبل الرعاية", "لا يقبل الرعاية"] },
        { key: "rating", label: "التقييم", type: "select", options: RATING },
      ] },
  ],
  logistics: [
    { key: "sites", label: "المواقع والفحص", desc: "مواقع اللقاءات والزيارات. كل موقع يُفحص بقائمة فحص نوعه من القوالب.",
      itemLabel: "موقع", titleLabel: "الموقع", meeting: true,
      fields: [
        { key: "type", label: "نوع الموقع", type: "select", options: ["مدرسة", "استراحة", "فندق", "قاعة", "موقع زيارة"] },
        { key: "use", label: "الاستخدام", type: "text" },
        { key: "visit", label: "موعد الزيارة", type: "date" },
        { key: "result", label: "نتيجة الفحص", type: "select", options: ["لم يُفحص", "مطابق", "يحتاج معالجة"] },
      ] },
    { key: "transport", label: "النقل", desc: "الرحلات والتنقلات.",
      itemLabel: "رحلة", titleLabel: "الرحلة", meeting: true,
      fields: [
        { key: "when", label: "الموعد", type: "text", placeholder: "مثال: 3:00 م" },
        { key: "vehicle", label: "الوسيلة", type: "text" },
        { key: "pax", label: "الركاب", type: "number" },
        { key: "driver", label: "السائق", type: "text" },
        { key: "status", label: "الحالة", type: "select", options: ["مطلوب", "محجوز", "مؤكد"] },
      ] },
  ],
  motivation: [
    { key: "mechanism", label: "آلية التحفيز", desc: "نظام النقاط، ومن يمنحها، وكيف تُعلن.",
      itemLabel: "بند", titleLabel: "البند",
      fields: [{ key: "details", label: "التفاصيل", type: "textarea" }] },
    { key: "ideas", label: "الأفكار المفعّلة", desc: "التحديات اليومية، ورسائل التشجيع، والمفاجآت، ومنافسة المجموعات.",
      itemLabel: "فكرة", titleLabel: "الفكرة", meeting: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: ["تحدٍّ يومي", "رسالة تشجيع", "مفاجأة", "منافسة المجموعات"] },
        { key: "details", label: "التفاصيل", type: "textarea" },
        { key: "points", label: "النقاط", type: "number" },
      ] },
    { key: "prizes", label: "الجوائز", desc: "تُخصم من بند «الجوائز» في ميزانية المشروع.",
      itemLabel: "جائزة", titleLabel: "الجائزة",
      fields: [
        { key: "criterion", label: "المعيار", type: "text" },
        { key: "qty", label: "العدد", type: "number" },
        { key: "cost", label: "التكلفة التقديرية (ريال)", type: "number" },
      ] },
  ],
  media: [
    { key: "coverage", label: "خطة التغطية", desc: "متطلبات قائد المشروع لكل لقاء: مقاطع إبداعية، وتصوير سناب، وإعلان.",
      itemLabel: "مادة", titleLabel: "المادة المطلوبة", meeting: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: ["مقطع إبداعي", "تصوير سناب", "إعلان", "صور"] },
        { key: "count", label: "العدد", type: "number" },
        { key: "owner", label: "المسؤول", type: "text" },
      ] },
    { key: "recommendations", label: "التوصيات", desc: "توصيات لكل نوع مادة، يختار منها قائد المشروع ما يناسب مشروعه.",
      itemLabel: "توصية", titleLabel: "التوصية",
      fields: [
        { key: "kind", label: "نوع المادة", type: "text" },
        { key: "details", label: "التفاصيل", type: "textarea" },
      ] },
  ],
  improvement: [
    { key: "guests", label: "ترتيبات الضيوف", desc: "الضيوف القادمون وما يحتاجونه من سكن ونقل وترتيبات.",
      itemLabel: "ضيف", titleLabel: "الضيف", meeting: true,
      fields: [
        { key: "role", label: "الصفة", type: "text" },
        { key: "needs", label: "الترتيبات المطلوبة", type: "textarea", placeholder: "سكن، نقل، استقبال…" },
      ] },
    { key: "bookings", label: "الحجوزات", desc: "الحجوزات وجهتها وتكلفتها.",
      itemLabel: "حجز", titleLabel: "الحجز",
      fields: [
        { key: "who", label: "لمن", type: "text" },
        { key: "date", label: "التاريخ", type: "date" },
        { key: "vendor", label: "الجهة", type: "text" },
        { key: "cost", label: "التكلفة (ريال)", type: "number" },
        { key: "status", label: "الحالة", type: "select", options: ["مطلوب", "محجوز", "مؤكد", "ملغى"] },
      ] },
    { key: "assignments", label: "التكليفات", desc: "تكليفات بين اللقاءات يتابع تسليمها مشرفو المجموعات.",
      itemLabel: "تكليف", titleLabel: "التكليف", meeting: true,
      fields: [
        { key: "details", label: "التفاصيل", type: "textarea" },
        { key: "follow", label: "يتابعه", type: "text", placeholder: "مشرفو المجموعات" },
      ] },
    { key: "evaluations", label: "التقييمات", desc: "تقييمات المشاركين وأولياء الأمور والفريق.",
      itemLabel: "تقييم", titleLabel: "التقييم",
      fields: [
        { key: "target", label: "لمن", type: "select", options: ["المشاركون", "أولياء الأمور", "الفريق"] },
        { key: "when", label: "الموعد", type: "text" },
        { key: "link", label: "رابط النموذج", type: "text", placeholder: "https://" },
      ] },
  ],
};

export type PlanItem = {
  id: string;
  committee: Committee;
  part: string;
  meeting_id: string | null;
  title: string;
  data: Record<string, string>;
  sort: number;
};

export type PlanPart = {
  committee: Committee;
  part: string;
  status: PlanStatus;
  submitted_at: string | null;
  decided_at: string | null;
  note: string | null;
};
