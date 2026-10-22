/**
 * Turns a product name into a comparison key, so that names Infurnia prints
 * with different spacing ("2 x22mm" vs "2 x 22 mm") compare as equal.
 *
 * Must stay identical to public.normalize_item_name() in the database
 * (supabase/migrations/20261022000100_schema.sql); tests/db/import.test.ts
 * checks that both give the same result.
 */
export function normalizeItemName(input: string | null | undefined): string {
  return (input ?? "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/_/g, " ")
    .replace(/(\d)\s*x\s*(\d)/g, "$1 x $2")
    .replace(/(\d)\s*mm\b/g, "$1 mm")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}
