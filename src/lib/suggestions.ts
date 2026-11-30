import type { IconName } from "@/lib/roles";

export type SgKind = "suggestion" | "question" | "complaint";
export type SgTopic = "site" | "programs" | "other";
export type SgStatus = "new" | "reviewing" | "done" | "declined";

export type MySuggestion = {
  id: string; kind: SgKind; topic: SgTopic; body: string; anonymous: boolean; status: SgStatus;
  reply: string | null; replied_at: string | null; created_at: string;
};
export type InboxSuggestion = {
  id: string; kind: SgKind; topic: SgTopic; body: string; author: string | null; status: SgStatus;
  reply: string | null; replier: string | null; replied_at: string | null; created_at: string;
};

export const SG_KIND: Record<SgKind, { label: string; icon: IconName }> = {
  suggestion: { label: "اقتراح", icon: "idea" },
  question: { label: "سؤال", icon: "chat" },
  complaint: { label: "شكوى", icon: "warning" },
};
export const SG_TOPIC: Record<SgTopic, string> = { site: "الموقع", programs: "البرامج والمشاريع", other: "أخرى" };
export const SG_STATUS: Record<SgStatus, { label: string; tone: "info" | "warning" | "success" | "neutral" }> = {
  new: { label: "جديد", tone: "info" },
  reviewing: { label: "قيد الدراسة", tone: "warning" },
  done: { label: "نُفّذ", tone: "success" },
  declined: { label: "لن يُنفّذ", tone: "neutral" },
};
