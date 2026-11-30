import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { parseGuide } from "@/lib/guide";

/** نص الدليل من content/guide.md (يُقرأ على الخادم فقط) */
export const getGuide = cache(async () => {
  const md = await readFile(path.join(process.cwd(), "content", "guide.md"), "utf8");
  return parseGuide(md);
});
