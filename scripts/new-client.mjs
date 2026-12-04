// Prepares a clean copy of the project for another workshop, next to this folder:
//
//   npm run client:new -- --id artmebel --name "ART MEBEL"
//
// The copy is made from what is committed in git, so this workshop's contacts (.env.local), Cloudflare settings and local
// data never get into it. It starts with the neutral texts of brand/template.json, without this workshop's photos and with
// its own new git history. Nothing is published. Messages are in Russian because the seller of the site reads them.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBrand } from "../apps/web/scripts/brand.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const stop = (text) => { console.error(text); process.exit(1); };

const id = arg("id"), name = arg("name")?.trim();
if (!id || !name) stop('Пример: npm run client:new -- --id artmebel --name "ART MEBEL"');
if (name.length > 20) stop("Название должно быть не длиннее 20 символов.");
const brand = JSON.parse(readFileSync(join(root, "apps/web/brand/template.json"), "utf8"));
Object.assign(brand, { id, logo: name, name: { uz: name, ru: name, en: name, ar: name } });
const problems = checkBrand(brand);
if (problems.length) stop(problems.join("\n"));
const target = resolve(arg("to") ?? join(root, "..", `${id}-site`));
if (existsSync(target)) stop(`Папка уже есть, ничего не изменено: ${target}`);

const git = (cwd, ...args) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
if (git(root, "status", "--porcelain", "--untracked-files=no").trim()) console.log("Внимание: незакоммиченные правки в копию не попадут.");
git(root, "clone", "--quiet", "--no-hardlinks", root, target);
// Only inside the folder created a moment ago: the old history and this workshop's photos.
rmSync(join(target, ".git"), { recursive: true, force: true });
rmSync(join(target, "apps/web/public/images/projects"), { recursive: true, force: true });

writeFileSync(join(target, "apps/web/brand/brand.json"), JSON.stringify(brand, null, 2) + "\n");
const letter = [...name][0].toUpperCase().replace(/[&<>]/g, "");
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="${brand.colors.home.night}"/>
  <text x="32" y="46" font-family="Georgia, serif" font-size="42" text-anchor="middle" fill="${brand.colors.home.brass}">${letter}</text>
</svg>
`;
for (const f of ["brand/icon.svg", "app/icon.svg"]) writeFileSync(join(target, "apps/web", f), icon);

git(target, "init", "--quiet", "--initial-branch=main");
// The author's name may be set only in this project's git settings, so the copy gets the same one.
for (const key of ["user.name", "user.email"]) {
  try { git(target, "config", key, git(root, "config", key).trim()); } catch { /* not set anywhere: reported below */ }
}
git(target, "add", "--all");
try { git(target, "commit", "--quiet", "-m", `Site for ${name}`); }
catch { console.log("Первый коммит не создан (проверьте имя и e-mail в настройках git). Файлы на месте."); }

console.log(`Готово: ${target}

Дальше, по порядку:
  cd "${target}"
  npm install
  npm --prefix apps/web install
  npm run web:dev          (посмотреть сайт)

Запуск в интернете: docs/NEW-CLIENT.md. Название, контакты, цвета и тексты мастерская потом меняет сама в админке.`);
