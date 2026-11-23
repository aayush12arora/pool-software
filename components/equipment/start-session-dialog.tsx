"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { describeRate } from "@/lib/billing/engine";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import type { BoardEquipment } from "./types";

type Mode = "existing" | "new" | "walkin";

export function StartSessionDialog({ equipment, onClose, onStarted }: { equipment: BoardEquipment | null; onClose: () => void; onStarted: () => void }) {
  const [mode, setMode] = useState<Mode>("existing");
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (equipment) {
      setMode("existing");
      setCustomer(null);
      setName("");
      setMobile("");
      setNotes("");
    }
  }, [equipment]);

  async function start() {
    if (!equipment) return;
    if (mode === "existing" && !customer) return toast.error("Select a customer or switch to New / Walk-in");
    if (mode === "new" && !name.trim()) return toast.error("Enter the customer's name");
    setBusy(true);
    try {
      await apiFetch("/api/sessions/start", {
        method: "POST",
        json: {
          equipment_id: equipment.id,
          customer_id: mode === "existing" ? customer?.id : null,
          customer_name: mode === "existing" ? null : name || null,
          customer_mobile: mode === "existing" ? null : mobile || null,
          create_customer: mode === "new",
          notes: notes || null,
        },
      });
      toast.success(`Game started on ${equipment.name}`);
      onStarted();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
      onStarted();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!equipment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start game · {equipment?.name}</DialogTitle>
          <DialogDescription>{equipment && `${equipment.category?.name} · ${describeRate(equipment)}${equipment.minimum_duration ? ` · min ${equipment.minimum_duration} min` : ""}`}</DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="existing">Existing</TabsTrigger>
            <TabsTrigger value="new">New customer</TabsTrigger>
            <TabsTrigger value="walkin">Walk-in</TabsTrigger>
          </TabsList>
          <TabsContent value="existing" className="space-y-3">
            <CustomerPicker value={customer} onChange={setCustomer} autoFocus />
          </TabsContent>
          <TabsContent value="new" className="space-y-3">
            <FormField label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></FormField>
            <FormField label="Mobile number" hint="Used to find the customer next time and for udhaar."><Input inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} /></FormField>
          </TabsContent>
          <TabsContent value="walkin" className="space-y-3">
            <FormField label="Name (optional)" hint="Not saved as a registered customer. Credit (udhaar) is not available for walk-ins.">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in" />
            </FormField>
            <FormField label="Mobile (optional)"><Input inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} /></FormField>
          </TabsContent>
        </Tabs>
        <FormField label="Notes (optional)"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={start} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Play />} Start game</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
