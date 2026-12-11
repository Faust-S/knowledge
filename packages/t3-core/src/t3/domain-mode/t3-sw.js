// IWXA T3 - domain-wide browser offline mode. One first-party origin,
// no second Kernel/Store; public site resources only, not user data/model weights.
const SCHEMA = "iwxa.t3.domain-offline/1";
const PREFIX = "iwxa-t3-domain-snapshot:";
const MARKER = "/_iwxa/t3-domain-snapshot";
const MANIFEST_PATH = "/t3-offline-manifest.json";
const RELEASE_ORIGIN = /* IWXA_RELEASE_ORIGIN */ null;
function permittedOrigin(origin) {
  try {
    const url = new URL(origin);
    // A development/test copy can run on a real local loopback origin.
    return origin === RELEASE_ORIGIN || (url.protocol === "http:" &&
      ["localhost","127.0.0.1","[::1]"].includes(url.hostname));
  } catch {return false;}
}

const MODE_CACHE = "iwxa-t3-domain-mode-v1";
const ACTIVE_MARKER = "/_iwxa/t3-domain-mode-enabled";
async function enabledVersion() {
  try {
    const cache = await caches.open(MODE_CACHE);
    const marker = await cache.match(ACTIVE_MARKER);
    if (!marker) return null;
    const value = await marker.text();
    if (/^[a-f0-9]{64}$/.test(value)) return value;
    // Legacy consent can resolve an existing snapshot; corrupt consent is
    // NOT an opt-out and cannot select an arbitrary old version.
    return value === "on" ? "" : "unknown";
  } catch { return "unknown"; }
}
async function setEnabled(value, version) {
  const cache = await caches.open(MODE_CACHE);
  if (value) {
    if (typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version)) {
      throw Error("T3_DOMAIN_ACTIVE_VERSION_INVALID");
    }
    await cache.put(ACTIVE_MARKER, new Response(version));
  } else await cache.delete(ACTIVE_MARKER);
}
let current = null;
let installRunning = false;

// An explicit, short-lived WebLLM installation exception for the already
// selected model. Normal autonomous browsing and model inference remain
// cache-only; the original WebLLM cache owns the downloaded files.
const MODEL_LEASE_MARKER = "/_iwxa/t3-model-install-lease";
const MODEL_INSTALL_MS = 60 * 60 * 1000; // Explicit, time-limited consent for one chosen model.
// Replaced at build time from the single original T3 model catalog.
// Unmaterialized worker denies every model installation (fail closed).
const PINNED_MODEL_INSTALL_SOURCES = Object.freeze(/* IWXA_MODEL_INSTALL_SOURCES */ []);
let leaseStarting = false;
async function modelLease() {
  const cache = await caches.open(MODE_CACHE);
  const saved = await cache.match(MODEL_LEASE_MARKER);
  if (!saved) return null;
  let lease;
  try { lease = await saved.json(); } catch { /* Corrupt lease is never an authority. */ }
  if (!lease || typeof lease.owner !== "string" ||
      typeof lease.token !== "string" ||
      !PINNED_MODEL_INSTALL_SOURCES.some(source=>
        lease.modelPath===new URL(source.model).pathname &&
        lease.wasm===source.wasm) ||
      !Number.isSafeInteger(lease.deadline) || Date.now() >= lease.deadline) {
    await cache.delete(MODEL_LEASE_MARKER);
    return null;
  }
  // A model install can span many Service Worker lifetimes. Retain its
  // explicit short-lived consent only while the original window still exists.
  if (typeof self.clients?.get === "function") {
    const owner = await self.clients.get(lease.owner);
    if (!owner || owner.type !== "window" ||
        new URL(owner.url).origin !== self.location.origin) {
      await cache.delete(MODEL_LEASE_MARKER);
      return null;
    }
  }
  return lease;
}
async function setModelLease(lease) {
  const cache = await caches.open(MODE_CACHE);
  if (lease) {
    await cache.put(MODEL_LEASE_MARKER, new Response(JSON.stringify(lease), {
      headers: {"content-type":"application/json"}
    }));
  } else await cache.delete(MODEL_LEASE_MARKER);
}
function modelInstallSources(data) {
  let model, wasm;
  try {
    model = new URL(data?.model_url);
    wasm = new URL(data?.wasm_url);
  } catch { throw Error("T3_MODEL_INSTALL_SOURCE_INVALID"); }
  // Exact approved pair, not two independently whitelisted origins. The
  // selected model cannot substitute another model's library or URLs.
  if (!PINNED_MODEL_INSTALL_SOURCES.some(source=>
    model.href===source.model && wasm.href===source.wasm))
    throw Error("T3_MODEL_INSTALL_SOURCE_INVALID");
  return {modelPath:model.pathname,wasm:wasm.href};
}
async function modelFetchAllowed(request, url) {
  const modelInstall = await modelLease();
  if (!modelInstall) return false;
  if (request.method !== "GET" || url.username || url.password || url.hash ||
      (url.search && url.search !== "?download=true")) return false;
  if (url.href === modelInstall.wasm) return true;
  // WebLLM normalizes a base repo to resolve/main, but respects an
  // explicitly specified /resolve/<commit>/ base. The lease still derives
  // this exact path only from an approved catalog pair.
  const path = modelInstall.modelPath.replace(/\/$/,"");
  const prefix = /\/resolve\/[a-f0-9]{40}$/.test(path) ?
    path + "/" : path + "/resolve/main/";
  if (url.origin !== "https://huggingface.co" || !url.pathname.startsWith(prefix)) {
    return false;
  }
  // WebLLM 0.2.87 loads a known set of model files. Do NOT allow an
  // arbitrary suffix here: the path itself could otherwise carry private
  // Workspace data to a remote server during an approved installation.
  const file = url.pathname.slice(prefix.length);
  return /^(?:mlc-chat-config\.json|tokenizer\.(?:json|model)|tokenizer_config\.json|vocab\.json|merges\.txt|(?:tensor|ndarray)-cache(?:-b16)?\.json|params_shard_[0-9]{1,5}\.bin)$/.test(file);
}
async function beginModelInstall(event, port) {
  if (leaseStarting) {
    port.postMessage({type:"FAILED",message:"T3_MODEL_INSTALL_BUSY"});
    return;
  }
  leaseStarting = true;
  try {
    const state = await installed(true);
    if (!state?.complete) throw Error("T3_MODEL_INSTALL_AUTONOMY_REQUIRED");
    if (event.source?.type !== "window" || !event.source.id ||
        new URL(event.source.url).origin !== self.location.origin) {
      throw Error("T3_MODEL_INSTALL_WINDOW_REQUIRED");
    }
    if (await modelLease()) throw Error("T3_MODEL_INSTALL_BUSY");
    const sources = modelInstallSources(event.data);
    const token = crypto.randomUUID();
    await setModelLease({...sources,token,owner:event.source.id,
      deadline:Date.now() + MODEL_INSTALL_MS});
    port.postMessage({type:"MODEL_INSTALL_ALLOWED",token});
  } catch (error) {
    port.postMessage({type:"FAILED",message:String(error?.message || error)});
  } finally { leaseStarting = false; }
}
async function endModelInstall(event, port) {
  const lease = await modelLease();
  if (!lease || event.source?.id !== lease.owner ||
      event.data?.token !== lease.token) {
    port.postMessage({type:"FAILED",message:"T3_MODEL_INSTALL_TOKEN_INVALID"});
    return;
  }
  await setModelLease(null);
  port.postMessage({type:"MODEL_INSTALL_ENDED"});
}

function responseError() {
  return new Response("T3 autonomous mode: this resource is not installed on this device.", {
    status: 503, statusText: "T3 offline resource unavailable",
    headers: {"content-type": "text/plain; charset=utf-8"}
  });
}

function recoveryPage() {
  // The normal UI can be part of the lost snapshot. Provide a static,
  // self-contained, network-silent emergency page via the existing Worker.
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Восстановление автономной версии IWXA</title><main>
<h1>Автономная версия повреждена или неполна</h1>
<p>Автономный режим сохранён. Для восстановления требуется подключение к интернету и ваше согласие. Пользовательские данные не удаляются.</p>
<button id="repair">Проверить доступность восстановления</button>
<p role="status" id="status"></p></main>
<script>
const button=document.getElementById("repair"), status=document.getElementById("status");
function ask(type,extra={}){return new Promise((resolve,reject)=>{
 const worker=navigator.serviceWorker.controller;
 if(!worker){reject(Error("Worker unavailable"));return;}
 const channel=new MessageChannel();
 const timeout=setTimeout(()=>{channel.port1.close();reject(Error("Timeout"));},type==="T3_INSTALL"?1800000:60000);
 channel.port1.onmessage=({data})=>{
  if(data?.type==="PROGRESS"){status.textContent="Восстановление: "+data.done+" / "+data.total;return;}
  clearTimeout(timeout);channel.port1.close();resolve(data);
 };
 worker.postMessage({type,...extra},[channel.port2]);
});}
button.onclick=async()=>{button.disabled=true;try{
 const update=await ask("T3_CHECK_UPDATE");
 if(update?.type!=="UPDATE_STATUS"||!/^[a-f0-9]{64}$/.test(update.version)||
    !Number.isSafeInteger(update.files)||update.files<4||
    !Number.isSafeInteger(update.totalBytes)||update.totalBytes<1)throw Error("Unavailable");
 if(!confirm("Восстановить автономную версию? Будут проверены "+update.files+" файлов (до "+(update.totalBytes/1048576).toFixed(1)+" МБ)."))return;
 const result=await ask("T3_INSTALL",{expectedVersion:update.version});
 if(result?.type!=="READY"||result.version!==update.version||result.files!==update.files)throw Error("Not verified");
 location.reload();
 }catch{status.textContent="Восстановление не завершено. Автономный режим сохранён. Попробуйте снова.";}
 finally{button.disabled=false;}
};
</script></html>`,{status:503,headers:{"content-type":"text/html; charset=utf-8",
    "cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), x => x.toString(16).padStart(2, "0")).join("");
}
function validate(manifest) {
  if (!manifest || manifest.schema !== SCHEMA || typeof manifest.version !== "string" ||
      !/^[a-f0-9]{64}$/.test(manifest.version) ||
      !Array.isArray(manifest.files) || manifest.files.length < 4 ||
      manifest.files.length > 50000 || manifest.complete_static_tree !== true) {
    throw new Error("T3_DOMAIN_MANIFEST_INVALID");
  }
  if (manifest.domain_origin !== RELEASE_ORIGIN || !permittedOrigin(self.location.origin)) {
    throw new Error("T3_DOMAIN_RELEASE_ORIGIN_MISMATCH");
  }
  const seen = new Set();
  for (const file of manifest.files) {
    if (!file || typeof file.path !== "string" ||
        !file.path.startsWith("/") || file.path.includes("?") || file.path.includes("#") ||
        file.path.includes("\\") || file.path.includes("//") ||
        file.path.split("/").includes("..") ||
        !/^[a-f0-9]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 ||
        seen.has(file.path) ||
        (file.source !== undefined &&
          (typeof file.source !== "string" || !file.source.startsWith("/") ||
           file.source.includes("..") || file.source.includes("//")))) {
      throw new Error("T3_DOMAIN_FILE_INVALID");
    }
    seen.add(file.path);
  }
  for (const file of manifest.files) {
    if (file.source && (!seen.has(file.source) || file.source === file.path)) {
      throw new Error("T3_DOMAIN_FILE_SOURCE_UNKNOWN");
    }
  }
  for (const required of ["/", "/workspace/", "/_iwxa/domain.json",
      "/t3-domain-mode.mjs", "/t3-sw.js"]) {
    if (!seen.has(required)) throw new Error("T3_DOMAIN_REQUIRED_ASSET_MISSING");
  }
  return manifest;
}
// The version is the build's exact ordered file-record digest, not merely
// a version label supplied by a mutable CacheStorage response.
async function verifiedManifest(manifest) {
  const m = validate(manifest);
  const records = m.files.map(x => [x.path,x.source||"",x.sha256,x.bytes].join("\0")).join("\n");
  const digest = hex(await crypto.subtle.digest("SHA-256",await new Response(records).arrayBuffer()));
  if (digest !== m.version) throw Error("T3_DOMAIN_MANIFEST_DIGEST_MISMATCH");
  return m;
}
async function verifiedResponse(response, file) {
  if (!response || !response.ok || response.type === "opaque") return false;
  try {
    const bytes = await response.clone().arrayBuffer();
    return bytes.byteLength === file.bytes &&
      hex(await crypto.subtle.digest("SHA-256",bytes)) === file.sha256;
  } catch { return false; }
}
async function snapshotComplete(cache, metadata) {
  try {
    // Bounded batches avoid holding an entire large domain in memory.
    for (let i=0; i<metadata.files.length; i+=8) {
      const checks = await Promise.all(metadata.files.slice(i,i+8).map(async file =>
        verifiedResponse(await cache.match(new URL(file.path,self.location.origin).href),file)));
      if (checks.some(ok=>!ok)) return false;
    }
    return true;
  } catch { return false; }
}
async function installed(verify = false) {
  // A copied cache on an unlicensed HTTPS origin is never active.
  if (!permittedOrigin(self.location.origin)) { current = null; return null; }
  const version = await enabledVersion();
  if (version === null) { current = null; return null; }
  const degraded = {name:null,version:/^[a-f0-9]{64}$/.test(version)?version:null,
    files:new Map(),manifest:null,complete:false};
  // The durable consent and physical availability are independent.
  try {
    const existing = await caches.keys();
    const names = version === "" ? existing.filter(x=>x.startsWith(PREFIX)).reverse() :
      version === "unknown" ? [] : [PREFIX+version].filter(x=>existing.includes(x));
    for (const name of names) {
      const cache = await caches.open(name);
      const entry = await cache.match(MARKER);
      if (!entry) continue;
      try {
        const marker = await entry.text();
        const metadata = current?.name===name && current.marker===marker
          ? current.manifest : await verifiedManifest(JSON.parse(marker));
        if (name !== PREFIX+metadata.version) continue;
        current = {name,marker,version:metadata.version,manifest:metadata,
          files:new Map(metadata.files.map(x=>[x.path,x]))};
        return {...current,complete:verify ? await snapshotComplete(cache,metadata) : false};
      } catch { /* a damaged marker is not network permission */ }
    }
  } catch { /* unavailable cache is not network permission */ }
  current = null;
  return degraded;
}
async function pruneSnapshots(active,previous) {
  // Only prune our exact snapshot namespace after a verified update, never
  // user/model stores. Defer when multiple windows may still use an old page.
  if (!/^[a-f0-9]{64}$/.test(previous||"") || previous===active ||
      typeof self.clients?.matchAll!=="function") return;
  try {
    const windows = await self.clients.matchAll({type:"window",includeUncontrolled:true});
    if (windows.length>1) return;
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && /^[a-f0-9]{64}$/.test(name.slice(PREFIX.length)) &&
          name!==PREFIX+active && name!==PREFIX+previous) await caches.delete(name);
    }
  } catch { /* cleanup is best effort and cannot invalidate a READY receipt */ }
}
async function installSnapshot(port, expectedVersion = null) {
  if (installRunning) {
    port.postMessage({type:"FAILED",message:"T3_DOMAIN_INSTALL_BUSY"});
    return;
  }
  installRunning = true;
  let pending = null;
  try {
    const previous = await enabledVersion();
    // Only the explicit install/update message permits a same-origin download.
    const result = await fetch(MANIFEST_PATH,{cache:"no-store",credentials:"same-origin"});
    if (!result.ok) throw Error("T3_DOMAIN_MANIFEST_UNAVAILABLE");
    const manifest = await verifiedManifest(await result.json());
    if (expectedVersion !== null && manifest.version !== expectedVersion)
      throw Error("T3_DOMAIN_VERSION_CHANGED_RECONFIRM");
    const name = PREFIX+manifest.version;
    const names = await caches.keys();
    // A failed same-version repair must never delete the active snapshot.
    if (!names.includes(name) && previous!==manifest.version) pending = name;
    const cache = await caches.open(name);
    let count = 0;
    for (const file of manifest.files) {
      const url = new URL(file.path,self.location.origin);
      if (url.origin!==self.location.origin) throw Error("T3_DOMAIN_CROSS_ORIGIN_FORBIDDEN");
      // Keep intact entries, including during a retry of a damaged snapshot.
      // Write only bytes individually verified against the exact manifest.
      if (!await verifiedResponse(await cache.match(url.href),file)) {
        const from = new URL(file.source||file.path,self.location.origin).href;
        let response = file.source ? await cache.match(from) : null;
        if (!await verifiedResponse(response,file))
          response = await fetch(from,{cache:"reload",credentials:"same-origin"});
        if (!response || !response.ok || response.type==="opaque")
          throw Error("T3_DOMAIN_FETCH_FAILED:"+file.path);
        if (!await verifiedResponse(response,file))
          throw Error("T3_DOMAIN_INTEGRITY_MISMATCH:"+file.path);
        await cache.put(url.href,response.clone());
      }
      count++;
      if (count%8===0 || count===manifest.files.length)
        port.postMessage({type:"PROGRESS",done:count,total:manifest.files.length});
    }
    if (!await snapshotComplete(cache,manifest)) throw Error("T3_DOMAIN_SNAPSHOT_READBACK_FAILED");
    const marker = JSON.stringify(manifest);
    await cache.put(MARKER,new Response(marker,{headers:{"content-type":"application/json"}}));
    await setEnabled(true,manifest.version);
    pending = null;
    current = null;
    await pruneSnapshots(manifest.version,previous);
    port.postMessage({type:"READY",version:manifest.version,files:count});
  } catch (error) {
    if (pending) {
      try { if (await enabledVersion()!==pending.slice(PREFIX.length)) await caches.delete(pending); }
      catch { /* retain the original failure */ }
    }
    port.postMessage({type:"FAILED",message:String(error?.message||error)});
  } finally { installRunning = false; }
}
async function checkUpdate(port) {
  try {
    const state = await installed(true);
    if (!state) throw new Error("T3_DOMAIN_NOT_INSTALLED");
    // The only permitted automatic network request is NONE. This fetch runs
    // exclusively after the user asks to check the same-origin release.
    const response = await fetch(MANIFEST_PATH, {cache: "no-store", credentials: "same-origin"});
    if (!response.ok) throw new Error("T3_DOMAIN_UPDATE_CHECK_UNAVAILABLE");
    const manifest = await verifiedManifest(await response.json());
    const available = manifest.version !== state.version || state.complete !== true;
    port.postMessage({type: "UPDATE_STATUS", available,
      version: manifest.version, currentVersion: state.version,
      files: manifest.files.length, totalBytes: manifest.total_bytes});
  } catch (error) {
    port.postMessage({type: "FAILED", message: String(error?.message || error)});
  }
}
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("message", event => {
  if (event.data?.type === "T3_INSTALL") {
    const port = event.ports?.[0];
    if (!port) return;
    event.waitUntil(installSnapshot(port, event.data?.expectedVersion ?? null));
  } else if (event.data?.type === "T3_CHECK_UPDATE") {
    const port = event.ports?.[0];
    if (port) event.waitUntil(checkUpdate(port));
  } else if (event.data?.type === "T3_STATUS") {
    const port = event.ports?.[0];
    if (port) event.waitUntil(installed(true).then(state => port.postMessage({
      type: "STATUS", active: !!state, complete: state?.complete === true,
      version: state?.version ?? null
    })));
  } else if (event.data?.type === "T3_PAGES") {
    const port = event.ports?.[0];
    if (port) event.waitUntil(installed().then(state => {
      const allowed = state?.files || new Set();
      const pages = Array.isArray(state?.manifest?.pages)
        ? state.manifest.pages.filter(x => typeof x?.path === "string" &&
          typeof x?.title === "string" && allowed.has(x.path)).slice(0,3000)
        : [];
      port.postMessage({type: "PAGES", pages});
    }));
  } else if (event.data?.type === "T3_MODEL_INSTALL_BEGIN") {
    const port = event.ports?.[0];
    if (port) event.waitUntil(beginModelInstall(event,port));
  } else if (event.data?.type === "T3_MODEL_INSTALL_END") {
    const port = event.ports?.[0];
    if (port) event.waitUntil(endModelInstall(event,port));
  } else if (event.data?.type === "T3_DISABLE") {
    const port = event.ports?.[0];
    if (port) event.waitUntil((async () => {
      try {
        if (installRunning) throw Error("T3_DOMAIN_INSTALL_BUSY");
        await setEnabled(false);
        current = null;
        await setModelLease(null);
        port.postMessage({type: "DISABLED"});
      } catch (error) {
        port.postMessage({type: "FAILED", message: String(error?.message || error)});
      }
    })());
  }
});
// The only additional offline transport is the already running Agent on
// this device. Its own exact-Origin grant and secret authorize each call.
// No generic localhost proxy, remote fallback or Agent session cookie.
function agentModelFetchAllowed(request,url) {
  return request.method==="POST"&&request.mode==="cors"&&request.credentials==="omit"&&
    request.redirect==="error"&&url.protocol==="http:"&&url.hostname==="127.0.0.1"&&
    !url.username&&!url.password&&!url.search&&!url.hash&&
    (url.pathname==="/api/t3-local-model/status"||url.pathname==="/api/t3-local-model/invoke")&&
    request.headers.get("Content-Type")==="application/json"&&
    /^[A-Za-z0-9_-]{43}$/.test(request.headers.get("X-IWXA-Model-Token")||"");
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (!["http:", "https:"].includes(url.protocol)) return;
  // Let the original document perform this exact local request. A worker-side
  // fetch cannot show the first Local Network Access permission prompt.
  if (agentModelFetchAllowed(request,url)) return;
  event.respondWith((async () => {
    const snapshot = await installed();
    if (!snapshot) return fetch(request); // No opt-in => normal domain site.
    if (url.origin !== self.location.origin || request.method !== "GET") {
      // Permission lasts only during a separately confirmed WebLLM install,
      // and only for its exact model repo and pinned upstream WASM library.
      // It never permits a general remote fallback.
      return snapshot.manifest && (await modelFetchAllowed(request,url)) ? fetch(request) : responseError();
    }
    // Queries are not used as cache keys. They cannot cause network egress.
    const path = url.pathname;
    const file = snapshot.files.get(path);
    if (!snapshot.name || !file) return !snapshot.manifest && request.mode==="navigate"
      ? recoveryPage() : responseError();
    try {
      const cache = await caches.open(snapshot.name);
      const response = await cache.match(new URL(path,self.location.origin).href);
      if (await verifiedResponse(response,file)) return response;
    } catch { /* fail closed */ }
    return request.mode==="navigate" ? recoveryPage() : responseError();
  })());
});
