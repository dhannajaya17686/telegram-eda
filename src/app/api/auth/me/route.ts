import { connection, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { user: null },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { user },
    { headers: { "Cache-Control": "no-store" } }
  );
}
