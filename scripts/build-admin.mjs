// Builds the admin panel (apps/web/components/admin) as plain static files that the admin Worker serves itself.
// Page and API then share one address (…workers.dev), so the Cloudflare Access login cookie is first-party and
// also works in Safari on iPhone. Output: .cloudflare/admin-assets/admin/{index.html, admin.js, admin.css}
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const outRoot = join(root, ".cloudflare/admin-assets");
const out = join(outRoot, "admin");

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
<meta name="theme-color" content="#292720">
<meta name="robots" content="noindex, nofollow">
<title>USTA — boshqaruv</title>
<link rel="icon" href="/admin/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/admin/admin.css">
</head>
<body>
<div id="root"></div>
<script type="module" src="/admin/admin.js"></script>
</body>
</html>
`);
copyFileSync(join(web, "app/icon.svg"), join(out, "icon.svg"));
// The bare address of the admin Worker opens the panel.
writeFileSync(join(outRoot, "index.html"), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/admin/"><a href="/admin/">/admin/</a>\n');
console.log("Admin panel built:", out);
