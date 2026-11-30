"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { getGuide } from "@/lib/data/guide";
import { helpIdFor, helpNote, type HelpNote } from "@/lib/guide";

/** شرح «لماذا» للصفحة المفتوحة، من الدليل */
export async function getHelpNote(pathname: string): Promise<HelpNote | null> {
  const user = await getCurrentUser();
  if (user.roles.length > 0 && user.roles.every((r) => r === "design_vendor")) return null;
  const { sections } = await getGuide();
  return helpNote(sections, helpIdFor(String(pathname).slice(0, 300)));
}
