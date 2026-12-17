"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// scripts/probe-all-history.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var os = __toESM(require("os"));
var import_playwright_core = require("playwright-core");
var base = path.join(os.homedir(), "AppData", "Roaming", "MultiPublish");
var logins = JSON.parse(fs.readFileSync(path.join(base, "data", "logins.json"), "utf-8"));
var todayUtc = Math.floor(Date.now() / 864e5) * 86400;
async function readLogin(login) {
  const profileDir = path.join(base, "profiles", login.profilePath ?? `${login.siteId}/${login.id}`);
  if (!fs.existsSync(profileDir)) {
    console.log(`${login.name}: profil fehlt`);
    return;
  }
  let context;
  try {
    context = await import_playwright_core.chromium.launchPersistentContext(profileDir, {
      channel: "chrome",
      headless: true,
      timeout: 15e3,
      args: ["--disable-blink-features=AutomationControlled", "--no-first-run"]
    });
  } catch (err) {
    console.log(`${login.name}: profil-start fehlgeschlagen: ${err instanceof Error ? err.message.slice(0, 80) : err}`);
    return;
  }
  try {
    const cookies = await context.cookies("https://www.crealitycloud.com");
    const cm = {};
    for (const c of cookies) cm[c.name] = c.value;
    if (!cm["model_token"]) {
      console.log(`${login.name}: kein model_token cookie`);
      return;
    }
    const page = context.pages()[0] ?? await context.newPage();
    const ua = await page.evaluate(() => navigator.userAgent).catch(() => "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36");
    const now = Math.floor(Date.now() / 1e3);
    const res = await fetch("https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History", {
      method: "POST",
      headers: {
        "__cxy_token_": cm["model_token"],
        "__cxy_uid_": cm["model_user_id"] ?? "",
        "__cxy_platform_": "2",
        "__cxy_app_id_": "cxy-gen2",
        "__cxy_app_ver_": "7.0.0",
        "__cxy_app_ch_": "1",
        "__cxy_duid_": cm["model_device_id"] ?? "",
        "__cxy_os_ver_": "Windows 11",
        "__cxy_requestid_": crypto.randomUUID(),
        "content-type": "application/json",
        "origin": "https://www.crealitycloud.com",
        "cookie": cookies.map((c) => `${c.name}=${c.value}`).join("; "),
        "user-agent": ua
      },
      body: JSON.stringify({ begin: now - 90 * 86400, end: now })
    });
    const json = await res.json();
    const first = json.result?.checkinDays?.[0]?.checkinDay ?? 0;
    const doneToday = first >= todayUtc;
    console.log(`${login.name}: msg=${json.msg} serie=${json.result?.continueDays ?? "?"} heute=${doneToday ? "JA erledigt" : "NEIN offen"} (erster eintrag ${first}, heute ${todayUtc})`);
  } catch (err) {
    console.log(`${login.name}: fehler: ${err instanceof Error ? err.message.slice(0, 100) : err}`);
  } finally {
    await context.close().catch(() => void 0);
  }
}
async function main() {
  const testLogins = logins.filter((l) => /^user\d+$/.test(l.name));
  console.log(`lese ${testLogins.length} test-logins (heute-mitternacht-utc: ${todayUtc})`);
  for (const login of testLogins) {
    await readLogin(login);
  }
  process.exit(0);
}
main().catch((err) => {
  console.error("FEHLER:", err?.message ?? err);
  process.exit(1);
});
