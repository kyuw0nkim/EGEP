import { NextResponse } from "next/server";
import { requireTeacher } from "@/lib/api";
import { aiMode } from "@/lib/ai";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireTeacher();
  if (denied) return denied;
  const { events, ...rest } = getDb();
  return NextResponse.json({ ...rest, eventCount: events.length, aiMode: aiMode() });
}
