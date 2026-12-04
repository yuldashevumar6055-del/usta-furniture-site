// Builds the admin panel (apps/web/components/admin) as plain static files that the admin Worker serves itself.
// Page and API then share one address (…workers.dev), so the Cloudflare Access login cookie is first-party and
// also works in Safari on iPhone. Output: .cloudflare/admin-assets/admin/{index.html, admin.js, admin.css}
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBrand, readBrand } from "../apps/web/scripts/brand.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const outRoot = join(root, ".cloudflare/admin-assets");
const out = join(outRoot, "admin");

const brand = readBrand();
const problems = checkBrand(brand);
if (problems.length) { console.error(`apps/web/brand/brand.json:\n${problems.join("\n")}`); process.exit(1); }
// The palette comes from the same function the website uses (lib/brand.ts, TypeScript, so it is compiled in memory first).
const lib = await build({ entryPoints: [join(web, "lib/brand.ts")], bundle: true, write: false, format: "esm" });
const { brandCss } = await import(`data:text/javascript;base64,${Buffer.from(lib.outputFiles[0].contents).toString("base64")}`);
const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const entry = `
import { createRoot } from "react-dom/client";
import { AdminApp } from "@/components/admin/admin-app";
import "@/app/globals.css";
import "@/app/admin/admin.css";
createRoot(document.getElementById("root")).render(<AdminApp />);
`;

await build({
  stdin: { contents: entry, loader: "tsx", resolveDir: web, sourcefile: "admin-entry.tsx" },
  bundle: true,
  minify: true,
  format: "esm",
  target: ["es2020", "safari15"],
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  outfile: join(out, "admin.js"),
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_ADMIN_API_URL": '"same-origin"',
  },
  logLevel: "warning",
  logOverride: { "unsupported-directive": "silent" }, // "use client" means nothing outside Next.js
});

writeFileSync(join(out, "index.html"), `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${brand.colors.site.ink}">
<meta name="robots" content="noindex, nofollow">
<title>${html(brand.logo)} — boshqaruv</title>
<style>${brandCss()}</style>
<link rel="icon" href="/admin/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/admin/admin.css">
</head>
<body>
<div id="root"></div>
<script type="module" src="/admin/admin.js"></script>
</body>
</html>
`);
copyFileSync(join(web, "brand/icon.svg"), join(out, "icon.svg"));
// The bare address of the admin Worker opens the panel.
writeFileSync(join(outRoot, "index.html"), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/admin/"><a href="/admin/">/admin/</a>\n');
console.log("Admin panel built:", out);
