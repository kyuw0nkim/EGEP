import { NextResponse } from "next/server";
import { requireTeacher } from "@/lib/api";
import { aiMode } from "@/lib/ai";
import { countEvents, getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireTeacher();
  if (denied) return denied;
  const { events: _events, ...rest } = await getDb();
  return NextResponse.json({ ...rest, eventCount: await countEvents(), aiMode: aiMode() });
}
