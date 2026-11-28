#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createInclusaoMcpServer } from "./server.js";

async function main(): Promise<void> {
  const server = createInclusaoMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const detail =
    error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(
    `[acolhia] Falha ao iniciar servidor MCP stdio: ${detail}\n`
  );
  process.exit(1);
});
