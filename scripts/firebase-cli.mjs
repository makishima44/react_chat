import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, delimiter } from "node:path";

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve("firebase-tools/package.json")), "lib/bin/firebase.js");
const env = { ...process.env };

// A newly installed user JAVA_HOME is visible after restarting a terminal.
// Also resolve it here so this launcher works in already running Codex sessions.
if (!env.JAVA_HOME && process.platform === "win32") {
  env.JAVA_HOME = execFileSync("powershell.exe", [
    "-NoProfile", "-Command", "[Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')",
  ], { encoding: "utf8", windowsHide: true }).trim();
}
const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
env[pathKey] = [dirname(process.execPath), ...(env.JAVA_HOME ? [join(env.JAVA_HOME, "bin")] : []), env[pathKey] ?? ""].join(delimiter);

const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], { stdio: "inherit", env, windowsHide: true });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
