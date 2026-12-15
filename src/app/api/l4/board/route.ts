import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { requireStudent } from "@/lib/api";
import { classSettings, getDb } from "@/lib/db";
import { perspectiveTags } from "@/lib/logic";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

/** 교사가 공개한 경우에만, 제출한 조가 다른 조의 설명문을 읽는다. */
async function handleGET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const db = await getDb();
  if (!classSettings(db, s.cls).boardPublished) return jsonError("아직 게시판이 공개되지 않았습니다.", 403);
  const posts = db.pairs
    .filter((p) => p.cls === s.cls)
    .map((p) => {
      const l4 = db.l4[p.id];
      if (!l4?.submittedAt || !l4.finalText) return null;
      return { pairId: p.id, text: l4.finalText, tags: perspectiveTags(l4, db.factors), mine: p.id === s.pair };
    })
    .filter(Boolean);
  return NextResponse.json({ posts });
}

export const GET = withErrors(handleGET);
