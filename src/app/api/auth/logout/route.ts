import { NextResponse } from "next/server";
import { clearCookies } from "@/lib/auth";
import { withErrors } from "@/lib/route";

async function handlePOST() {
  const res = NextResponse.json({ ok: true });
  clearCookies(res);
  return res;
}

export const POST = withErrors(handlePOST);
