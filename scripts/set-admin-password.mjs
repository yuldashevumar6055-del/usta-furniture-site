// Sets (or changes) the shared admin password. Run it yourself in PowerShell, in the project folder:
//
//   npm run admin:password
//
// The password is typed hidden, twice. Only its PBKDF2 hash goes to Cloudflare (Worker secret ADMIN_PASSWORD_HASH of
// usta-admin); the password itself is not saved anywhere. Changing it logs out every phone and computer at once.
// Needs `npx wrangler login` once on this computer.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MIN = 10;
const ITERATIONS = 10_000; // same as DEFAULT_ITERATIONS in apps/api/src/auth/password.ts (Workers Free CPU limit)
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const config = join(root, ".cloudflare/wrangler.admin.jsonc");
if (!existsSync(config)) { console.error("Missing .cloudflare/wrangler.admin.jsonc — run: npm run cf:config -- --d1 <database_id>"); process.exit(1); }
if (!process.stdin.isTTY) { console.error("Run this in a terminal window (PowerShell), so the password can be typed hidden."); process.exit(1); }

function ask(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin; let value = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", onData); process.stdout.write("\n"); resolve(value); return; }
        if (ch === "\u0003") { process.stdout.write("\n"); process.exit(130); }
        if (ch === "\u007f" || ch === "\b") { if (value) { value = [...value].slice(0, -1).join(""); process.stdout.write("\b \b"); } continue; }
        value += ch; process.stdout.write("*");
      }
    };
    stdin.on("data", onData);
  });
}

console.log("Yangi parol / Новый пароль (kamida / минимум " + MIN + " belgi / символов):");
const first = await ask("> ");
if ([...first].length < MIN) { console.error(`Parol juda qisqa / Пароль слишком короткий (минимум ${MIN}).`); process.exit(1); }
const second = await ask("Qayta kiriting / Повторите: ");
if (first !== second) { console.error("Parollar mos kelmadi / Пароли не совпали."); process.exit(1); }

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", enc.encode(first), "PBKDF2", false, ["deriveBits"]);
const hash = hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256));
const value = `pbkdf2-sha256:${ITERATIONS}:${hex(salt)}:${hash}`;

console.log("Cloudflare'ga yuborilmoqda / Отправляю в Cloudflare…");
// One fixed command line (no user input in it); the hash goes through stdin, never through the command line.
const r = spawnSync(`npx wrangler secret put ADMIN_PASSWORD_HASH -c "${config}"`, { cwd: root, input: value, stdio: ["pipe", "inherit", "inherit"], shell: true });
if (r.status !== 0) { console.error("Xatolik / Ошибка: пароль не сохранён."); process.exit(1); }
console.log("Tayyor / Готово: пароль сохранён. Все старые входы отменены.");
