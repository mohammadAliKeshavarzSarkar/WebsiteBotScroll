import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const checkout = git("rev-parse", "--show-toplevel");
const sharedCheckout = resolve(git("rev-parse", "--path-format=absolute", "--git-common-dir"), "..");
const envFile = [resolve(checkout, ".env"), resolve(sharedCheckout, ".env")].find(existsSync);
if (!envFile) throw new Error("Create a .env file in this checkout or the main checkout before running pnpm dev:local.");
process.loadEnvFile(envFile);

const env = { ...process.env, PORT: process.env.PORT || "3001", SOURCE_REVISION: git("rev-parse", "HEAD") };
const child = process.platform === "win32"
  ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/c", "pnpm dev"], { cwd: checkout, env, stdio: "inherit" })
  : spawn("pnpm", ["dev"], { cwd: checkout, env, stdio: "inherit" });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code, signal) => { process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1); });
