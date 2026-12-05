// Starts the app on Windows / IIS hosting (SmarterASP.NET and others).
//
// IIS (HttpPlatformHandler, see web.config) starts "node server.js" and gives the port
// in process.env.PORT. We start Next programmatically with the build's settings, which
// also works when a host passes a named pipe instead of a port number (iisnode).
// Test on your PC: set PORT=3000 and run "node server.js" inside deploy-iis.
//
// Copied into deploy-iis/ by scripts/pack-iis.mjs (with the build's settings).
const http = require("http");
const path = require("path");

if (Number(process.versions.node.split(".")[0]) < 20) {
  console.error(`This app needs Node.js 20 or newer; the server runs ${process.version}. Ask the host to switch the site to Node 22.`);
  process.exit(1);
}

process.env.NODE_ENV = "production";
process.chdir(__dirname);

// The build's settings, taken from Next's generated standalone server.js by pack-iis.mjs.
const nextConfig = require("./next-config.json");
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);

const next = require("next");
const app = next({ dev: false, dir: path.join(__dirname), conf: nextConfig });
const handle = app.getRequestHandler();
const port = process.env.PORT || 3000;

app
  .prepare()
  .then(() => {
    http.createServer((req, res) => handle(req, res)).listen(port, () => console.log(`Care Booking ready on ${port} (Node ${process.version})`));
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
