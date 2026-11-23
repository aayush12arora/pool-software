"use client";
import { useApi } from "@/hooks/use-api";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, LoadingState } from "@/components/common/states";
import { ClubSettingsForm } from "@/components/settings/club-settings-form";
import { EquipmentSettings } from "@/components/settings/equipment-settings";
import type { ClubSettings } from "@/types/db";

export default function SettingsPage() {
  const { data, error, loading, refresh } = useApi<ClubSettings & { can_manage: boolean }>("/api/settings");
  if (loading && !data) return <LoadingState />;
  if (error || !data) return <ErrorState message={error ?? "Unable to load settings"} onRetry={refresh} />;
  return (
    <>
      <PageHeader title="Settings" description="Club profile, equipment rates, billing, payments and receipts." />
      <Tabs defaultValue="club">
        <TabsList>
          <TabsTrigger value="club">Club</TabsTrigger>
          <TabsTrigger value="equipment">Equipment & rates</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="receipts">Receipts</TabsTrigger>
        </TabsList>
        {(["club", "billing", "payments", "receipts"] as const).map((s) => (
          <TabsContent key={s} value={s}><ClubSettingsForm section={s} settings={data} canManage={data.can_manage} onSaved={refresh} /></TabsContent>
        ))}
        <TabsContent value="equipment"><EquipmentSettings canManage={data.can_manage} /></TabsContent>
      </Tabs>
    </>
  );
}
