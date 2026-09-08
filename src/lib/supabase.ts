// Supabase clients. The service client is used server-side to call the
// confirm_booking() RPC, where the real invariants live.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function publicClient() {
  return createClient(url, anon);
}

// server-only: bypasses RLS to run the booking RPC in one transaction
export function serviceClient() {
  return createClient(url, service, {
    auth: { persistSession: false },
  });
}
