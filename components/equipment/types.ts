import type { Equipment, GamingSession } from "@/types/db";

export type BoardSession = GamingSession & { fnb_total: number };
export type BoardEquipment = Equipment & {
  session: BoardSession | null;
  pending_invoice: { id: string; invoice_number: string; customer_name: string; total: number; balance_due: number; status: string } | null;
};
export interface BoardResponse {
  server_time: string;
  equipment: BoardEquipment[];
}
