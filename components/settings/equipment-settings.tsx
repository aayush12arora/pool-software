"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/lib/api/client";
import { describeRate } from "@/lib/billing/engine";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/common/status-badge";
import { EquipmentDialog } from "./equipment-dialog";
import type { BoardResponse } from "@/components/equipment/types";
import type { Equipment, GameCategory } from "@/types/db";

export function EquipmentSettings({ canManage }: { canManage: boolean }) {
  const board = useApi<BoardResponse>("/api/equipment");
  const cats = useApi<GameCategory[]>("/api/categories?all=true");
  const [edit, setEdit] = useState<Equipment | null | "new">(null);
  const [cat, setCat] = useState({ name: "", color: "#10b981" });

  async function addCategory() {
    const slug = cat.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) return;
    try {
      await apiFetch("/api/categories", { method: "POST", json: { name: cat.name.trim(), slug, color: cat.color, sort_order: (cats.data?.length ?? 0) + 1 } });
      toast.success("Category added");
      setCat({ name: "", color: "#10b981" });
      void cats.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function toggleCategory(c: GameCategory, is_active: boolean) {
    try {
      await apiFetch(`/api/categories/${c.id}`, { method: "PATCH", json: { is_active } });
      void cats.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Equipment & rates</CardTitle>{canManage && <Button size="sm" onClick={() => setEdit("new")}><Plus /> Add equipment</Button>}</CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Pricing</TableHead><TableHead>Min / increment</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {(board.data?.equipment ?? []).map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.name}<div className="text-xs text-muted-foreground">{e.equipment_type}</div></TableCell>
                  <TableCell>{e.category?.name}</TableCell>
                  <TableCell>{describeRate(e)}</TableCell>
                  <TableCell className="text-xs">{e.minimum_duration} min / {e.billing_increment} min · {e.rounding_policy}</TableCell>
                  <TableCell><StatusBadge status={e.status} /></TableCell>
                  <TableCell className="text-right">{canManage && <Button size="icon" variant="ghost" onClick={() => setEdit(e)}><Pencil /></Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-3 text-xs text-muted-foreground">To take equipment out of service, use its menu on the Live Floor (Maintenance / Disable).</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Game categories</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {(cats.data ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
              <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.color }} /><span className="text-sm font-medium">{c.name}</span><span className="text-xs text-muted-foreground">{c.slug}</span></div>
              <Switch checked={c.is_active} disabled={!canManage} onCheckedChange={(v) => toggleCategory(c, v)} />
            </div>
          ))}
          {canManage && (
            <div className="flex gap-2">
              <Input placeholder="New category (e.g. Carrom)" value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} />
              <input type="color" className="h-10 w-12 rounded border bg-transparent" value={cat.color} onChange={(e) => setCat({ ...cat, color: e.target.value })} />
              <Button onClick={addCategory}>Add</Button>
            </div>
          )}
        </CardContent>
      </Card>
      <EquipmentDialog open={edit !== null} onClose={() => setEdit(null)} equipment={edit === "new" ? null : edit} categories={(cats.data ?? []).filter((c) => c.is_active)} onSaved={board.refresh} />
    </div>
  );
}
