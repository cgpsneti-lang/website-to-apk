const express = require("express");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const app = express();
app.use(express.json({ limit: "20kb" }));
const PORT = process.env.PORT || 10000;
let building = false;

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Website to APK</title>
<style>
:root{color-scheme:dark;font-family:Inter,system-ui,Arial}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at top,#19375a 0,#0b1220 48%,#080d16 100%);color:#eef5ff;display:grid;place-items:center;padding:22px}
main{width:min(100%,520px);background:#111d2dcc;border:1px solid #30445f;border-radius:24px;padding:28px;box-shadow:0 24px 80px #0008}h1{margin:0 0 8px;font-size:28px}p{color:#aebed3;line-height:1.55}.tag{color:#72e2c0;font-size:12px;font-weight:800;letter-spacing:2px;text-transform:uppercase}
label{display:block;margin:18px 0 8px;font-weight:650;font-size:14px}input{width:100%;padding:14px 15px;border-radius:12px;border:1px solid #3b506d;background:#0b1422;color:white;font:inherit;outline:none}input:focus{border-color:#6ee7c4;box-shadow:0 0 0 3px #6ee7c422}button{width:100%;margin-top:22px;padding:15px;border:0;border-radius:12px;background:linear-gradient(100deg,#54dfc0,#69aaff);color:#071321;font-size:16px;font-weight:800;cursor:pointer}button:disabled{opacity:.55;cursor:wait}#status{margin-top:18px;white-space:pre-wrap;font-size:14px;color:#d5e3f4}.hint{font-size:12px;color:#8498b2;margin-top:14px}.spinner{display:inline-block;width:13px;height:13px;border:2px solid #8295aa;border-top-color:#68e3c2;border-radius:50%;animation:spin .8s linear infinite;vertical-align:-2px;margin-right:8px}@keyframes spin{to{transform:rotate(360deg)}}
</style></head><body><main><div class="tag">Lime tools · Android</div><h1>Website to APK</h1><p>Turn a website into an installable Android app. Enter its HTTPS address and choose the app name.</p>
<form id="form"><label for="url">Website URL</label><input id="url" type="url" placeholder="https://example.com" required>
<label for="name">App name</label><input id="name" maxlength="30" placeholder="My Website App" required>
<button id="submit" type="submit">Build APK</button></form><div id="status" role="status"></div><div class="hint">The website must be publicly accessible over HTTPS. This creates a basic WebView wrapper APK; it does not publish the app to Google Play.</div></main>
<script>
const form=document.querySelector('#form'),button=document.querySelector('#submit'),status=document.querySelector('#status');
form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;button.textContent='Building…';status.innerHTML='<span class="spinner"></span>Preparing Android project. This can take several minutes.';
try{const res=await fetch('/api/build',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:document.querySelector('#url').value,name:document.querySelector('#name').value})});
if(!res.ok){const data=await res.json().catch(()=>({error:'Build failed'}));throw new Error(data.error||'Build failed');}
const blob=await res.blob(),a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download='website-app.apk';a.click();URL.revokeObjectURL(u);status.textContent='APK created. Check your downloads.';}
catch(err){status.textContent='Could not build APK: '+err.message;}finally{button.disabled=false;button.textContent='Build APK';}});
</script></body></html>`;

app.get("/", (_req, res) => res.type("html").send(page));
app.get("/healthz", (_req, res) => res.json({ ok: true, building }));

function validHttpsUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return false;
  if (host === "[::1]" || host.includes(":")) return false;
  return true;
}
function run(command, args, cwd, timeoutMs = 12 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", d => { out = (out + d.toString()).slice(-12000); });
    child.stderr.on("data", d => { err = (err + d.toString()).slice(-12000); });
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Build timed out. Try again later.")); }, timeoutMs);
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error((err || out || "Build command failed").slice(-2500))); });
  });
}
app.post("/api/build", async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const name = String(req.body?.name || "").trim();
  if (!validHttpsUrl(url)) return res.status(400).json({ error: "Enter a valid public HTTPS website URL." });
  if (!name || name.length > 30) return res.status(400).json({ error: "App name must be 1–30 characters." });
  if (building) return res.status(429).json({ error: "Another APK is being built. Please wait and try again." });
  building = true;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-apk-"));
  try {
    const packageId = "app.websitewrapper." + crypto.randomBytes(4).toString("hex");
    fs.mkdirSync(path.join(dir, "www"));
    fs.writeFileSync(path.join(dir, "www", "index.html"), "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>Loading app…</body></html>");
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "generated-site-app", version: "1.0.0", private: true }));
    fs.writeFileSync(path.join(dir, "capacitor.config.json"), JSON.stringify({
      appId: packageId, appName: name, webDir: "www",
      server: { url, cleartext: false, androidScheme: "https" },
      android: { allowMixedContent: false }
    }, null, 2));
    await run("npm", ["install", "--no-audit", "--no-fund", "@capacitor/core@^6", "@capacitor/cli@^6", "@capacitor/android@^6"], dir);
    await run("npx", ["cap", "add", "android"], dir);
    await run("./gradlew", ["assembleDebug"], path.join(dir, "android"), 12 * 60 * 1000);
    const apk = path.join(dir, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    if (!fs.existsSync(apk)) throw new Error("Build finished but APK file was not found.");
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="website-app.apk"');
    res.sendFile(apk);
  } catch (e) {
    console.error("APK build error:", e);
    if (!res.headersSent) res.status(500).json({ error: e.message || "APK build failed." });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    building = false;
  }
});
app.listen(PORT, "0.0.0.0", () => console.log("Website to APK listening on " + PORT));
