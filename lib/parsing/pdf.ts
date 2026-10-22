import { extractTextItems } from "unpdf";
import type { TextItem } from "./infurnia";

/** Positioned text for every page of a PDF. */
export async function readPdfText(data: Uint8Array): Promise<TextItem[][]> {
  const { items } = await extractTextItems(data);
  return items.map((page) =>
    page.map(({ str, x, y, width, fontSize }) => ({ str, x, y, width, fontSize })),
  );
}
