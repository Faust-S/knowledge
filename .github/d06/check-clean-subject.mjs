// Safe metadata only. Never emit private file names, contents, or diffs.
import {execFileSync} from "node:child_process";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
try {
  if(git("rev-parse","HEAD").trim()!==process.env.SITE ||
    git("rev-parse","HEAD^{tree}").trim()!==process.env.SITE_TREE) throw Error("identity");
  const paths=git("ls-files","-z").split("\0").filter(Boolean).sort();
  const changed=new Set([
    ...git("diff","--name-only","-z","--no-renames","HEAD","--").split("\0"),
    ...git("diff","--cached","--name-only","-z","--no-renames","HEAD","--").split("\0"),
  ].filter(Boolean));
  const extra=git("ls-files","--others","--exclude-standard","-z").split("\0").filter(Boolean);
  console.log("D06_SUBJECT_TRACKED_CHANGES="+changed.size);
  console.log("D06_SUBJECT_UNTRACKED_COUNT="+extra.length);
  for(const path of changed)console.log("D06_SUBJECT_CHANGED_ORDINAL="+(paths.indexOf(path)+1));
  if(changed.size||extra.length)throw Error("dirty");
  console.log("D06_SUBJECT_CLEAN=PASS");
} catch {
  console.log("D06_SUBJECT_CLEAN=FAIL");
  process.exitCode=1;
}
