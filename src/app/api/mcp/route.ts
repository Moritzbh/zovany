import { pruefeBearer } from "@/lib/api-schluessel";
import { basisUrl } from "@/lib/oauth";
import { MCP_ANLEITUNG, mcpTools, rufeTool } from "@/services/matrix-mcp";

export const maxDuration = 60;

/**
 * CLAUDE-CONNECTOR · MCP-Server (Streamable HTTP, zustandslos, Antworten als JSON).
 * Anmeldung per OAuth (siehe src/lib/oauth.ts); ohne gültiges Token 401 mit Verweis auf die Metadaten, damit Claude
 * den Login startet. Methoden: initialize, ping, tools/list, tools/call; Benachrichtigungen werden mit 202 quittiert.
 */
const VERSIONEN = ["2025-06-18", "2025-03-26", "2024-11-05"];

interface RpcNachricht {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function nichtAngemeldet(req: Request): Response {
  const meta = `${basisUrl(req)}/.well-known/oauth-protected-resource`;
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Anmeldung bei Zovany nötig" } },
    { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${meta}", scope="creative-matrix"` } },
  );
}

async function beantworte(agencyId: string, n: RpcNachricht): Promise<object | null> {
  if (n.id === undefined || n.id === null) return null; // Benachrichtigung
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: n.id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: n.id, error: { code, message } });
  switch (n.method) {
    case "initialize": {
      const gewuenscht = typeof n.params?.protocolVersion === "string" ? n.params.protocolVersion : VERSIONEN[0];
      return ok({
        protocolVersion: VERSIONEN.includes(gewuenscht) ? gewuenscht : VERSIONEN[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "zovany", title: "Zovany", version: "1.0.0" },
        instructions: MCP_ANLEITUNG,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: mcpTools() });
    case "tools/call": {
      const name = typeof n.params?.name === "string" ? n.params.name : "";
      const args = n.params?.arguments && typeof n.params.arguments === "object" ? (n.params.arguments as Record<string, unknown>) : {};
      if (!mcpTools().some((t) => t.name === name)) return err(-32602, `Unbekanntes Werkzeug ${name}`);
      return ok(await rufeTool(agencyId, name, args));
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return err(-32601, `Methode nicht unterstützt: ${n.method}`);
  }
}

export async function POST(req: Request) {
  const b = await pruefeBearer(req, "creative-matrix");
  if (b.art !== "ok") return nichtAngemeldet(req);
  const body = (await req.json().catch(() => undefined)) as RpcNachricht | RpcNachricht[] | undefined;
  if (!body || typeof body !== "object") return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Kein gültiges JSON" } }, { status: 400 });
  const liste = Array.isArray(body) ? body : [body];
  const antworten = (await Promise.all(liste.map((n) => beantworte(b.agencyId, n)))).filter((x): x is object => x !== null);
  if (!antworten.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? antworten : antworten[0], { headers: { "Cache-Control": "no-store" } });
}

/** Kein Server-Sent-Events-Kanal: zustandsloser Server. */
export async function GET(req: Request) {
  const b = await pruefeBearer(req, "creative-matrix");
  if (b.art !== "ok") return nichtAngemeldet(req);
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
