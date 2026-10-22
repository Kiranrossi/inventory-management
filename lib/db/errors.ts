// The database functions raise short codes (see the stock_functions migration).
// This turns them into sentences a workshop team can act on.

const MESSAGES: Record<string, string> = {
  not_authorized: "Your account hasn't been approved yet. Ask the owner to approve it.",
  owner_only: "Only the owner can do this.",
  last_owner: "There must always be at least one active owner.",
  member_not_found: "That team member no longer exists.",
  product_not_found: "One of the products no longer exists or has been deactivated.",
  product_inactive: "These products are deactivated and can't be used:",
  invalid_quantity: "Enter a quantity of zero or more.",
  reason_required: "Please give a reason.",
  receipt_empty: "Add at least one item to receive.",
  receipt_invalid_line: "Every item needs a product and a quantity above zero.",
  work_order_not_found: "That work order no longer exists.",
  work_order_not_draft: "This work order has already been processed.",
  work_order_not_confirmed: "Only a confirmed work order can be reversed.",
  work_order_empty: "This work order has no items.",
  work_order_has_unmatched_lines: "Some items aren't linked to a product yet.",
  work_order_number_already_confirmed: "Stock has already been deducted for this work order number:",
  insufficient_stock: "There isn't enough stock for some items.",
  shortage_needs_owner: "There isn't enough stock for some items. Only the owner can confirm anyway.",
  import_empty: "The file has no products to import.",
  import_invalid_rows: "Some rows are incomplete or have a wrong unit or quantity:",
  import_duplicate_names: "These products appear more than once in the file:",
  import_products_exist: "These products are already in your list:",
  work_order_name_required: "Give the work order a name.",
};

// Postgres unique-constraint names → what the person did wrong.
const CONSTRAINTS: Record<string, string> = {
  products_match_key_unique: "A product with this name already exists.",
  categories_name_key: "A category with this name already exists.",
};

type DbError = { message: string; details?: string | null; code?: string };

export function dbErrorCode(error: DbError): string {
  return error.message.trim();
}

export function friendlyDbError(error: DbError): string {
  if (error.code === "23505") {
    const constraint = Object.keys(CONSTRAINTS).find((name) => error.message.includes(name));
    if (constraint) return CONSTRAINTS[constraint];
  }
  const known = MESSAGES[dbErrorCode(error)];
  if (!known) return "Something went wrong while saving. Please try again.";
  return known.endsWith(":") && error.details ? `${known} ${error.details}` : known;
}
