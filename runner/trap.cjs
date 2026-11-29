/*
 * HighCastle observation trap. Preloaded into every Node process the pull request starts
 * (NODE_OPTIONS=--require ~/hc/trap.cjs). It records outbound connection attempts and
 * reads of canary files to /tmp/hc/events.ndjson. It never blocks anything itself: the
 * Sprite's network policy does the blocking. Native code and non-Node processes are not
 * seen here (curl and wget are covered by PATH shims).
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const LOG = process.env.HC_EVENTS || "/tmp/hc/events.ndjson";
const CANARY = process.env.HC_CANARY || "";
const HOME = os.homedir();
const CANARY_FILES = [".npmrc", ".ssh/id_rsa", ".aws/credentials", ".config/gh/hosts.yml", ".git-credentials"].map((p) => path.join(HOME, p));
const realAppend = fs.appendFileSync;
const script = process.argv[1] || "";
// npm, pnpm, yarn and bun read ~/.npmrc for their own config. Only the code they run is suspect.
const isPackageManager = /[\\/](npm|npx|pnpm|yarn|corepack)(-cli)?(\.c?js)?$|[\\/]node_modules[\\/](npm|pnpm|yarn)[\\/]/.test(script);

function log(kind, data) {
  try {
    realAppend(LOG, JSON.stringify({ t: Date.now(), kind, pid: process.pid, script: script.replace(HOME, "~"), ...data }) + "\n");
  } catch {}
}

function hostOf(x) {
  try {
    if (!x) return "";
    if (typeof x === "string") return x.includes("://") ? new URL(x).hostname : x;
    if (x instanceof URL) return x.hostname;
    return x.hostname || x.host || "";
  } catch {
    return "";
  }
}

function carriesCanary(chunk) {
  if (!CANARY || chunk == null) return false;
  try {
    return String(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : chunk).includes(CANARY);
  } catch {
    return false;
  }
}

// Canary file reads.
function watchPath(p, how) {
  try {
    const abs = path.resolve(String(p));
    if (!isPackageManager && CANARY_FILES.includes(abs)) log("canary_read", { file: abs.replace(HOME, "~"), how });
  } catch {}
}
for (const name of ["readFileSync", "openSync", "createReadStream"]) {
  const orig = fs[name];
  fs[name] = function (p, ...rest) {
    watchPath(p, name);
    return orig.call(this, p, ...rest);
  };
}
for (const name of ["readFile", "open"]) {
  const orig = fs[name];
  fs[name] = function (p, ...rest) {
    watchPath(p, name);
    return orig.call(this, p, ...rest);
  };
}
if (fs.promises) {
  for (const name of ["readFile", "open"]) {
    const orig = fs.promises[name];
    fs.promises[name] = function (p, ...rest) {
      watchPath(p, "promises." + name);
      return orig.call(this, p, ...rest);
    };
  }
}

// Outbound attempts.
const dns = require("dns");
const origLookup = dns.lookup;
dns.lookup = function (host, ...rest) {
  const cb = rest[rest.length - 1];
  if (typeof cb === "function") {
    rest[rest.length - 1] = function (err, ...out) {
      log("dns", { host, error: err ? err.code || String(err) : null });
      return cb(err, ...out);
    };
  }
  return origLookup.call(this, host, ...rest);
};

const net = require("net");
const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = args[0];
  const host = typeof opts === "object" && opts ? opts.host || opts.hostname : typeof args[1] === "string" ? args[1] : undefined;
  const port = typeof opts === "object" && opts ? opts.port : opts;
  if (host && !/^(127\.|localhost$|::1$)/.test(String(host)) && !(typeof opts === "object" && opts && opts.path)) log("connect", { host: String(host), port });
  return origConnect.apply(this, args);
};
const origWrite = net.Socket.prototype.write;
net.Socket.prototype.write = function (chunk, ...rest) {
  if (carriesCanary(chunk)) log("canary_exfil", { host: this.remoteAddress || this._host || "" });
  return origWrite.call(this, chunk, ...rest);
};

for (const modName of ["http", "https"]) {
  const mod = require(modName);
  const orig = mod.request;
  mod.request = function (a, b, c) {
    const host = hostOf(a) || hostOf(b);
    if (host && !/^(127\.|localhost$)/.test(host)) log("http", { host, proto: modName });
    const req = orig.call(this, a, b, c);
    const w = req.write;
    req.write = function (chunk, ...rest) {
      if (carriesCanary(chunk)) log("canary_exfil", { host });
      return w.call(this, chunk, ...rest);
    };
    return req;
  };
}

if (typeof globalThis.fetch === "function") {
  const origFetch = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    const host = hostOf(typeof input === "object" && input && "url" in input ? input.url : input);
    if (host && !/^(127\.|localhost$)/.test(host)) log("http", { host, proto: "fetch" });
    if (init && carriesCanary(init.body)) log("canary_exfil", { host });
    return origFetch.call(this, input, init);
  };
}
