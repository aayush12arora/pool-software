import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { listAuditLogs } from "@/services/audit.service";
import { getSettings } from "@/services/settings.service";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/services/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

export default async function AuditPage() {
  const auth = await getAuthContext();
  if (!auth || !can(auth.role, "audit.view")) redirect("/dashboard");
  const [logs, settings, profiles] = await Promise.all([listAuditLogs({ limit: 300 }), getSettings(), db().from("profiles").select("id, full_name, email")]);
  const names = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email]));
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of sensitive actions (last 300)." />
      <Card><CardContent className="pt-4">
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Entity</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
          <TableBody>
            {(logs ?? []).map((l) => (
              <TableRow key={l.id}>
                <TableCell className="whitespace-nowrap">{formatLocal(l.created_at, settings.timezone, "dd MMM, hh:mm:ss a")}</TableCell>
                <TableCell>{l.actor_id ? names.get(l.actor_id) ?? "—" : "System / gateway"}</TableCell>
                <TableCell className="font-mono text-xs">{l.action}</TableCell>
                <TableCell className="text-xs">{l.entity_type}</TableCell>
                <TableCell className="max-w-md truncate font-mono text-xs text-muted-foreground">{JSON.stringify(l.details)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>
    </>
  );
}
