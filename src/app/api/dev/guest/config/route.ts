import { NextResponse } from "next/server";
import { isLocalDevGuestRequest } from "@/lib/dev-guest/config";

export function GET(request: Request) {
  return NextResponse.json({ enabled: isLocalDevGuestRequest(request.url) });
}
