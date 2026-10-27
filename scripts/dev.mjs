import { spawn } from "node:child_process";
const children = [
  spawn(process.execPath, ["server/index.mjs"], { stdio: "inherit" }),
  spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173"],
    { stdio: "inherit" },
  ),
];
let closing = false;
function stop() {
  if (closing) return;
  closing = true;
  children.forEach((c) => c.kill("SIGTERM"));
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
children.forEach((c) =>
  c.on("exit", (code) => {
    stop();
    process.exitCode = code || 0;
  }),
);
