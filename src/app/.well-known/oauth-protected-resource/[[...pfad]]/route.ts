import { basisUrl, schutzMetadaten } from "@/lib/oauth";

/** OAuth Protected Resource Metadata (RFC 9728) für den MCP-Server, auch unter /.well-known/oauth-protected-resource/api/mcp. */
export function GET(req: Request) {
  return Response.json(schutzMetadaten(basisUrl(req)), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
