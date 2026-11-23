#!/usr/bin/env node
/**
 * Bootstrap the first OWNER account (run once after migrations).
 *
 *   npm run create-owner -- owner@club.com "StrongPassword!" "Owner Name"
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the
 * environment or .env.local. Public sign-up should stay disabled in Supabase;
 * every other login is created by the owner from the Staff screen.
 */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const [email, password, fullName = "Owner"] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run create-owner -- <email> <password> ["Full Name"]');
  process.exit(1);
}
if (password.length < 8) {
  console.error("Password must be at least 8 characters");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (e.g. in .env.local)");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
let userId;
const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
if (error) {
  // Already exists → look it up and promote it
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;
  const existing = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!existing) {
    console.error("Could not create user:", error.message);
    process.exit(1);
  }
  userId = existing.id;
  console.log("User already exists — promoting to owner.");
} else {
  userId = data.user.id;
}
const { error: profErr } = await admin.from("profiles").upsert({ id: userId, email, full_name: fullName, role: "owner", is_active: true });
if (profErr) {
  console.error("Could not update profile:", profErr.message);
  process.exit(1);
}
console.log(`Owner ready: ${email}`);
