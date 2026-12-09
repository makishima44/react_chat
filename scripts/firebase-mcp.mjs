import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

// Use the official client shipped with the pinned Firebase CLI. This is a
// terminal fallback for sessions where the installed plugin is not yet loaded.
const require = createRequire(import.meta.url);
const packagePath = require.resolve("firebase-tools/package.json");
const cliRequire = createRequire(packagePath);
const { Client } = cliRequire("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = cliRequire("@modelcontextprotocol/sdk/client/stdio.js");
const [action = "list", name, json = "{}"] = process.argv.slice(2);
const client = new Client({ name: "after-hours", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(dirname(packagePath), "lib/bin/firebase.js"), "mcp", "--dir", resolve(import.meta.dirname, ".."),
    "--only", "core,firestore,auth,functions,apphosting,remoteconfig,storage,database,developerknowledge"],
  stderr: "inherit",
});

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  if (action === "list") {
    console.log(JSON.stringify(tools.map((tool) => ({ name: tool.name, readOnly: tool.annotations?.readOnlyHint === true })), null, 2));
  } else {
    const tool = tools.find((entry) => entry.name === name);
    if (!tool) throw new Error(`Unknown Firebase MCP tool: ${name}`);
    if (action === "schema") console.log(JSON.stringify(tool, null, 2));
    else if (action === "call") {
      const result = await client.callTool({ name, arguments: JSON.parse(json) }, undefined, { timeout: 120000 });
      console.log(JSON.stringify(result, null, 2));
      if (result.isError) process.exitCode = 1;
    } else throw new Error("Usage: firebase:mcp -- list | schema <tool> | call <tool> '<JSON>'");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
