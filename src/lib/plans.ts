import type { Committee } from "@/lib/team";
import { TOUR_FORMATS } from "@/lib/tournaments";

/**
 * حقول عناصر الخطة حسب اللجنة والجزء. المفاتيح تطابق private.plan_parts في القاعدة.
 * القيم تُحفظ في data (jsonb): نص، أو قائمة نصوص (multi/list)، أو صفوف (rows).
 */
/** core: حقل أساسي يظهر دائماً بعلامة برتقالية. الباقي اختياري تحت «تفاصيل إضافية» */
type Base = { key: string; label: string; hint?: string; core?: boolean; when?: { key: string; is: string | string[] } };
export type SubField =
  | { key: string; label: string; core?: boolean; type: "text" | "number"; placeholder?: string }
  | { key: string; label: string; core?: boolean; type: "select"; options: string[] };
export type FieldDef = Base &
  (
    | { type: "text" | "textarea" | "number" | "date" | "time"; placeholder?: string }
    | { type: "select"; options: string[] }
    /** اختيار متعدد. source: خيارات من المشروع بدل قائمة ثابتة. free: يقبل إضافة خيار جديد */
    | { type: "multi"; options?: string[]; source?: "goals" | "committees"; free?: boolean }
    /** قائمة نصوص يضيفها المستخدم سطراً سطراً */
    | { type: "list"; addLabel: string; placeholder?: string; max?: number }
    /** صفوف متكررة لكل منها حقول */
    | { type: "rows"; addLabel: string; rowLabel: string; fields: SubField[]; max?: number }
  );

export type PlanValue = string | string[] | Record<string, string>[];
export type PlanData = Record<string, PlanValue>;

export type PartDef = {
  key: string;
  label: string;
  desc: string;
  itemLabel: string;      // اسم العنصر: «جلسة»، «وجبة»…
  titleLabel: string;     // تسمية حقل العنوان
  titlePlaceholder?: string;
  meeting?: boolean;      // العنصر مرتبط بلقاء
  meetingCore?: boolean;  // اختيار اللقاء أساسي
  copyFromPast?: boolean; // يُنسخ من مشروع سابق
  copyBetweenMeetings?: boolean; // يُنسخ من لقاء إلى لقاء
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
const YES_NO = ["يوجد", "لا يوجد"];
const NEED = ["لا يحتاج", "من المستودع", "شراء", "طلب تصميم", "مادة جاهزة"];
const MEDIA_KINDS = ["صور", "مونتاج", "تصميم", "تصوير سناب", "إعلان"];

const AXES: FieldDef = {
  key: "axes", label: "المحاور والأنشطة", type: "rows", addLabel: "إضافة محور", rowLabel: "المحور", max: 8,
  fields: [
    { key: "title", label: "عنوان المحور", type: "text", core: true },
    { key: "activity", label: "النشاط", type: "text", placeholder: "كيف يطبّق المشارك؟", core: true },
    { key: "tools", label: "الأدوات", type: "text", placeholder: "مثال: بروجكتر، بطاقات" },
    { key: "need", label: "مصدر الأدوات", type: "select", options: NEED },
  ],
};
const PREPOST: FieldDef[] = [
  { key: "prepost", label: "الأسئلة القبلية والبعدية", type: "select", options: YES_NO },
  { key: "pre_when", label: "القبلية تُرسل", type: "select", options: ["قبل اللقاء بيوم", "بداية الجلسة"], when: { key: "prepost", is: "يوجد" } },
  { key: "post_when", label: "البعدية تُرسل", type: "select", options: ["نهاية الجلسة", "بعد اللقاء بيوم"], when: { key: "prepost", is: "يوجد" } },
  { key: "questions", label: "الأسئلة", type: "rows", addLabel: "سؤال", rowLabel: "السؤال", max: 15,
    hint: "لكل سؤال خياران إلى أربعة بالترتيب، والإجابة الصحيحة. تُرسل برابط للمشاركين بلا أسماء، وتظهر المقارنة قبل وبعد في الجلسة.",
    when: { key: "prepost", is: "يوجد" },
    fields: [
      { key: "q", label: "السؤال", type: "text", core: true },
      { key: "a", label: "الخيار أ", type: "text", core: true },
      { key: "b", label: "الخيار ب", type: "text", core: true },
      { key: "c", label: "الخيار ج", type: "text" },
      { key: "d", label: "الخيار د", type: "text" },
      { key: "correct", label: "الإجابة الصحيحة", type: "select", options: ["أ", "ب", "ج", "د"], core: true },
    ] },
];
const HOMEWORK: FieldDef[] = [
  { key: "home", label: "التكليف بين اللقاءات", type: "select", options: ["يوجد تكليف", "لا يوجد"] },
  { key: "home_text", label: "نص التكليف", type: "textarea", when: { key: "home", is: "يوجد تكليف" } },
  { key: "home_due", label: "موعد التسليم", type: "select", options: ["بداية اللقاء التالي", "خلال 3 أيام", "نهاية الأسبوع"], when: { key: "home", is: "يوجد تكليف" } },
];
const PRESENTER: FieldDef = { key: "presenter", label: "المقدِّم", type: "select", options: ["مسؤول اللجنة", "عضو في اللجنة", "مستشار أو مدرب"] };
const GOALS: FieldDef = { key: "project_goals", label: "أهداف المشروع التي تخدمها", type: "multi", source: "goals", hint: "من أهداف بطاقة المشروع." };

export const SITUATIONS: { label: string; hint: string }[] = [
  { label: "قصة", hint: "قصة تُروى (من السيرة أو الواقع أو قصة مكتوبة) تحمل القيمة، ثم نقاش حولها." },
  { label: "موقف عملي", hint: "موقف نصنعه أمام المشاركين أو يمثّلونه، ونرى كيف يتصرفون فيه، ثم نتوقف ونناقش." },
  { label: "تجربة يعيشها المشارك", hint: "نشاط يمرّ به المشارك بنفسه فيشعر بالقيمة، ثم يتأمل ما حدث." },
];

const PARTS: Record<Committee, PartDef[]> = {
  development: [
    { key: "course", label: "عنوان الدورة", desc: "عنوان دورة المشروع وهدفها العام.", itemLabel: "دورة", titleLabel: "عنوان الدورة",
      fields: [
        { key: "goal", label: "الهدف العام للدورة", type: "textarea" },
        GOALS,
        { key: "slides", label: "طلب تصميم شرائح", type: "select", options: YES_NO, hint: "يُرسل لماي اي مع طلبات التصميم." },
      ] },
    { key: "sessions", label: "خطة الجلسات", desc: "لكل لقاء عنوان، وأهداف من أهداف المشروع، ومحاور، ونشاط وأدوات لكل محور، وأسئلة قبلية وبعدية.",
      itemLabel: "جلسة", titleLabel: "عنوان الجلسة", titlePlaceholder: "عنوان واضح ومختصر", meeting: true, copyFromPast: true,
      fields: [
        { key: "main_goal", label: "الهدف الرئيس", type: "text", placeholder: "ماذا يكتسب المشارك في نهاية الجلسة؟" },
        PRESENTER, GOALS, AXES,
        { key: "content", label: "المحتوى (اختياري)", type: "textarea", placeholder: "نقاط المحتوى أو رابط المادة" },
        ...PREPOST, ...HOMEWORK,
      ] },
    { key: "consultants", label: "جدول المستشارين", desc: "متى يأتي كل مستشار ومتى يغادر وماذا يقدّم. الحجوزات والسكن تتابعها لجنة التطوير.",
      itemLabel: "مستشار", titleLabel: "الاسم", meeting: true,
      fields: [
        { key: "role", label: "الصفة", type: "select", options: ["مستشار", "مدرب", "متحدث ضيف"] },
        { key: "specialty", label: "التخصص", type: "text", placeholder: "مثال: مهارات القيادة" },
        { key: "phone", label: "الجوال", type: "text", placeholder: "05xxxxxxxx" },
        { key: "city", label: "المدينة", type: "text", placeholder: "لمعرفة حاجته للسكن والنقل" },
        { key: "session", label: "الجلسة", type: "text" },
        { key: "arrive", label: "وقت الوصول", type: "time" },
        { key: "leave", label: "وقت المغادرة", type: "time" },
        { key: "offer", label: "ماذا سيقدّم", type: "textarea", placeholder: "محاور الجلسة، والمدة، وما يحتاجه من أدوات" },
        { key: "needs", label: "يحتاج", type: "multi", options: ["سكن", "نقل", "مكافأة", "هدية أو درع"], hint: "السكن والنقل تتابعها لجنة التطوير." },
        { key: "status", label: "الحالة", type: "select", options: ["بانتظار التأكيد", "مؤكد", "اعتذر"] },
      ] },
  ],
  educational: [
    { key: "goals", label: "الأهداف التربوية", desc: "الأهداف العامة ومؤشراتها تُصاغ إدارياً، واللجنة تحوّلها هنا إلى خطة تنفيذية.",
      itemLabel: "هدف", titleLabel: "الهدف",
      fields: [
        { key: "values", label: "القيم المرتبطة", type: "multi", free: true, options: ["الصدق", "الأمانة", "التعاون", "الاحترام", "المسؤولية", "ضبط النفس"] },
        GOALS,
        { key: "indicators", label: "المؤشرات", type: "list", addLabel: "مؤشر", placeholder: "سلوك يُرى" },
      ] },
    { key: "sessions", label: "الجلسات التربوية", desc: "نفس بنية الجلسات، مع السلوك المستهدف والموقف التربوي ومؤشرات الملاحظة.",
      itemLabel: "جلسة", titleLabel: "عنوان الجلسة", titlePlaceholder: "عنوان واضح ومختصر", meeting: true, copyFromPast: true,
      fields: [
        { key: "main_goal", label: "الهدف الرئيس", type: "text", placeholder: "ماذا يكتسب المشارك في نهاية الجلسة؟" },
        PRESENTER,
        { key: "behavior", label: "السلوك المستهدف", type: "text", placeholder: "مثال: يعتذر إذا أخطأ في حق زميله",
          hint: "ما الذي نريد أن نراه يفعله المشارك بعد الجلسة؟ سلوك يُرى، لا معلومة تُحفظ." },
        { key: "situation_kind", label: "الموقف التربوي: كيف نوصل القيمة؟", type: "select", options: SITUATIONS.map((s) => s.label) },
        { key: "situation", label: "تفاصيل الموقف", type: "textarea", placeholder: "اكتب القصة أو صف الموقف أو التجربة، وأسئلة النقاش بعدها" },
        GOALS, AXES,
        { key: "indicators", label: "مؤشرات الملاحظة", type: "list", addLabel: "مؤشر", placeholder: "سلوك صغير يُرى ويُرصد بنعم أو لا",
          hint: "تظهر لمشرف المجموعة في الشاشة الميدانية خلال لقاء هذه الجلسة، أمام اسم كل مشارك." },
        ...HOMEWORK,
      ] },
    { key: "observation", label: "معايير الملاحظة", desc: "مؤشرات واضحة يرصدها مشرفو المجموعات من الشاشة الميدانية، بدون نماذج مرهقة.",
      itemLabel: "معيار", titleLabel: "المعيار",
      fields: [
        { key: "indicators", label: "المؤشرات", type: "list", addLabel: "مؤشر", placeholder: "سلوك يُرى" },
        { key: "who", label: "من يرصده", type: "select", options: ["مشرف المجموعة", "المسؤول التربوي", "قائد المشروع"] },
        { key: "when", label: "متى يُرصد", type: "select", options: ["كل لقاء", "لقاء الجلسة فقط", "بداية المشروع ونهايته"] },
      ] },
  ],
  events: [
    { key: "events", label: "فعاليات المشروع", desc: "الغالب فعالية واحدة في كل لقاء، وقد تكون أكثر. النقاط: الأول 10، والثاني 7، والثالث 5.",
      itemLabel: "فعالية", titleLabel: "اسم الفعالية", meeting: true, copyFromPast: true,
      fields: [
        { key: "scope", label: "النطاق", type: "select", options: ["لقاء واحد", "مسابقة ممتدة"] },
        { key: "form", label: "شكل الفعالية", type: "select", options: ["مجموعات", "فردية", "فرق"] },
        { key: "result", label: "طريقة النتائج", type: "select", options: ["ترتيب المراحل", "نقاط الإنجاز", "عملة أو رموز"] },
        { key: "story", label: "القصة", type: "textarea", placeholder: "قصة الفعالية" },
        { key: "rules", label: "القواعد", type: "textarea", placeholder: "قواعد اللعب واحتساب النتائج" },
        { key: "stages", label: "المراحل والألعاب", type: "rows", addLabel: "إضافة مرحلة", rowLabel: "المرحلة", max: 12,
          fields: [
            { key: "title", label: "المرحلة", type: "text" },
            { key: "minutes", label: "المدة (دقيقة)", type: "number" },
            { key: "tools", label: "الأدوات", type: "select", options: ["لا يحتاج", "من المستودع", "شراء", "تصميم"] },
          ] },
        { key: "points", label: "النقاط", type: "text", placeholder: "الأول 10، والثاني 7، والثالث 5" },
        { key: "winners", label: "عدد الفائزين", type: "number" },
        { key: "prizes", label: "الجوائز", type: "select", options: ["بالتنسيق مع اللجنة التحفيزية", "من بند الجوائز", "بدون جوائز"] },
        { key: "collab", label: "التعاون مع", type: "multi", source: "committees" },
        { key: "collab_note", label: "المطلوب منهم", type: "textarea", hint: "يصلهم كطلب تعاون." },
      ] },
    { key: "long_comp", label: "المسابقة الممتدة", desc: "مسابقة تمتد على البرنامج كله، وتُجمع نتائجها عبر اللقاءات في لوحة واحدة.",
      itemLabel: "مسابقة", titleLabel: "اسم المسابقة",
      fields: [
        { key: "span", label: "اللقاءات التي تمتد عليها", type: "text", placeholder: "من اللقاء 1 إلى الأخير" },
        { key: "each", label: "ما يحدث كل لقاء", type: "textarea" },
        { key: "scoring", label: "احتساب النقاط", type: "textarea", placeholder: "الأول 10، والثاني 7، والثالث 5" },
        { key: "announce", label: "الإعلان عن الفائز", type: "select", options: ["في الحفل الختامي", "في اللقاء الأخير"] },
        { key: "prizes", label: "الجوائز", type: "text" },
      ] },
    { key: "coordination", label: "الاحتياجات والتنسيق", desc: "ما تحتاجه الفعاليات من اللجان الأخرى.",
      itemLabel: "بند", titleLabel: "البند", meeting: true,
      fields: [
        { key: "with", label: "مع", type: "multi", source: "committees" },
        { key: "details", label: "التفاصيل", type: "textarea" },
      ] },
  ],
  sports: [
    { key: "games", label: "الألعاب والقيم", desc: "الهدف بناء الشخصية لا الاحتراف الرياضي، مع توازن بين إمكانات الفريق والطموح.",
      itemLabel: "لعبة", titleLabel: "اللعبة", titlePlaceholder: "مثال: كرة القدم",
      fields: [
        { key: "values", label: "القيم التي نعززها", type: "multi", free: true,
          options: ["الصدق", "ضبط النفس", "العمل الجماعي", "التنافس الشريف", "القيادة", "التخطيط"] },
        { key: "positions", label: "المراكز", type: "list", addLabel: "مركز", placeholder: "مثال: حارس" },
        { key: "meetings", label: "اللقاءات", type: "text", placeholder: "مثال: كل لقاء" },
        { key: "tools", label: "الأدوات", type: "text" },
      ] },
    { key: "tournaments", label: "البطولات", desc: "البطولات وفرقها ونظامها. افتح البطولة لتوليد جدول المباريات وتسجيل النتائج وجدول الترتيب.",
      itemLabel: "بطولة", titleLabel: "اسم البطولة", titlePlaceholder: "مثال: دوري كرة القدم",
      fields: [
        { key: "game", label: "اللعبة", type: "text", placeholder: "مثال: كرة القدم" },
        { key: "format", label: "النظام", type: "select", options: TOUR_FORMATS },
        { key: "team_names", label: "الفرق", type: "list", addLabel: "فريق", placeholder: "مثال: المجموعة 1", max: 32 },
        { key: "span", label: "المدة", type: "select", options: ["لقاء واحد", "أكثر من لقاء", "أكثر من يوم"] },
        { key: "meetings", label: "اللقاءات", type: "text", placeholder: "مثال: من اللقاء 2 إلى 6" },
        { key: "win_pts", label: "نقاط الفوز", type: "number", placeholder: "3", when: { key: "format", is: ["دوري", "مجموعات ثم خروج المغلوب"] } },
        { key: "draw_pts", label: "نقاط التعادل", type: "number", placeholder: "1", when: { key: "format", is: ["دوري", "مجموعات ثم خروج المغلوب"] } },
      ] },
  ],
  food: [
    { key: "meals", label: "خطة الوجبات", desc: "وجبة رئيسية لكل لقاء مع مطاعم مرشحة. الكميات من عدد المشاركين والفريق.",
      itemLabel: "وجبة", titleLabel: "الوجبة", meeting: true, copyBetweenMeetings: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: ["وجبة رئيسية", "وجبة خفيفة"] },
        { key: "time", label: "الوقت", type: "time" },
        { key: "count", label: "العدد", type: "number", hint: "يُحسب من المشاركين والفريق، وتقدر تعدّله." },
        { key: "restaurants", label: "المطاعم المرشحة", type: "list", addLabel: "مطعم", placeholder: "اسم المطعم" },
        { key: "source", label: "المصدر", type: "select", options: ["شراء", "رعاية", "تحضير ذاتي"] },
        { key: "cost", label: "التكلفة التقديرية (ريال)", type: "number" },
      ] },
    { key: "hospitality", label: "خطة الضيافة", desc: "سناكات دائمة أو بفترة. حدد لكل صنف وحدته ثم عدده، وكم شخصاً يكفي.",
      itemLabel: "صنف", titleLabel: "الصنف", meeting: true, copyBetweenMeetings: true,
      fields: [
        { key: "category", label: "الفئة", type: "select", options: ["مشروبات", "سناكات", "حلويات", "فواكه"] },
        { key: "unit", label: "الوحدة", type: "select", options: ["حبة", "علبة", "كرتون", "كيس", "لتر"] },
        { key: "qty", label: "العدد", type: "number" },
        { key: "serves", label: "يكفي لـ", type: "number", hint: "عدد الأشخاص." },
        { key: "timing", label: "التوقيت", type: "select", options: ["بداية اللقاء", "الاستراحة", "نهاية اللقاء", "طوال اللقاء"] },
        { key: "source", label: "المصدر", type: "select", options: ["شراء", "من المستودع", "رعاية", "تحضير ذاتي"] },
      ] },
    { key: "vendors", label: "المطاعم والموردون", desc: "المطاعم المعتمدة لهذا المشروع، وتقييم كل مطعم بعد التعامل معه.",
      itemLabel: "مطعم", titleLabel: "اسم المطعم أو المورد",
      fields: [
        { key: "kind", label: "النوع", type: "text", placeholder: "مثال: مندي، بيتزا، مخبز" },
        { key: "city", label: "المدينة", type: "text" },
        { key: "phone", label: "الجوال", type: "text" },
        { key: "sponsor", label: "الرعاية", type: "select", options: ["يقبل الرعاية", "لا يقبل الرعاية"] },
        { key: "rating", label: "التقييم", type: "select", options: RATING },
        { key: "notes", label: "ملاحظات", type: "textarea" },
      ] },
  ],
  logistics: [
    { key: "sites", label: "المواقع والزيارات", desc: "مواقع اللقاءات والفعاليات والسكن والزيارات. لكل نوع موقع قائمة فحص خاصة، والنتيجة تظهر لقائد المشروع.",
      itemLabel: "موقع", titleLabel: "اسم الموقع", meeting: true,
      fields: [
        { key: "type", label: "النوع", type: "select", options: ["مدرسة", "استراحة", "فندق", "قاعة", "موقع زيارة"] },
        { key: "use", label: "الاستخدام", type: "select", options: ["مقر اللقاءات", "مكان فعالية", "سكن", "زيارة"] },
        { key: "address", label: "العنوان أو رابط الخريطة", type: "text" },
        { key: "contact", label: "المسؤول في الموقع", type: "text" },
        { key: "contact_phone", label: "جواله", type: "text" },
        { key: "contract", label: "التعاقد", type: "select", options: ["إيجار", "استضافة"] },
        { key: "duration", label: "المدة", type: "select", options: ["لقاء واحد", "طوال المشروع", "أيام محددة"] },
        { key: "letter", label: "خطاب الموافقة", type: "select", options: ["مطلوب", "تم استلامه"], when: { key: "contract", is: "استضافة" } },
        { key: "visit", label: "موعد زيارة الفحص", type: "date", hint: "الفحص نفسه من زر «فحص الموقع» بقائمة نوعه." },
      ] },
    { key: "transport", label: "النقل والتنقلات", desc: "الرحلات، والحافلات المستأجرة، وسيارات المشرفين، ونقل الضيوف.",
      itemLabel: "رحلة", titleLabel: "الرحلة", titlePlaceholder: "مثال: من المقر إلى موقع الزيارة", meeting: true,
      fields: [
        { key: "mode", label: "الوسيلة", type: "select", options: ["حافلة مستأجرة", "سيارات المشرفين", "نقل ضيف"] },
        { key: "from", label: "من", type: "text" },
        { key: "to", label: "إلى", type: "text" },
        { key: "when", label: "الوقت", type: "time" },
        { key: "back", label: "العودة", type: "time" },
        { key: "company", label: "الشركة", type: "text", when: { key: "mode", is: "حافلة مستأجرة" } },
        { key: "seats", label: "عدد المقاعد", type: "number", when: { key: "mode", is: "حافلة مستأجرة" } },
        { key: "drivers", label: "السائقون", type: "list", addLabel: "سائق", placeholder: "اسم المشرف", when: { key: "mode", is: "سيارات المشرفين" },
          hint: "يُحسب لكل سائق بدل وقود من بند التنقل." },
        { key: "guest", label: "الضيف", type: "text", when: { key: "mode", is: "نقل ضيف" } },
        { key: "pax", label: "الركاب", type: "number" },
        { key: "cost", label: "التكلفة (ريال)", type: "number" },
        { key: "status", label: "الحالة", type: "select", options: ["مطلوب", "محجوز", "مؤكد"] },
      ] },
  ],
  motivation: [
    { key: "mechanism", label: "آلية التحفيز", desc: "نظام النقاط، ومن يمنحها، وكيف تُعلن. لوحة المنجزين تُبنى من النقاط تلقائياً.",
      itemLabel: "نظام", titleLabel: "اسم النظام", titlePlaceholder: "مثال: نقاط المجموعات",
      fields: [
        { key: "system", label: "نظام النقاط", type: "select", options: ["فردي", "مجموعات", "فردي ومجموعات"] },
        { key: "givers", label: "من يمنح النقاط", type: "multi", options: ["مشرف المجموعة", "مسؤول اللجنة", "قائد المشروع", "كل المشرفين"] },
        { key: "criteria", label: "معايير النقاط", type: "rows", addLabel: "إضافة معيار", rowLabel: "المعيار", max: 15,
          fields: [
            { key: "title", label: "المعيار", type: "text", placeholder: "مثال: الحضور المبكر" },
            { key: "points", label: "النقاط", type: "number" },
          ] },
        { key: "announce", label: "الإعلان", type: "select", options: ["نهاية كل لقاء", "أسبوعياً", "في الختام"] },
      ] },
    { key: "ideas", label: "أفكار التحفيز", desc: "التحديات اليومية، ورسائل التشجيع، والمفاجآت، ومنافسة المجموعات.",
      itemLabel: "فكرة", titleLabel: "الفكرة", meeting: true, copyFromPast: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: ["تحدٍّ يومي", "رسالة تشجيع", "مفاجأة", "منافسة المجموعات"] },
        { key: "details", label: "التفاصيل", type: "textarea" },
        { key: "repeat", label: "التكرار", type: "select", options: ["كل لقاء", "لقاءات محددة", "مرة واحدة"], when: { key: "kind", is: "تحدٍّ يومي" } },
        { key: "verify", label: "يتحقق منه", type: "select", options: ["مشرف المجموعة", "المشارك نفسه"], when: { key: "kind", is: "تحدٍّ يومي" } },
        { key: "timing", label: "التوقيت", type: "text", placeholder: "مثال: عند الفعالية" },
        { key: "points", label: "النقاط عند الإنجاز", type: "number" },
      ] },
    { key: "prizes", label: "الجوائز", desc: "تُخصم من بند «الجوائز» في ميزانية المشروع.",
      itemLabel: "جائزة", titleLabel: "الجائزة",
      fields: [
        { key: "criterion", label: "المعيار", type: "text", placeholder: "مثال: المجموعة الأولى" },
        { key: "qty", label: "العدد", type: "number" },
        { key: "cost", label: "التكلفة التقديرية (ريال)", type: "number" },
        { key: "when", label: "التكريم", type: "select", options: ["نهاية كل لقاء", "منتصف المشروع", "الحفل الختامي"] },
      ] },
  ],
  media: [
    { key: "coverage", label: "متطلبات التغطية", desc: "يحددها قائد المشروع في بداية المشروع: ماذا يُطلب في كل لقاء من صور ومونتاج وتصميم.",
      itemLabel: "متطلب", titleLabel: "المادة المطلوبة", titlePlaceholder: "مثال: مقطع ملخص اللقاء", meeting: true, copyBetweenMeetings: true,
      fields: [
        { key: "kind", label: "النوع", type: "select", options: MEDIA_KINDS },
        { key: "count", label: "العدد", type: "number" },
        { key: "every", label: "لكل", type: "select", options: ["لقاء", "المشروع كاملاً"] },
        { key: "owner", label: "المسؤول", type: "text" },
        { key: "recs", label: "التوصيات المختارة", type: "list", addLabel: "توصية", placeholder: "مثال: لقطة واسعة في بداية اللقاء" },
      ] },
    { key: "recommendations", label: "مكتبة التوصيات", desc: "توصيات مقترحة لكل نوع مادة. يختار قائد المشروع ما يناسب مشروعه، ويضيف توصياته الخاصة.",
      itemLabel: "توصية", titleLabel: "التوصية", copyFromPast: true,
      fields: [
        { key: "kind", label: "نوع المادة", type: "select", options: MEDIA_KINDS },
        { key: "details", label: "التفاصيل", type: "textarea" },
      ] },
  ],
  improvement: [
    { key: "guests", label: "الضيوف القادمون", desc: "الضيوف وما يحتاجونه من ضيافة واستقبال. طلبات السكن والنقل تتحول لحجوزات.",
      itemLabel: "ضيف", titleLabel: "الضيف", meeting: true,
      fields: [
        { key: "role", label: "الصفة", type: "text" },
        { key: "arrive", label: "الوقت", type: "time" },
        { key: "hosting", label: "الترتيبات", type: "multi", options: ["ضيافة عند الوصول", "وجبة", "ضيافة في القاعة", "سكن", "نقل"] },
        { key: "notes", label: "ملاحظات الاستقبال", type: "textarea" },
      ] },
    { key: "bookings", label: "الحجوزات", desc: "السكن والقاعات والطيران والنقل، وجهتها وتكلفتها.",
      itemLabel: "حجز", titleLabel: "الحجز",
      fields: [
        { key: "type", label: "نوع الحجز", type: "select", options: ["فندق", "قاعة", "طيران", "نقل"] },
        { key: "who", label: "لمن", type: "text" },
        { key: "from", label: "من تاريخ", type: "date" },
        { key: "to", label: "إلى تاريخ", type: "date" },
        { key: "rooms", label: "عدد الغرف", type: "number", when: { key: "type", is: "فندق" } },
        { key: "room_type", label: "نوع الغرفة", type: "select", options: ["مفردة", "مزدوجة", "جناح"], when: { key: "type", is: "فندق" } },
        { key: "capacity", label: "السعة", type: "number", when: { key: "type", is: "قاعة" } },
        { key: "class", label: "الدرجة", type: "select", options: ["سياحية", "أعمال"], when: { key: "type", is: "طيران" } },
        { key: "vendor", label: "الجهة المزوّدة", type: "text" },
        { key: "cost", label: "التكلفة (ريال)", type: "number" },
        { key: "status", label: "الحالة", type: "select", options: ["مطلوب", "محجوز", "مؤكد", "ملغى"] },
      ] },
    { key: "assignments", label: "التكليفات بين اللقاءات", desc: "تكليفات أسبوعية يتابع تسليمها مشرفو المجموعات، ويمكن ربطها بنقاط اللجنة التحفيزية.",
      itemLabel: "تكليف", titleLabel: "التكليف", meeting: true,
      fields: [
        { key: "details", label: "التفاصيل", type: "textarea" },
        { key: "due", label: "موعد التسليم", type: "select", options: ["بداية اللقاء التالي", "خلال 3 أيام", "نهاية الأسبوع"] },
        { key: "follow", label: "يتابعه", type: "select", options: ["مشرف المجموعة", "مسؤول لجنة التطوير"] },
        { key: "delivery", label: "طريقة التسليم", type: "select", options: ["ورقي", "صورة", "رابط", "شفهي"] },
        { key: "points", label: "النقاط عند التسليم", type: "number", hint: "تُضاف في نقاط اللجنة التحفيزية." },
      ] },
    { key: "evaluations", label: "التقييمات", desc: "تقييمات المشاركين وأولياء الأمور والفريق، بأسئلة ونوع إجابة لكل سؤال.",
      itemLabel: "تقييم", titleLabel: "عنوان التقييم",
      fields: [
        { key: "target", label: "من يُقيِّم", type: "select", options: ["المشاركون", "أولياء الأمور", "الفريق"] },
        { key: "subject", label: "ماذا يُقيَّم", type: "text", placeholder: "مثال: اللقاء، الجلسة، المشروع" },
        { key: "send", label: "يُرسل", type: "select", options: ["نهاية اللقاء", "بعد اللقاء بساعة", "نهاية المشروع"] },
        { key: "identity", label: "الهوية", type: "select", options: ["بدون اسم", "باسم المُقيِّم"] },
        { key: "questions", label: "الأسئلة", type: "rows", addLabel: "سؤال", rowLabel: "السؤال", max: 20,
          fields: [
            { key: "q", label: "السؤال", type: "text" },
            { key: "type", label: "نوع الإجابة", type: "select", options: ["نجوم من 5", "نعم / لا", "اختيار من متعدد", "نص قصير"] },
          ] },
      ] },
  ],
};


/**
 * الحقول الأساسية لكل جزء (العنوان أساسي دائماً). تظهر دائماً بعلامة برتقالية،
 * وما عداها اختياري يختفي تحت «تفاصيل إضافية». المفتاح: «اللجنة/الجزء».
 */
export const PLAN_CORE: Record<string, { meeting: boolean; fields: string[] }> = {
  "development/course": { meeting: false, fields: ["goal"] },
  "development/sessions": { meeting: true, fields: ["main_goal", "axes"] },
  "development/consultants": { meeting: true, fields: ["phone", "status"] },
  "educational/goals": { meeting: false, fields: ["indicators"] },
  "educational/sessions": { meeting: true, fields: ["main_goal", "behavior", "situation_kind"] },
  "educational/observation": { meeting: false, fields: ["indicators"] },
  "events/events": { meeting: true, fields: ["form", "stages"] },
  "events/long_comp": { meeting: false, fields: ["span", "scoring"] },
  "events/coordination": { meeting: false, fields: ["with"] },
  "sports/games": { meeting: false, fields: ["values"] },
  "sports/tournaments": { meeting: false, fields: ["game", "format", "team_names"] },
  "food/meals": { meeting: true, fields: ["kind", "count"] },
  "food/hospitality": { meeting: true, fields: ["qty", "timing"] },
  "food/vendors": { meeting: false, fields: ["phone"] },
  "logistics/sites": { meeting: true, fields: ["type", "use", "address"] },
  "logistics/transport": { meeting: true, fields: ["mode", "when", "pax"] },
  "motivation/mechanism": { meeting: false, fields: ["system", "criteria"] },
  "motivation/ideas": { meeting: false, fields: ["kind"] },
  "motivation/prizes": { meeting: false, fields: ["qty", "cost"] },
  "media/coverage": { meeting: false, fields: ["kind", "count", "every"] },
  "media/recommendations": { meeting: false, fields: ["kind"] },
  "improvement/guests": { meeting: true, fields: ["arrive"] },
  "improvement/bookings": { meeting: false, fields: ["type", "from", "status"] },
  "improvement/assignments": { meeting: true, fields: ["due"] },
  "improvement/evaluations": { meeting: false, fields: ["target", "questions"] },
};

export const PLAN_PARTS = Object.fromEntries(
  Object.entries(PARTS).map(([c, parts]) => [c, parts.map((p) => {
    const core = PLAN_CORE[`${c}/${p.key}`];
    if (!core) return p;
    return { ...p, meetingCore: core.meeting, fields: p.fields.map((f) => (core.fields.includes(f.key) ? { ...f, core: true } : f)) };
  })]),
) as Record<Committee, PartDef[]>;

export type PlanItem = {
  id: string;
  committee: Committee;
  part: string;
  meeting_id: string | null;
  title: string;
  data: PlanData;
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

/** هل يظهر الحقل حسب قيمة حقل آخر */
export const fieldShown = (f: FieldDef, data: PlanData) => {
  if (!f.when) return true;
  const v = data[f.when.key];
  return typeof v === "string" && (Array.isArray(f.when.is) ? f.when.is.includes(v) : v === f.when.is);
};

/** نص مختصر لقيمة حقل (للمعاينة والطباعة) */
/**
 * صفوف الحقل، مع تحويل الصيغة القديمة (قائمة نصوص) إلى صفوف: النص في أول حقل.
 * (الأسئلة القبلية والبعدية كانت نصوصاً فقط قبل v0.42.0)
 */
export function asRows(f: Extract<FieldDef, { type: "rows" }>, v: unknown): Record<string, string>[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((r) => (typeof r === "string" ? { [f.fields[0].key]: r } : r && typeof r === "object" ? (r as Record<string, string>) : null))
    .filter((r): r is Record<string, string> => !!r);
}

export function fieldText(f: FieldDef, v: PlanValue | undefined): string {
  if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return "";
  if (f.type === "rows") {
    const rows = asRows(f, v);
    return rows.map((r) => f.fields.map((s) => r[s.key]).filter(Boolean).join(" · ")).filter(Boolean).join("، ");
  }
  if (Array.isArray(v)) return (v as string[]).join("، ");
  return v;
}

/**
 * تنظيف بيانات عنصر وفحصها حسب تعريف الجزء: يُحفظ المعرَّف فقط، ويُتجاهل الفارغ والمخفي.
 * sources: خيارات المصادر الديناميكية (أهداف المشروع، واللجان المفعّلة).
 */
export function cleanPlanData(
  def: PartDef,
  raw: Record<string, unknown>,
  sources: { goals: string[]; committees: string[] },
): { ok: true; data: PlanData } | { ok: false; error: string } {
  const out: PlanData = {};
  const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  for (const f of def.fields) {
    const v = raw[f.key];
    if (f.type === "multi") {
      const arr = Array.isArray(v) ? [...new Set(v.map(str).filter(Boolean))] : [];
      if (arr.length === 0) continue;
      const allowed = f.source ? sources[f.source] : f.options ?? [];
      if (!f.free && arr.some((a) => !allowed.includes(a))) return { ok: false, error: `اختر «${f.label}» من القائمة` };
      if (arr.length > 30 || arr.some((a) => a.length > 200)) return { ok: false, error: `«${f.label}» طويل` };
      out[f.key] = arr;
    } else if (f.type === "list") {
      const arr = Array.isArray(v) ? v.map(str).filter(Boolean) : [];
      if (arr.length === 0) continue;
      if (arr.length > (f.max ?? 20) || arr.some((a) => a.length > 500)) return { ok: false, error: `«${f.label}» طويل` };
      out[f.key] = arr;
    } else if (f.type === "rows") {
      const rows: Record<string, string>[] = [];
      for (const r of asRows(f, v)) {
        const row: Record<string, string> = {};
        for (const s of f.fields) {
          const sv = str((r as Record<string, unknown>)[s.key]);
          if (!sv) continue;
          if (sv.length > 500) return { ok: false, error: `«${s.label}» طويل` };
          if (s.type === "number" && !/^\d+(\.\d+)?$/.test(sv)) return { ok: false, error: `«${s.label}» رقم` };
          if (s.type === "select" && !s.options.includes(sv)) return { ok: false, error: `اختر «${s.label}» من القائمة` };
          row[s.key] = sv;
        }
        if (Object.keys(row).length) rows.push(row);
      }
      if (rows.length === 0) continue;
      if (rows.length > (f.max ?? 20)) return { ok: false, error: `«${f.label}» أكثر من المسموح` };
      out[f.key] = rows;
    } else {
      const val = str(v);
      if (!val) continue;
      if (val.length > 4000) return { ok: false, error: `«${f.label}» طويل` };
      if (f.type === "number" && !/^\d+(\.\d+)?$/.test(val)) return { ok: false, error: `«${f.label}» رقم` };
      if (f.type === "select" && !f.options.includes(val)) return { ok: false, error: `اختر «${f.label}» من القائمة` };
      if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(val)) return { ok: false, error: `«${f.label}» تاريخ` };
      if (f.type === "time" && !/^\d{2}:\d{2}$/.test(val)) return { ok: false, error: `«${f.label}» وقت` };
      out[f.key] = val;
    }
  }
  // الحقول المشروطة المخفية لا تُحفظ
  for (const f of def.fields) if (!fieldShown(f, out)) delete out[f.key];
  return { ok: true, data: out };
}

/** أهداف المشروع من بطاقته: كل سطر هدف */
export const splitGoals = (goals: string | null | undefined) =>
  (goals ?? "").split(/\r?\n/).map((g) => g.replace(/^[\s\-•*\d.)]+/, "").trim()).filter((g) => g.length > 1).slice(0, 20);

/** تعديل من الإعدادات على التصنيف الافتراضي. field_key «__meeting» = حقل اللقاء */
export type FieldRule = { committee: Committee; part: string; field_key: string; core: boolean };
export const MEETING_KEY = "__meeting";

/** أجزاء اللجنة بعد تطبيق تعديلات الإعدادات على الأساسي والاختياري */
export function withRules(committee: Committee, parts: PartDef[], rules: FieldRule[]): PartDef[] {
  const mine = rules.filter((r) => r.committee === committee);
  if (mine.length === 0) return parts;
  return parts.map((p) => {
    const rs = mine.filter((r) => r.part === p.key);
    if (rs.length === 0) return p;
    const of = (k: string) => rs.find((r) => r.field_key === k)?.core;
    return {
      ...p,
      meetingCore: of(MEETING_KEY) ?? p.meetingCore,
      fields: p.fields.map((f) => { const c = of(f.key); return c === undefined ? f : { ...f, core: c }; }),
    };
  });
}

/** ما ينقص من الحقول الأساسية (للتنبيه، ولمنع رفع الجزء قبل اكتماله) */
export function missingCore(def: PartDef, item: { title: string; meeting_id: string | null; data: PlanData }): string[] {
  const out: string[] = [];
  if (item.title.trim().length < 2) out.push(def.titleLabel);
  if (def.meeting && def.meetingCore && !item.meeting_id) out.push("اللقاء");
  for (const f of def.fields) {
    if (!f.core || !fieldShown(f, item.data)) continue;
    const v = item.data[f.key];
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) out.push(f.label);
  }
  return out;
}
