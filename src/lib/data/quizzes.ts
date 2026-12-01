import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Quiz } from "@/lib/quiz";

/** الأسئلة القبلية والبعدية للمشروع ونتائجها (القاعدة تتحقق من الرؤية، والروابط لمن يكتب الخطة) */
export async function getQuizzes(projectId: string): Promise<Quiz[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("project_quizzes", { p_project: projectId });
  return (data as Quiz[] | null) ?? [];
}
