import { createFileRoute } from "@tanstack/react-router";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, www-authenticate",
  "access-control-max-age": "86400",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function rpcError(status: number, message: string, extra: Record<string, string> = {}): Response {
  return withCors(
    new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }), {
      status,
      headers: { "content-type": "application/json", ...extra },
    }),
  );
}

// Streamable HTTP MCP endpoint, stateless: each POST builds a server bound to the
// authenticated caller. The bearer is checked before any MCP message is read.
export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async () => rpcError(405, "This server is stateless: send JSON-RPC over POST.", { allow: "POST, OPTIONS" }),
      DELETE: async () => rpcError(405, "This server is stateless: there is no session to delete.", { allow: "POST, OPTIONS" }),
      POST: async ({ request }) => {
        const { authenticate } = await import("@/lib/twiggy/auth.server");
        let profile;
        try {
          profile = await authenticate(request);
        } catch {
          return rpcError(500, "Internal server error");
        }
        if (!profile) {
          return rpcError(401, "Unauthorized: send Authorization: Bearer <token>.", { "www-authenticate": 'Bearer realm="twiggy-mcp"' });
        }
        const [{ buildMcpServer }, { WebStandardStreamableHTTPServerTransport }] = await Promise.all([
          import("@/lib/mcp/server.server"),
          import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"),
        ]);
        const server = buildMcpServer({ userId: profile.user_id });
        const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
        try {
          await server.connect(transport);
          return withCors(await transport.handleRequest(request));
        } catch (error) {
          console.error("[mcp] transport error", error);
          return rpcError(500, "Internal server error");
        }
      },
    },
  },
});
