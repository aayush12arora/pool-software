import { apiHandler, parseBody } from "@/lib/api/handler";
import { reservationUpdateSchema, uuid } from "@/lib/validations";
import { updateReservationStatus } from "@/services/reservation.service";

export const PATCH = apiHandler<{ id: string }>({ permission: "reservations.manage" }, async ({ req, params, auth }) => {
  const { status } = await parseBody(req, reservationUpdateSchema);
  return updateReservationStatus(uuid.parse(params.id), status, auth.userId);
});
