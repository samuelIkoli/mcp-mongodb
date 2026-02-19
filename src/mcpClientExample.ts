import { spawn } from "child_process";

/**
 * Minimal example of invoking the MongoDB MCP server via stdio and calling the `listDatabases` tool.
 * This is not used by the app; run it with: `npm run build && node dist/mcpClientExample.js`.
 */

type JsonRpc = { jsonrpc: "2.0"; id?: number; method?: string; params?: any; result?: any; error?: any };

const connectionString =
  process.env.DB_URI?.includes("<db_password>")
    ? process.env.DB_URI?.replace("<db_password>", encodeURIComponent(process.env.DB_PASSWORD ?? ""))
    : process.env.DB_URI;

if (!connectionString) {
  throw new Error("DB_URI is required to run the MCP client example.");
}

const child = spawn("npx", ["-y", "mongodb-mcp-server@latest", "--readOnly"], {
  env: {
    ...process.env,
    MDB_MCP_CONNECTION_STRING: connectionString,
  },
  stdio: ["pipe", "pipe", "inherit"],
});

child.stdout.setEncoding("utf8");

let seq = 1;
const send = (msg: JsonRpc) => {
  child.stdin.write(JSON.stringify(msg) + "\n");
};

child.stdout.on("data", (data: string) => {
  for (const line of data.split("\n").filter(Boolean)) {
    try {
      const msg = JSON.parse(line);
      if (msg.method === "window/logMessage") {
        // ignore server logs
        return;
      }
      console.log("<<", msg);
    } catch (e) {
      console.error("Failed to parse:", line);
    }
  }
});

// Basic MCP initialize + listDatabases tool call
send({
  jsonrpc: "2.0",
  id: seq++,
  method: "initialize",
  params: {
    capabilities: {},
    clientInfo: { name: "local-demo", version: "0.1.0" },
  },
});

setTimeout(() => {
  send({
    jsonrpc: "2.0",
    id: seq++,
    method: "tools/call",
    params: { name: "listDatabases", arguments: {} },
  });
}, 500);

setTimeout(() => {
  child.kill();
}, 5000);
