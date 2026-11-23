"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Activity, Loader2, UserPlus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/lib/api/client";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/components/ui/form-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState, LoadingState } from "@/components/common/states";
import { useSession } from "@/components/layout/session-provider";
import type { Profile } from "@/types/db";

export default function StaffPage() {
  const { userId, club } = useSession();
  const { data, error, loading, refresh } = useApi<Profile[]>("/api/staff");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", role: "staff", password: "" });
  const [busy, setBusy] = useState(false);
  const [activityFor, setActivityFor] = useState<Profile | null>(null);
  const activity = useApi<{ logs: { id: string; action: string; created_at: string; details: unknown }[]; sessions_started: number; payments_received: number }>(activityFor ? `/api/staff/${activityFor.id}/activity` : null);

  async function create() {
    setBusy(true);
    try {
      await apiFetch("/api/staff", { method: "POST", json: { ...form, phone: form.phone || null } });
      toast.success("Staff account created");
      setOpen(false);
      setForm({ full_name: "", email: "", phone: "", role: "staff", password: "" });
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function update(id: string, patch: Partial<Profile>) {
    try {
      await apiFetch(`/api/staff/${id}`, { method: "PATCH", json: patch });
      toast.success("Updated");
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  return (
    <>
      <PageHeader title="Staff" description="Create logins, assign roles and disable access. Disabled users are signed out immediately." actions={<Button onClick={() => setOpen(true)}><UserPlus /> Add staff</Button>} />
      <Card><CardContent className="pt-4">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Since</TableHead><TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(data ?? []).map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.full_name || "—"}{p.id === userId && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</TableCell>
                <TableCell>{p.email}</TableCell>
                <TableCell>
                  <Select className="h-8 w-32" value={p.role} disabled={p.id === userId} onChange={(e) => update(p.id, { role: e.target.value as Profile["role"] })}>
                    <option value="owner">Owner</option><option value="manager">Manager</option><option value="staff">Staff</option>
                  </Select>
                </TableCell>
                <TableCell>{formatLocal(p.created_at, club.timezone, "dd MMM yyyy")}</TableCell>
                <TableCell><Switch checked={p.is_active} disabled={p.id === userId} onCheckedChange={(v) => update(p.id, { is_active: v })} /></TableCell>
                <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => setActivityFor(p)}><Activity /> Activity</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add staff member</DialogTitle><DialogDescription>They sign in with this email and password and can change it via “Forgot password”.</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Full name" className="sm:col-span-2"><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></FormField>
            <FormField label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></FormField>
            <FormField label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></FormField>
            <FormField label="Role"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="staff">Staff</option><option value="manager">Manager</option><option value="owner">Owner</option></Select></FormField>
            <FormField label="Temporary password"><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></FormField>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={create} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!activityFor} onOpenChange={(o) => !o && setActivityFor(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Activity · {activityFor?.full_name}</DialogTitle><DialogDescription>{activity.data && `${activity.data.sessions_started} sessions started · ${activity.data.payments_received} payments recorded`}</DialogDescription></DialogHeader>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {(activity.data?.logs ?? []).map((l) => (
              <div key={l.id} className="flex justify-between gap-3 border-b py-1.5 text-sm"><span className="font-mono text-xs">{l.action}</span><span className="text-xs text-muted-foreground">{formatLocal(l.created_at, club.timezone, "dd MMM, hh:mm a")}</span></div>
            ))}
            {activity.data && activity.data.logs.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
