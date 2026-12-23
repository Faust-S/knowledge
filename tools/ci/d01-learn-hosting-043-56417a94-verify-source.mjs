// Exact, named 0.4.3 adaptations; every other subject copy must remain identical.
import {execFileSync} from "node:child_process";
const [site,subject]=process.argv.slice(2);
const read=repo=>new Map(execFileSync("git",["-C",repo,"ls-tree","-r","HEAD"],{encoding:"utf8"}).trim().split("\n").map(line=>{const [meta,path]=line.split("\t");return [path,meta.split(" ")[2]]}));
const s=read(site),d=read(subject),names=new Map();
for(const root of ["learning-journey","practice"]) for(const [path,sha] of d) if(path.startsWith(root+"/")&&path.split("/").length===2&&/\.(?:mjs|d\.mts)$/.test(path)&&!path.endsWith(".test.mjs"))names.set(path.split("/").at(-1),{path,sha});
const allowed={
  "study/services/career-preparation.mjs": {
    "subject": "learning-journey/career-preparation.mjs",
    "subjectSha": "bc4350e69a58af0c52ae433b3455c9db69bc0f92",
    "siteSha": "eac59bbe47138931ec7dc607d1fca8454cc2de1e"
  },
  "study/services/continuation.d.mts": {
    "subject": "learning-journey/continuation.d.mts",
    "subjectSha": "ca8d9b45dd51cb975530700bbbdd6e17e84aaa3d",
    "siteSha": "95f9121bec63b47462bc9e4e1432640e30478a58"
  },
  "study/services/continuation.mjs": {
    "subject": "learning-journey/continuation.mjs",
    "subjectSha": "ef24743b91a560a485daf9226c6ba92b5e408719",
    "siteSha": "b30a3dd5893e71cc1ff730d56ba1b56b958e244f"
  },
  "study/services/study-sources.mjs": {
    "subject": "learning-journey/study-sources.mjs",
    "subjectSha": "d3b50e6a0190c186a20956629ee185427b091a5a",
    "siteSha": "e82cae2d1a922a6d6a3cef86b9b7cbd04cf1cf49"
  },
  "t2/domain-modules/learn/continuation.d.mts": {
    "subject": "learning-journey/continuation.d.mts",
    "subjectSha": "ca8d9b45dd51cb975530700bbbdd6e17e84aaa3d",
    "siteSha": "95f9121bec63b47462bc9e4e1432640e30478a58"
  },
  "t2/domain-modules/learn/continuation.mjs": {
    "subject": "learning-journey/continuation.mjs",
    "subjectSha": "ef24743b91a560a485daf9226c6ba92b5e408719",
    "siteSha": "b30a3dd5893e71cc1ff730d56ba1b56b958e244f"
  },
  "t2/domain-modules/learn-results/continuation.d.mts": {
    "subject": "learning-journey/continuation.d.mts",
    "subjectSha": "ca8d9b45dd51cb975530700bbbdd6e17e84aaa3d",
    "siteSha": "95f9121bec63b47462bc9e4e1432640e30478a58"
  },
  "t2/domain-modules/learn-results/continuation.mjs": {
    "subject": "learning-journey/continuation.mjs",
    "subjectSha": "ef24743b91a560a485daf9226c6ba92b5e408719",
    "siteSha": "b30a3dd5893e71cc1ff730d56ba1b56b958e244f"
  },
  "t2/domain-modules/learn-results/topic-progress.mjs": {
    "subject": "learning-journey/topic-progress.mjs",
    "subjectSha": "ab5f780372b26d789932d6f3345292e226817bcb",
    "siteSha": "65bb08e3d39b99ba7f3e41ff2ccd5abb746d385d"
  },
  "career/assets-r5/career-learning-navigation.mjs": {
    "subject": "learning-journey/career-learning-navigation.mjs",
    "subjectSha": "17130e64cc5bfe0281226fe4162806826cfae47a",
    "siteSha": "48934966fe7ccdca20a9fa9846e5027975a773f1"
  },
  "career/assets-r5/study-subject-catalog.mjs": {
    "subject": "learning-journey/study-subject-catalog.mjs",
    "subjectSha": "ca1deb0187914c27c58d10e26118192618996f3f",
    "siteSha": "14121c72471e5bd8c06478fc0ff3fdb2bfb384f9"
  }
};
const seen=new Set();let matched=0,exact=0;
for(const root of ["study/services","t2/domain-modules/learn","t2/domain-modules/learn-results","t2/domain-modules/learn-practice","practice","career/assets-r5"])for(const [path,sha] of s){
 if(!path.startsWith(root+"/")||path.split("/").length!==root.split("/").length+1||!names.has(path.split("/").at(-1)))continue;
 const original=names.get(path.split("/").at(-1));matched++;
 if(sha===original.sha){exact++;continue}
 const pin=allowed[path];if(!pin||pin.subject!==original.path||pin.subjectSha!==original.sha||pin.siteSha!==sha)throw Error("D01_043_SOURCE_UNEXPECTED");
 seen.add(path);
}
if(matched!==126||exact!==115||seen.size!==Object.keys(allowed).length)throw Error("D01_043_SOURCE_INVENTORY");
for(const name of ["continuation.mjs","continuation.d.mts"]){const p=["study/services/","t2/domain-modules/learn/","t2/domain-modules/learn-results/"].map(root=>s.get(root+name));if(!p[0]||new Set(p).size!==1)throw Error("D01_043_CONTINUATION_MIRROR")}
console.log(JSON.stringify({D01_043_SOURCE_MATCHED:matched,exact,verifiedAdaptations:seen.size}));
