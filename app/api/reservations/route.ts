import { apiHandler, parseBody } from "@/lib/api/handler";
import { reservationSchema } from "@/lib/validations";
import { createReservation, listReservations } from "@/services/reservation.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler({ permission: "reservations.manage" }, async ({ req }) =>
  listReservations({ includePast: new URL(req.url).searchParams.get("past") === "true" }));
export const POST = apiHandler({ permission: "reservations.manage" }, async ({ req, auth }) =>
  createReservation(await parseBody(req, reservationSchema), auth.userId));
