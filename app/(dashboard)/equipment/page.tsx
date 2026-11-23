import { PageHeader } from "@/components/layout/page-header";
import { EquipmentBoard } from "@/components/equipment/equipment-board";

export const metadata = { title: "Live Floor" };

export default function EquipmentPage() {
  return (
    <>
      <PageHeader title="Live floor" description="Start, monitor and end sessions on every table and machine. Updates in real time." />
      <EquipmentBoard />
    </>
  );
}
