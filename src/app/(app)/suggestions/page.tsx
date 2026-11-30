import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { getSuggestions } from "@/lib/data/suggestions";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { SuggestionsBoard } from "@/components/suggestions/SuggestionsBoard";

export const metadata: Metadata = { title: "الاقتراحات" };

export default async function SuggestionsPage() {
  const user = await getCurrentUser();
  const reviewer = user.roles.includes("project_manager") || user.roles.includes("top_management");
  const data = await getSuggestions(reviewer);
  return (
    <PageBody gap="gap-8">
      <TitleTile title={reviewer ? "صندوق الاقتراحات" : "اقتراحاتي"}
        meta={<span>{reviewer ? "ما يرسله الجميع من اقتراحات وأسئلة وشكاوى، لتطوير الموقع والبرامج" : "ما أرسلته، وحالته، والرد عليه"}</span>} />
      <SuggestionsBoard reviewer={reviewer} {...data} />
    </PageBody>
  );
}
