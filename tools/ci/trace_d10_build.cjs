// Diagnostic-only child-process telemetry. Never emit command arguments,
// filenames from the checkout, environment values, or process output.
"use strict";
const cp = require("node:child_process");
const fs = require("node:fs");
const {syncBuiltinESMExports} = require("node:module");
const known = [
  ["MATERIALS_DIST", /(?:check:materials:dist|check-materials-dist\.mjs)(?![a-z0-9_-])/i],
  ["HOME_DIST", /(?:check:home:dist|check-home-dist\.mjs|check-home-static\.mjs)(?![a-z0-9_-])/i],
  ["GUIDE_DIST", /(?:check:(?:guide|guides|instructions)(?::dist)?|check-(?:guide|guides|instruction|instructions)-dist\.mjs)(?![a-z0-9_-])/i],
  ["UNIFIED_UX", /(?:check:unified-ux|check-unified-ux(?:-dist)?\.mjs)(?![a-z0-9_-])/i],
  ["SITEMAP", /(?:generate-sitemap\.ts|check:sitemap)(?![a-z0-9_-])/i],
  ["LINKS", /(?:check:links|check-links\.ts)(?![a-z0-9_-])/i],
  ["PRERENDER", /(?:scripts\/prerender\.ts|run prerender)(?![a-z0-9_-])/i],
  ["VITE", /(?:^|[ /])vite(?:\.js| build|$)/i],
  ["STATIC_BUILD", /(?:build:static)(?![a-z0-9_-])/i],
  ["ASSEMBLY", /(?:assemble-artbazy-t3-dist\.mjs|assemble:t3:dist)(?![a-z0-9_-])/i],
  ["RELEASE", /(?:release-artbazy-local\.mjs|build-artbazy-release\.mjs|build:release)(?![a-z0-9_-])/i],
  ["TYPECHECK", /(?:check:types|tsc)(?![a-z0-9_-])/i],
];
function classify(command, args) {
  const value = [command, ...(Array.isArray(args) ? args : [])].filter(x=>typeof x==="string").join(" ");
  return known.find(([,pattern])=>pattern.test(value))?.[0] || "OTHER";
}
const sink = process.env.D10_BUILD_TRACE_FILE;
function event(kind, label, state, code) {
  if (!sink) return;
  const numeric = Number.isInteger(code) && code>=0 && code<=255 ? code : 999;
  // Diagnostic failures must not change product build semantics.
  try { fs.appendFileSync(sink, [kind,label,state,numeric].join(":")+"\n", {mode:0o600}); } catch {}
}
if (sink) {
  for (const method of ["execFileSync","execSync","spawnSync"]) {
    const original = cp[method];
    cp[method] = function(command,...args) {
      const kind = method.toUpperCase(), label = classify(command,args[0]);
      event(kind,label,"START",0);
      try {
        const result = Reflect.apply(original,this,[command,...args]);
        const code = method==="spawnSync" ? result.status : 0;
        event(kind,label,code===0?"PASS":"FAIL",code);
        return result;
      } catch (err) {
        event(kind,label,"FAIL",err?.status);
        throw err;
      }
    };
  }
  for (const method of ["spawn","execFile","exec"]) {
    const original = cp[method];
    cp[method] = function(command,...args) {
      const kind=method.toUpperCase(),label=classify(command,args[0]);
      event(kind,label,"START",0);
      try {
        const child = Reflect.apply(original,this,[command,...args]);
        // No error listener: adding one would change unhandled-error behavior.
        child.once("exit",code=>event(kind,label,code===0?"PASS":"FAIL",code));
        return child;
      } catch(err) {
        event(kind,label,"FAIL",err?.status);
        throw err;
      }
    };
  }
  syncBuiltinESMExports();
}
module.exports={classify};
