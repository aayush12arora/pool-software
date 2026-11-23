"use client";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarPlus, Loader2 } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/lib/api/client";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/common/status-badge";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import { useSession } from "@/components/layout/session-provider";
import type { BoardResponse } from "@/components/equipment/types";

interface Res { id: string; customer_name: string; customer_mobile: string | null; starts_at: string; ends_at: string; status: string; notes: string | null; equipment: { name: string } | null }

export default function ReservationsPage() {
  const { club } = useSession();
  const { data, refresh } = useApi<Res[]>("/api/reservations");
  const board = useApi<BoardResponse>("/api/equipment");
  const [equipmentId, setEquipmentId] = useState("");
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [start, setStart] = useState("");
  const [minutes, setMinutes] = useState("60");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!equipmentId || !start) return toast.error("Choose equipment and a start time");
    setBusy(true);
    try {
      const s = new Date(start);
      const e = new Date(s.getTime() + Number(minutes) * 60_000);
      await apiFetch("/api/reservations", { method: "POST", json: { equipment_id: equipmentId, customer_id: customer?.id ?? null, customer_name: customer ? null : name, customer_mobile: customer ? null : mobile || null, starts_at: s.toISOString(), ends_at: e.toISOString() } });
      toast.success("Reservation booked");
      setCustomer(null); setName(""); setMobile(""); setStart("");
      void refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function update(id: string, status: "cancelled" | "no_show") {
    try {
      await apiFetch(`/api/reservations/${id}`, { method: "PATCH", json: { status } });
      void refresh();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Reservations" description="Book equipment in advance. Overlapping bookings on the same equipment are blocked by the database." />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader><CardTitle className="text-base">New booking</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <FormField label="Equipment">
              <Select value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
                <option value="">Select…</option>
                {(board.data?.equipment ?? []).filter((e) => e.is_active).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Registered customer"><CustomerPicker value={customer} onChange={setCustomer} /></FormField>
            {!customer && (
              <div className="grid grid-cols-2 gap-2">
                <FormField label="Or name"><Input value={name} onChange={(e) => setName(e.target.value)} /></FormField>
                <FormField label="Mobile"><Input value={mobile} onChange={(e) => setMobile(e.target.value)} /></FormField>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <FormField label="Start"><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></FormField>
              <FormField label="Duration">
                <Select value={minutes} onChange={(e) => setMinutes(e.target.value)}>
                  {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} min</option>)}
                </Select>
              </FormField>
            </div>
            <Button className="w-full" onClick={create} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <CalendarPlus />} Book</Button>
            <p className="text-xs text-muted-foreground">At the booked time, use the Live Floor to start the session (managers can mark equipment Reserved beforehand).</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Upcoming</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Equipment</TableHead><TableHead>Customer</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {(data ?? []).length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No upcoming reservations.</TableCell></TableRow>}
                {(data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{formatLocal(r.starts_at, club.timezone, "dd MMM, hh:mm a")} – {formatLocal(r.ends_at, club.timezone, "hh:mm a")}</TableCell>
                    <TableCell>{r.equipment?.name}</TableCell>
                    <TableCell>{r.customer_name}<div className="text-xs text-muted-foreground">{r.customer_mobile}</div></TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="space-x-1 whitespace-nowrap text-right">
                      {r.status === "booked" && <><Button size="sm" variant="ghost" onClick={() => update(r.id, "no_show")}>No-show</Button><Button size="sm" variant="ghost" className="text-red-400" onClick={() => update(r.id, "cancelled")}>Cancel</Button></>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
