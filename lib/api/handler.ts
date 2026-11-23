import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import { getAuthContext, type AuthContext } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/auth/permissions";
import { AppError, forbidden, unauthorized } from "./errors";
import { clientIp, rateLimit } from "./rate-limit";

export type ApiSuccess<T> = { success: true; data: T };
export type ApiFailure = { success: false; message: string; code?: string };

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiSuccess<T>>({ success: true, data }, init);
}

export function fail(message: string, status = 400, code?: string, headers?: HeadersInit) {
  return NextResponse.json<ApiFailure>({ success: false, message, code }, { status, headers });
}

export interface HandlerContext<P> {
  req: Request;
  params: P;
  auth: AuthContext;
  ip: string;
}

interface Options {
  permission?: Permission;
  rateLimit?: { limit: number; windowMs: number; key: string };
}

/**
 * Wraps a route handler with: authentication, permission check, rate
 * limiting, Zod/AppError/DB error mapping and the standard JSON envelope.
 */
export function apiHandler<P = Record<string, string>>(
  options: Options,
  fn: (ctx: HandlerContext<P>) => Promise<unknown>,
) {
  return async (req: Request, routeCtx: { params: Promise<P> }) => {
    const ip = clientIp(req);
    try {
      if (options.rateLimit) {
        const rl = rateLimit(`${options.rateLimit.key}:${ip}`, options.rateLimit.limit, options.rateLimit.windowMs);
        if (!rl.ok) return fail("Too many requests, please slow down", 429, "RATE_LIMITED", { "Retry-After": String(rl.retryAfter) });
      }
      const auth = await getAuthContext();
      if (!auth) throw unauthorized();
      if (options.permission && !can(auth.role, options.permission)) throw forbidden();
      const params = (routeCtx?.params ? await routeCtx.params : {}) as P;
      const data = await fn({ req, params, auth, ip });
      if (data instanceof Response) return data;
      return ok(data ?? null);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export function toErrorResponse(err: unknown) {
  if (err instanceof AppError) return fail(err.message, err.status, err.code);
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    const path = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    return fail(`${path}${issue?.message ?? "Invalid request"}`, 422, "VALIDATION");
  }
  console.error("[api] unexpected error", err);
  return fail("Something went wrong. Please try again.", 500, "INTERNAL");
}

export async function parseBody<T>(req: Request, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
  return schema.parse(json);
}

export function parseQuery<T>(req: Request, schema: ZodType<T, ZodTypeDef, unknown>): T {
  const url = new URL(req.url);
  return schema.parse(Object.fromEntries(url.searchParams.entries()));
}
