import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Meeting, ScheduleRow, Segment, SegmentType } from "@/lib/schedule";

export type ScheduleData = {
  schedule: ScheduleRow;
  meetings: Meeting[];
  /** meeting_id فارغ = القالب العام */
  segments: (Segment & { meeting_id: string | null })[];
  types: SegmentType[];
};

const DEFAULT: ScheduleRow = {
  start_min: 960, end_min: 1320, prep_min: 60, close_min: 30,
  base_place: null, sent_version: 0, sent_at: null, changed_since_sent: false,
};

export async function getSchedule(projectId: string): Promise<ScheduleData> {
  const supabase = await createClient();
  const [s, m, g, t] = await Promise.all([
    supabase.from("project_schedules")
      .select("start_min, end_min, prep_min, close_min, base_place, sent_version, sent_at, changed_since_sent")
      .eq("project_id", projectId).maybeSingle(),
    supabase.from("meetings")
      .select("id, meeting_date, start_min, end_min, prep_min, close_min, place, own_program")
      .eq("project_id", projectId).order("meeting_date").order("start_min"),
    supabase.from("program_segments")
      .select("id, meeting_id, title, type_id, duration_min, committee, note")
      .eq("project_id", projectId).order("sort"),
    supabase.from("template_items").select("id, title, color").eq("kind", "segment_type").eq("active", true).order("sort"),
  ]);
  return {
    schedule: (s.data as ScheduleRow | null) ?? DEFAULT,
    meetings: (m.data ?? []) as Meeting[],
    segments: (g.data ?? []) as ScheduleData["segments"],
    types: (t.data ?? []) as SegmentType[],
  };
}
