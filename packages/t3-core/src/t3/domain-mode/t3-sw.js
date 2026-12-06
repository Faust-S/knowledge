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
// A receipt is only retention metadata. ACTIVE_MARKER remains the sole
// authority for autonomous mode, including old installations and opt-out.
const RETENTION_MARKER = "/_iwxa/t3-domain-snapshot-retention";
async function enabledVersion() {
  const cache = await caches.open(MODE_CACHE);
  const marker = await cache.match(ACTIVE_MARKER);
  if (!marker) return null;
  const value = await marker.text();
  if (/^[a-f0-9]{64}$/.test(value)) return value;
  // Existing T3 installations wrote "on". The next explicit install
  // migrates the marker without invalidating an otherwise usable snapshot.
  if (value === "on") return "";
  return null;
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
async function snapshotComplete(cache, metadata) {
  const keys = new Set((await cache.keys()).map(req => new URL(req.url).pathname));
  return metadata.files.every(file => keys.has(file.path));
}
async function installed(refresh = false) {
  // Opt-out survives Service Worker termination, browser restart and tabs.
  // Cached assets alone must NEVER silently reactivate autonomous mode.
  const version = await enabledVersion();
  if (version === null) { current = null; return null; }
  // Explicit status, update and model admission must observe evicted entries.
  // Ordinary fetches reuse the in-memory index; do not scan all keys per asset.
  if (!refresh && current && (!version || current.manifest.version === version)) return current;
  current = null;
  // The explicitly installed version is authoritative. Never select an old
  // or unrelated snapshot by SHA lexical order after a cold SW restart.
  const names = version ? [PREFIX + version] :
    (await caches.keys()).filter(x => x.startsWith(PREFIX)).reverse();
  for (const name of names) {
    const cache = await caches.open(name);
    const entry = await cache.match(MARKER);
    if (!entry) continue;
    try {
      const metadata = validate(await entry.json());
      if (name !== PREFIX + metadata.version) continue;
      current = {name, files: new Set(metadata.files.map(x => x.path)), manifest: metadata,
        complete: await snapshotComplete(cache, metadata)};
      return current;
    } catch { /* Ignore incomplete snapshots. */ }
  }
  return null;
}
const versionId = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const snapshotName = name => name.startsWith(PREFIX) && versionId(name.slice(PREFIX.length));
async function retentionReceipt() {
  const cache = await caches.open(MODE_CACHE);
  const entry = await cache.match(RETENTION_MARKER);
  if (!entry) return null;
  let value;
  try { value = await entry.json(); } catch { return null; }
  return value && versionId(value.active) &&
    (value.previous === null || (versionId(value.previous) && value.previous !== value.active))
    ? value : null;
}
async function completeSnapshotName(name) {
  if (!snapshotName(name) || !(await caches.keys()).includes(name)) return false;
  const cache = await caches.open(name);
  const marker = await cache.match(MARKER);
  if (!marker) return false;
  try {
    const metadata = validate(await marker.json());
    return name === PREFIX + metadata.version && await snapshotComplete(cache, metadata);
  } catch { return false; }
}
async function captureRetention() {
  try {
    const prior = await installed(true);
    const names = (await caches.keys()).filter(snapshotName);
    const completeNames = [];
    for (const name of names) {
      const cache = await caches.open(name);
      if (await cache.match(MARKER)) completeNames.push(name);
    }
    return {prior, receipt:await retentionReceipt(), names, completeNames};
  } catch { return null; } // A bookkeeping failure must not prevent installation.
}
async function retainInstalledSnapshots(version, context) {
  if (!context || await enabledVersion() !== version) return;
  const {prior, receipt, names, completeNames} = context;
  const priorVersion = prior?.manifest.version;
  let previous;
  if (prior?.complete && priorVersion !== version) previous = priorVersion;
  else if (receipt && priorVersion && receipt.active === priorVersion)
    previous = receipt.active === version || priorVersion && !prior.complete
      ? receipt.previous : receipt.active;
  else if (names.every(name => name === PREFIX + version)) previous = null;
  // A legacy reinstall may have no trustworthy predecessor. Do not choose
  // one by SHA or discard old snapshots; the next distinct update establishes it.
  if (previous === undefined || previous === version) return;
  if (previous !== null && !await completeSnapshotName(PREFIX + previous)) return;
  if (await enabledVersion() !== version) return;
  const mode = await caches.open(MODE_CACHE);
  await mode.put(RETENTION_MARKER, new Response(JSON.stringify({active:version,previous}), {
    headers:{"content-type":"application/json"}
  }));
  // Only complete, correctly named snapshots present before this explicit
  // install are eligible. Never delete models, other caches or unfinished work.
  for (const name of completeNames) {
    if (name === PREFIX + version || name === PREFIX + previous) continue;
    if (!await completeSnapshotName(name)) continue;
    const actual = await retentionReceipt();
    if (await enabledVersion() !== version || actual?.active !== version ||
        actual.previous !== previous) return;
    await caches.delete(name);
  }
}
async function installSnapshot(port, expectedVersion = null) {
  // An ACK may be lost when the requesting tab closes. It is not the
  // commit point and must not undo or interrupt a verified installation.
  const notify = message => { try { port.postMessage(message); } catch {} };
  if (installRunning) {
    notify({type: "FAILED", message: "T3_DOMAIN_INSTALL_BUSY"});
    return;
  }
  installRunning = true;
  let pending = null;
  try {
    const retention = await captureRetention();
    // The worker fetches its own same-origin manifest; the page cannot
    // supply arbitrary cache URLs or impersonate another domain.
    const result = await fetch(MANIFEST_PATH, {cache: "no-store", credentials: "same-origin"});
    if (!result.ok) throw new Error("T3_DOMAIN_MANIFEST_UNAVAILABLE");
    const manifest = validate(await result.json());
    if (expectedVersion !== null && manifest.version !== expectedVersion) {
      throw new Error("T3_DOMAIN_VERSION_CHANGED_RECONFIRM");
    }
    const name = PREFIX + manifest.version;
    const cache = await caches.open(name);
    // A complete identical snapshot is immutable; never overwrite its
    // files while attempting to reinstall it.
    const complete = await cache.match(MARKER);
    if (complete) {
      try {
        const old = validate(await complete.json());
        if (old.version === manifest.version && await snapshotComplete(cache, old)) {
          const next = {name, files: new Set(old.files.map(x => x.path)), manifest: old,
            complete: true};
          await setEnabled(true, old.version);
          current = next;
          try { await retainInstalledSnapshots(old.version, retention); } catch {}
          notify({type: "READY", version: old.version, files: old.files.length});
          return;
        }
      } catch { throw Error("T3_DOMAIN_SNAPSHOT_CONFLICT"); }
    }
    pending = name;
    let count = 0;
    for (const file of manifest.files) {
      const url = new URL(file.path, self.location.origin);
      if (url.origin !== self.location.origin) throw new Error("T3_DOMAIN_CROSS_ORIGIN_FORBIDDEN");
      const from = new URL(file.source || file.path, self.location.origin).href;
      const response = file.source
        ? await cache.match(from) : await fetch(from, {cache: "reload", credentials: "same-origin"});
      if (!response || !response.ok || response.type === "opaque") {
        throw new Error("T3_DOMAIN_FETCH_FAILED:" + file.path);
      }
      const bytes = await response.clone().arrayBuffer();
      if (bytes.byteLength !== file.bytes ||
          hex(await crypto.subtle.digest("SHA-256", bytes)) !== file.sha256) {
        throw new Error("T3_DOMAIN_INTEGRITY_MISMATCH:" + file.path);
      }
      await cache.put(url.href, response.clone());
      count++;
      if (count % 8 === 0 || count === manifest.files.length) {
        notify({type: "PROGRESS", done: count, total: manifest.files.length});
      }
    }
    // Only this marker makes the cache eligible for cache-only fetches.
    await cache.put(MARKER, new Response(JSON.stringify(manifest), {
      headers: {"content-type": "application/json"}
    }));
    // The durable active marker is the commit point, not memory or the ACK.
    const next = {name, files: new Set(manifest.files.map(x => x.path)), manifest,
      complete: true};
    await setEnabled(true, manifest.version);
    current = next;
    pending = null;
    // Cleanup is best effort after commit. A failure cannot roll back or
    // report a successful installation as failed.
    try { await retainInstalledSnapshots(manifest.version, retention); } catch {}
    notify({type: "READY", version: manifest.version, files: count});
  } catch (error) {
    if (pending) {
      try {
        const active = await enabledVersion();
        if (active !== "" && pending !== PREFIX + active) await caches.delete(pending);
      } catch {} // If authority cannot be read, do not delete a possibly active cache.
    }
    notify({type: "FAILED", message: String(error?.message || error)});
  } finally {
    installRunning = false;
  }
}
async function checkUpdate(port) {
  try {
    const state = await installed(true);
    if (!state) throw new Error("T3_DOMAIN_NOT_INSTALLED");
    // The only permitted automatic network request is NONE. This fetch runs
    // exclusively after the user asks to check the same-origin release.
    const response = await fetch(MANIFEST_PATH, {cache: "no-store", credentials: "same-origin"});
    if (!response.ok) throw new Error("T3_DOMAIN_UPDATE_CHECK_UNAVAILABLE");
    const manifest = validate(await response.json());
    const available = manifest.version !== state.manifest.version || state.complete !== true;
    port.postMessage({type: "UPDATE_STATUS", available,
      version: manifest.version, currentVersion: state.manifest.version,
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
      version: state?.manifest.version ?? null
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
      // Serialize mode changes from different tabs in this worker. A busy
      // opt-out is reported, never acknowledged then silently overwritten.
      if (installRunning) {
        port.postMessage({type:"FAILED",message:"T3_DOMAIN_INSTALL_BUSY"});
        return;
      }
      installRunning = true;
      try {
        await setEnabled(false);
        current = null;
        await setModelLease(null);
        port.postMessage({type: "DISABLED"});
      } catch (error) {
        port.postMessage({type: "FAILED", message: String(error?.message || error)});
      } finally { installRunning = false; }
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
      return (await modelFetchAllowed(request,url)) ? fetch(request) : responseError();
    }
    // Queries are not used as cache keys. They cannot cause network egress.
    const path = url.pathname;
    if (!snapshot.files.has(path)) return responseError();
    const cache = await caches.open(snapshot.name);
    return await cache.match(new URL(path, self.location.origin).href) || responseError();
  })());
});
