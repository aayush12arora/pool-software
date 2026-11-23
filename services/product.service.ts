import "server-only";
import type { Product, ProductCategory } from "@/types/db";
import { db, num, rpc, unwrap, unwrapOne } from "./db";
import { audit } from "./audit.service";

const norm = (p: Record<string, unknown>) => ({ ...p, price: num(p.price), cost_price: p.cost_price === null ? null : num(p.cost_price) }) as Product;

export async function listProductCategories(): Promise<ProductCategory[]> {
  return unwrap(await db().from("product_categories").select("*").order("sort_order").order("name")) as ProductCategory[];
}

export async function createProductCategory(input: { name: string; sort_order: number }) {
  return unwrapOne(await db().from("product_categories").insert(input).select().single());
}

export async function listProducts(opts: { includeInactive?: boolean; includeCost?: boolean } = {}) {
  let q = db().from("products").select("*, category:product_categories(*)").order("name");
  if (!opts.includeInactive) q = q.eq("is_active", true);
  const rows = (unwrap(await q) as Record<string, unknown>[]).map(norm);
  return opts.includeCost ? rows : rows.map((r) => ({ ...r, cost_price: null }));
}

export async function createProduct(input: Record<string, unknown> & { initial_stock?: number }, actorId: string) {
  const { initial_stock, ...rest } = input;
  const product = norm(unwrapOne(await db().from("products").insert({ ...rest, stock: 0 }).select().single()));
  if (initial_stock && initial_stock > 0) {
    await rpc("adjust_stock", { p_product_id: product.id, p_change: initial_stock, p_reason: "initial", p_note: "Opening stock", p_staff_id: actorId });
    product.stock = initial_stock;
  }
  await audit({ actorId, action: "product.create", entityType: "product", entityId: product.id, details: { name: product.name, price: product.price } });
  return product;
}

export async function updateProduct(id: string, input: Record<string, unknown>, actorId: string) {
  const { stock: _s, ...rest } = input; // stock only changes via movements
  void _s;
  const p = norm(unwrapOne(await db().from("products").update(rest).eq("id", id).select().maybeSingle(), "Product"));
  await audit({ actorId, action: "product.update", entityType: "product", entityId: id, details: rest });
  return p;
}

export async function adjustStock(id: string, input: { change: number; reason: string; note?: string | null }, actorId: string) {
  const p = norm(await rpc<Record<string, unknown>>("adjust_stock", { p_product_id: id, p_change: input.change, p_reason: input.reason, p_note: input.note ?? null, p_staff_id: actorId }));
  await audit({ actorId, action: "inventory.adjust", entityType: "product", entityId: id, details: input });
  return p;
}

export async function stockMovements(productId: string) {
  return unwrap(await db().from("inventory_movements").select("*, staff:profiles(full_name)").eq("product_id", productId).order("created_at", { ascending: false }).limit(100));
}
