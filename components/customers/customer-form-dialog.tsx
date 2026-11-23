"use client";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { customerCreateSchema } from "@/lib/validations";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";

type Values = z.input<typeof customerCreateSchema>;

export function CustomerFormDialog({ open, onClose, onSaved, customer }: { open: boolean; onClose: () => void; onSaved: (c: { id: string }) => void; customer?: { id: string; full_name: string; mobile: string | null; notes: string | null } | null }) {
  const form = useForm<Values>({ resolver: zodResolver(customerCreateSchema), defaultValues: { full_name: "", mobile: "", notes: "" } });
  useEffect(() => {
    if (open) form.reset({ full_name: customer?.full_name ?? "", mobile: customer?.mobile ?? "", notes: customer?.notes ?? "" });
  }, [open, customer, form]);

  const submit = form.handleSubmit(async (v) => {
    try {
      const c = await apiFetch<{ id: string }>(customer ? `/api/customers/${customer.id}` : "/api/customers", { method: customer ? "PATCH" : "POST", json: v });
      toast.success(customer ? "Customer updated" : "Customer added");
      onSaved(c);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{customer ? "Edit customer" : "New customer"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <FormField label="Full name" error={form.formState.errors.full_name?.message}><Input {...form.register("full_name")} autoFocus /></FormField>
          <FormField label="Mobile number" error={form.formState.errors.mobile?.message}><Input inputMode="tel" {...form.register("mobile")} /></FormField>
          <FormField label="Notes"><Textarea rows={3} {...form.register("notes")} /></FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
