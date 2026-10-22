import { z } from "zod";
import { STOCK_UNITS } from "./units";

const optionalText = z
  .string()
  .trim()
  .transform((value) => value || null)
  .nullable()
  .optional();

const quantity = (message: string) => z.coerce.number({ message }).finite({ message }).min(0, message);

export const productSchema = z.object({
  name: z.string().trim().min(2, "Enter the product name."),
  categoryId: z.coerce.number({ message: "Choose a category." }).int().positive("Choose a category."),
  unit: z.enum(STOCK_UNITS, { message: "Choose a unit." }),
  minLevel: quantity("Minimum level must be 0 or more."),
  reorderQty: z
    .union([z.literal(""), z.coerce.number().finite().positive("Reorder quantity must be more than 0.")])
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  brand: optionalText,
  sheetSize: optionalText,
  erpCode: optionalText,
  notes: optionalText,
});
export type ProductInput = z.input<typeof productSchema>;

export const stockCountSchema = z.object({
  productId: z.coerce.number().int().positive(),
  counted: quantity("Enter the counted quantity (0 or more)."),
  reason: z.string().trim().max(300).optional(),
});

/** One row of an import file, already converted to the stock unit. */
export const importRowSchema = z.object({
  name: z.string().trim().min(1),
  category: z.string().trim().min(1),
  unit: z.enum(STOCK_UNITS),
  min_level: z.number().finite().min(0),
  reorder_qty: z.number().finite().positive().nullable(),
  opening_qty: z.number().finite().min(0),
  brand: z.string().nullable(),
  sheet_size: z.string().nullable(),
  erp_code: z.string().nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importSchema = z.array(importRowSchema).min(1).max(2000);
