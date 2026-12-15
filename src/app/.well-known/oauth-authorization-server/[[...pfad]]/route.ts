import { basisUrl, serverMetadaten } from "@/lib/oauth";

/** OAuth Authorization Server Metadata (RFC 8414) für den Claude-Connector. */
export function GET(req: Request) {
  return Response.json(serverMetadaten(basisUrl(req)), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
