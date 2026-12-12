// Neutral probe of real hardware compute before preparing a product or downloading weights.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";

let browser, server, stage="PLATFORM";
try {
 assert.equal(process.platform,"darwin");
 assert.equal(process.arch,"arm64");
 stage="BROWSER_EXECUTABLE";
 const chromium=process.env.D11_CHROMIUM;
 assert(chromium&&existsSync(chromium)&&await realpath(chromium)===chromium);
 stage="DRIVER_MODULE";
 const {default:puppeteer}=await import("puppeteer-core");
 assert.equal(typeof puppeteer.launch,"function");
 stage="LOOPBACK_BIND";
 server=createServer((req,res)=>{res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end("<meta charset=utf-8><title>Loopback GPU capability</title>");});
 server.listen(0,"127.0.0.1");
 await once(server,"listening");
 stage="BROWSER_LAUNCH";
 browser=await puppeteer.launch({executablePath:chromium,headless:true,timeout:18000,args:["--enable-unsafe-webgpu","--no-proxy-server","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
 stage="BROWSER_PROTOCOL_VERSION";
 const version=await browser.version();
 assert(version==="Chrome/155.0.8059.39"||version==="Chrome for Testing/155.0.8059.39");
 stage="LOOPBACK_NAVIGATION";
 const p=await browser.newPage();
 const response=await p.goto("http://127.0.0.1:"+server.address().port,{waitUntil:"domcontentloaded",timeout:16000});
 assert(response?.status()===200&&await p.evaluate(()=>window.isSecureContext));
 stage="GPU_EVALUATION";
 const report=await p.evaluate(async()=>{
  const trial=async()=>{
   const adapter=await navigator.gpu?.requestAdapter();
   if(!adapter)return {ok:false,reason:"NO_ADAPTER"};
   const info=adapter.info||{}, canvas=document.createElement("canvas"), gl=canvas.getContext("webgl2");
   const extension=gl?.getExtension("WEBGL_debug_renderer_info");
   const desc=[info.vendor,info.architecture,info.device,info.description,extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):null].join(" ");
   gl?.getExtension("WEBGL_lose_context")?.loseContext();
   if(adapter.isFallbackAdapter===true||info.isFallbackAdapter===true||/swiftshader|software|llvmpipe|lavapipe|basic render|warp\b/i.test(desc))return {ok:false,reason:"SOFTWARE"};
   if(!/apple|nvidia|amd|intel|radeon|adreno|mali|qualcomm|arm\b/i.test(desc))return {ok:false,reason:"UNVERIFIED_HARDWARE"};
   if(!adapter.features.has("shader-f16"))return {ok:false,reason:"NO_SHADER_F16"};
   const device=await adapter.requestDevice({requiredFeatures:["shader-f16"]});
   const out=device.createBuffer({size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
   const rb=device.createBuffer({size:4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
   try {
    const code="enable f16; @group(0) @binding(0) var<storage, read_write> out: array<u32>; @compute @workgroup_size(1) fn main(){let x=f16(out[0])+f16(20.5);out[0]=u32(x*f16(2.0)+f16(1.0));}";
    const pipeline=await device.createComputePipelineAsync({layout:"auto",compute:{module:device.createShaderModule({code}),entryPoint:"main"}});
    const binding=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:out}}]});
    const enc=device.createCommandEncoder(), pass=enc.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,binding);pass.dispatchWorkgroups(1);pass.end();
    enc.copyBufferToBuffer(out,0,rb,0,4);device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);const passValue=new Uint32Array(rb.getMappedRange())[0]===42;rb.unmap();
    return {ok:passValue,reason:passValue?"NONFALLBACK_F16_READBACK":"VALUE_MISMATCH"};
   }finally{out.destroy();rb.destroy();device.destroy();}
  };
  let timer;
  try{return await Promise.race([trial(),new Promise(r=>{timer=setTimeout(()=>r({ok:false,reason:"TIMEOUT"}),20000);})]);}
  catch{return {ok:false,reason:"COMPUTE_PROBE_ERROR"};}
  finally{clearTimeout(timer);}
 });
 if(!report.ok){console.log("D11_GPU_PREFLIGHT=FAIL "+report.reason);process.exitCode=1;}else console.log("D11_GPU_PREFLIGHT=PASS nonfallback-reported shader-f16 compute-readback");
}catch{
 console.log("D11_GPU_PREFLIGHT=FAIL "+stage);
 process.exitCode=1;
}finally{
 try{if(browser)await browser.close();}catch{console.log("D11_GPU_PREFLIGHT_CLEANUP=FAIL");process.exitCode=1;}
 if(server?.listening)await new Promise(r=>server.close(r));
}
