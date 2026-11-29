"use client";
import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import type { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { productSchema } from "@/lib/validations";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/components/ui/form-field";
import type { Product, ProductCategory } from "@/types/db";

type Values = z.input<typeof productSchema>;

export function ProductDialog({ open, onClose, product, categories, onSaved }: { open: boolean; onClose: () => void; product: Product | null; categories: ProductCategory[]; onSaved: () => void }) {
  const form = useForm<Values>({ resolver: zodResolver(productSchema) });
  const [image, setImage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (open) setImage(product?.image_url ?? null); }, [open, product]);

  async function uploadPhoto(file: File) {
    if (!product) return;
    const fd = new FormData();
    fd.append("file", file);
    setUploading(true);
    try {
      const p = await apiFetch<Product>(`/api/products/${product.id}/image`, { method: "POST", body: fd });
      setImage(p.image_url);
      toast.success("Photo updated");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    if (!product) return;
    try {
      await apiFetch(`/api/products/${product.id}/image`, { method: "DELETE" });
      setImage(null);
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  useEffect(() => {
    if (!open) return;
    form.reset(
      product
        ? { name: product.name, category_id: product.category_id, price: product.price, cost_price: product.cost_price ?? "", sku: product.sku ?? "", track_inventory: product.track_inventory, low_stock_threshold: product.low_stock_threshold, is_active: product.is_active }
        : { name: "", category_id: categories[0]?.id ?? "", price: 0, cost_price: "", sku: "", track_inventory: true, low_stock_threshold: 5, is_active: true, initial_stock: 0 },
    );
  }, [open, product, categories, form]);

  const submit = form.handleSubmit(async (v) => {
    try {
      const body = product ? (({ initial_stock: _i, ...rest }) => rest)(v) : v;
      await apiFetch(product ? `/api/products/${product.id}` : "/api/products", { method: product ? "PATCH" : "POST", json: body });
      toast.success(product ? "Product updated" : "Product created");
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  });
  const err = form.formState.errors;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{product ? "Edit product" : "New product"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-lg border p-3 sm:col-span-2">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {image ? <img src={image} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-6 w-6 text-muted-foreground" />}
            </div>
            {product ? (
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {image ? "Change photo" : "Upload photo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploading} onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])} />
                </label>
                {image && <Button type="button" variant="ghost" size="sm" className="text-red-400" onClick={removePhoto}><Trash2 /> Remove</Button>}
                <span className="w-full text-xs text-muted-foreground">PNG, JPG or WebP, up to 2 MB. Square photos look best.</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">Save the product first, then edit it to add a photo.</span>
            )}
          </div>
          <FormField label="Name" className="sm:col-span-2" error={err.name?.message}><Input {...form.register("name")} /></FormField>
          <FormField label="Category" error={err.category_id?.message}>
            <Select {...form.register("category_id")}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </FormField>
          <FormField label="SKU (optional)" error={err.sku?.message}><Input {...form.register("sku")} /></FormField>
          <FormField label="Selling price (₹)" error={err.price?.message}><Input type="number" step="0.01" {...form.register("price")} /></FormField>
          <FormField label="Cost price (₹, optional)" error={err.cost_price?.message}><Input type="number" step="0.01" {...form.register("cost_price")} /></FormField>
          {!product && <FormField label="Opening stock" error={err.initial_stock?.message}><Input type="number" {...form.register("initial_stock")} /></FormField>}
          <FormField label="Low-stock alert at" error={err.low_stock_threshold?.message}><Input type="number" {...form.register("low_stock_threshold")} /></FormField>
          <div className="flex items-center justify-between rounded-lg border px-3 py-2 sm:col-span-2">
            <span className="text-sm">Track inventory</span>
            <Controller control={form.control} name="track_inventory" render={({ field }) => <Switch checked={!!field.value} onCheckedChange={field.onChange} />} />
          </div>
          <div className="flex items-center justify-between rounded-lg border px-3 py-2 sm:col-span-2">
            <span className="text-sm">Active (available for sale)</span>
            <Controller control={form.control} name="is_active" render={({ field }) => <Switch checked={!!field.value} onCheckedChange={field.onChange} />} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
