import { NextResponse, type NextRequest } from "next/server";
import { forwardedHeaders } from "@/lib/forwarded";

export function proxy(request: NextRequest) {
  return NextResponse.next({ request: { headers: forwardedHeaders(request.headers, process.env.PROXY_SECRET) } });
}

export const config = { matcher: "/api/v1/:path*" };
