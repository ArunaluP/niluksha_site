// Build for Windows / IIS hosting (SmarterASP.NET etc.) and pack it into deploy-iis/.
//
//   npm run build:iis
//
// 1. next build with output "standalone" (only the files the app needs, ~2,000 files)
// 2. copies the build, the static files, iis/server.js and iis/web.config into deploy-iis/
// 3. leaves out the image optimiser (sharp, ~45 MB), which this app doesn't use
//
// Upload the CONTENTS of deploy-iis/ to the site's root folder by FTP, then add
// .env.local there (see deploy-iis/.env.local.example). Build on the same kind of
// machine as the server (Windows) so any native files match.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const out = join(root, "deploy-iis");
const standalone = join(root, ".next", "standalone");

console.log("1/3  Building (standalone)…");
rmSync(join(root, ".next"), { recursive: true, force: true });
execSync("npx next build", { stdio: "inherit", env: { ...process.env, NEXT_OUTPUT: "standalone" } });
if (!existsSync(join(standalone, "server.js"))) {
  console.error("The standalone build was not created (.next/standalone/server.js is missing).");
  process.exit(1);
}

console.log("2/3  Packing deploy-iis/ …");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(standalone, out, { recursive: true });
cpSync(join(root, ".next", "static"), join(out, ".next", "static"), { recursive: true });
if (existsSync(join(root, "public"))) cpSync(join(root, "public"), join(out, "public"), { recursive: true });

// Next's settings from its generated server.js → next-config.json for our IIS server.js
const generated = readFileSync(join(out, "server.js"), "utf8");
const match = generated.match(/const nextConfig = (\{.*\})\n/);
if (!match) {
  console.error("Could not read the settings from .next/standalone/server.js (Next.js changed its format?).");
  process.exit(1);
}
writeFileSync(join(out, "next-config.json"), match[1]);
cpSync(join(root, "iis", "server.js"), join(out, "server.js"));
cpSync(join(root, "iis", "web.config"), join(out, "web.config"));

// Folder for the Node log (web.config: stdoutLogFile=".\logs\node")
mkdirSync(join(out, "logs"), { recursive: true });
writeFileSync(join(out, "logs", "README.txt"), "Node.js logs of the app (node_*.log). Hidden from the web by web.config.\r\n");

// The image optimiser isn't used (no next/image), so skip its large native files.
for (const dir of ["sharp", "@img"]) rmSync(join(out, "node_modules", dir), { recursive: true, force: true });

writeFileSync(
  join(out, ".env.local.example"),
  [
    "# Copy to .env.local in the site's root folder on the server and fill in.",
    "# MySQL on the host, e.g. mysql://dbuser:PASSWORD@mysql1234.site4now.net:3306/db_abcd_carelink",
    "# (special characters in the password must be URL-encoded: @ -> %40, # -> %23)",
    "DATABASE_URL=",
    "# 64 random characters: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    "SESSION_SECRET=",
    "# Google Drive export (optional)",
    "GOOGLE_CLIENT_ID=",
    "GOOGLE_CLIENT_SECRET=",
    "",
  ].join("\r\n"),
);

console.log("3/3  Done: upload the contents of deploy-iis\\ to the site's root folder, then add .env.local there.");
