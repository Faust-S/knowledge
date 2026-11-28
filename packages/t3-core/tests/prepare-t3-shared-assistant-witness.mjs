// Compile only in a disposable stage; the output is not a public artifact.
import assert from "node:assert/strict";
import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync} from "node:fs";
import {resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "vite";
const core=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const source=resolve(process.argv[2]),stage=resolve(core,".t3-shared-assistant-witness");
assert.equal(existsSync(stage),false);
mkdirSync(join(stage,"domain-assistant"),{recursive:true});
mkdirSync(join(stage,"src"));
for(const name of ["main.mjs","field-policy.mjs","skill-runtime.mjs","device-policy.mjs"])
  cpSync(join(source,name),join(stage,"domain-assistant",name));
for(const name of ["engine.mjs","catalog.mjs","policy.mjs","storage.mjs","cache-readiness.mjs","domain-model-install.mjs","model-worker.mjs"])
  cpSync(join(core,"integration-sources/bli1",name),join(stage,"src",name));
writeFileSync(join(stage,"entry.mjs"),'import "./domain-assistant/main.mjs";');
await build({configFile:false,root:stage,base:"./",logLevel:"silent",
  build:{outDir:"dist",sourcemap:false,target:"esnext",rollupOptions:{
    input:join(stage,"entry.mjs"),output:{entryFileNames:"assistant.js"}
  }}});
assert.ok(readFileSync(join(stage,"dist","assistant.js")).includes("iwxa-t3-assistant"));
console.log("T3_04_ORIGINAL_ASSISTANT_COMPILED_PASS");
