import type { Section, StageLevel } from "@/lib/roles";

export type KnowledgeRec = {
  id: string;
  source: "meeting" | "note";
  section: Section;
  stage_level: StageLevel | null;
  category: string | null;
  body: string;
  context: string | null;
  project_id: string | null;
  project_name: string | null;
  meeting_title: string | null;
  author: string | null;
  created_at: string;
  uses: number;
  mine: boolean;
  thanks: number;
  thanked: boolean;
};

export type PastProject = {
  id: string;
  name: string;
  season: string | null;
  section: Section;
  stage_level: StageLevel;
  type_name: string | null;
  closed_at: string | null;
  participants: number;
  target: number | null;
  attendance: number | null;
  spent_pct: number | null;
  rating: number | null;
  recs: number;
};

export type SeasonProject = Omit<PastProject, "closed_at"> & {
  status: "active" | "closed" | "archived";
  starts_on: string | null;
  ends_on: string | null;
  closed_at: string | null;
  meetings: number;
  held: number;
};

export type LibraryEntry = { id: string; kind: "restaurant" | "consultant" | "activity"; title: string; ratings: string[]; by: string | null; created_by: string | null; thanks: number; thanked: boolean };

export const LIBRARIES: { kind: LibraryEntry["kind"]; title: string; desc: string; icon: "trophy" | "users" | "meal" }[] = [
  { kind: "activity", title: "مكتبة الأنشطة", desc: "فعاليات ومسابقات نُفذت، وتقييمها في كل مشروع.", icon: "trophy" },
  { kind: "consultant", title: "دليل المستشارين والمدربين", desc: "من قدّم في عنان، وتقييمه.", icon: "users" },
  { kind: "restaurant", title: "دليل المطاعم والموردين", desc: "المطاعم وتقييم التعامل معها.", icon: "meal" },
];

/** مصدر التوصية بالعربي */
export const recSource = (r: KnowledgeRec) =>
  r.source === "meeting"
    ? `${r.project_name ?? "مشروع"} · ${r.meeting_title ?? "محضر"}${r.author ? ` · صاحب الفكرة: ${r.author}` : ""}`
    : `صاحب الفكرة: ${r.author ?? "قائد"}`;
