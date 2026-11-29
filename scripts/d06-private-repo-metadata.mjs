// Bounded diagnostic of the existing authorized metadata check. No credentials or raw response logging.
import {readFileSync,writeFileSync} from "node:fs";
function inspectMetadata(stdout,stderr,exitCode) {
  const raw=stdout.replace(/\r\n/g,"\n");
  const separator=raw.indexOf("\n\n");
  const header=separator>=0?raw.slice(0,separator):raw;
  const body=separator>=0?raw.slice(separator+2):"";
  const statusMatch=header.match(/^HTTP\/[0-9.]+\s+([1-5]\d{2})(?:\s|$)/m) || stderr.match(/\bHTTP\s+([1-5]\d{2})\b/i);
  const status=statusMatch?Number(statusMatch[1]):null;
  let data=null;
  try{data=JSON.parse(body);}catch{}
  const message=(typeof data?.message==="string"?data.message+" ":"")+stderr;
  const rateHeader=/^x-ratelimit-remaining:\s*0\s*$/im.test(header);
  if(exitCode!==0 || status!==200) {
    const reason=status===429||((status===403||status===null)&&(rateHeader||/rate limit|secondary rate limit|abuse detection/i.test(message)))?"RATE_LIMIT":status===401?"AUTHENTICATION":status===403?(/resource not accessible|permission|not permitted|access denied|forbidden/i.test(message)?"FORBIDDEN_PERMISSION":"FORBIDDEN_UNSPECIFIED"):status===404?"NOT_FOUND_OR_HIDDEN":status!==null&&status>=500?"SERVER_ERROR":status!==null?"HTTP_ERROR":"CLI_OR_NETWORK_ERROR";
    return {ok:false,status,reason};
  }
  if(!data||data.full_name!=="Faust-S/komplektovod.ru"||data.private!==true)return {ok:false,status,reason:"WRONG_OR_NONPRIVATE_REPOSITORY"};
  const p=data.permissions?.push;
  if(p===false)return {ok:false,status,reason:"PUSH_PERMISSION_FALSE"};
  if(p!==true&&p!==undefined&&p!==null)return {ok:false,status,reason:"MALFORMED_PERMISSION"};
  return {ok:true,status,reason:p===true?"PUSH_PERMISSION_TRUE":"PUSH_PERMISSION_UNKNOWN",push:p===true?"true":"unknown"};
}
const [stdout,stderr,code,out]=process.argv.slice(2);
const result=inspectMetadata(readFileSync(stdout,"utf8"),readFileSync(stderr,"utf8"),Number(code));
console.log("D06_T3_PRIVATE_METADATA_HTTP="+(result.status??"UNKNOWN"));
console.log("D06_T3_PRIVATE_METADATA_REASON="+result.reason);
if(!result.ok)process.exitCode=1;
else writeFileSync(out,"true\t"+result.push+"\n",{mode:0o600});
