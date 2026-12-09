import { NextResponse } from "next/server";
import { clearCookies } from "@/lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  clearCookies(res);
  return res;
}
