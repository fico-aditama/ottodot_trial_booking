// GET /api/roster?classId=...
// Returns the confirmed roster for a trial class (admin/teacher view).
import { NextRequest, NextResponse } from "next/server";
import { getRoster } from "@/lib/booking";

export async function GET(req: NextRequest) {
  const classId = req.nextUrl.searchParams.get("classId");
  if (!classId) {
    return NextResponse.json({ error: "classId is required" }, { status: 400 });
  }
  try {
    const roster = await getRoster(classId);
    return NextResponse.json({ classId, count: roster.length, roster });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unknown error" },
      { status: 500 }
    );
  }
}
