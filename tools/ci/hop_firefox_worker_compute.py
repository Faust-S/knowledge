"""Public control: actual WebGPU compute inside a Firefox dedicated worker."""
import json
import os
import shutil
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service

JS = r"""
const done=arguments[arguments.length-1];
async function compute() {
  const out={secure:self.isSecureContext, adapter:false, f16:false, compute:false, reason:"NO_GPU"};
  try {
    if(!navigator.gpu)return out;
    const a=await navigator.gpu.requestAdapter();
    if(!a){out.reason="NO_ADAPTER";return out;}
    out.adapter=true;
    out.f16=a.features.has("shader-f16");
    const g=await a.requestDevice({requiredFeatures:out.f16?["shader-f16"]:[]});
    const write=g.createBuffer({size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const read=g.createBuffer({size:4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const code=(out.f16?"enable f16;":"")+"@group(0) @binding(0) var<storage, read_write> v:array<u32>;"+
      "@compute @workgroup_size(1) fn run(){v[0]="+(out.f16?"u32(f16(6)*f16(7))":"6u*7u")+";}";
    const m=g.createShaderModule({code});
    const p=await g.createComputePipelineAsync({layout:"auto",compute:{module:m,entryPoint:"run"}});
    const bg=g.createBindGroup({layout:p.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:write}}]});
    const enc=g.createCommandEncoder(), pass=enc.beginComputePass();
    pass.setPipeline(p);pass.setBindGroup(0,bg);pass.dispatchWorkgroups(1);pass.end();
    enc.copyBufferToBuffer(write,0,read,0,4);g.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    out.compute=new Uint32Array(read.getMappedRange())[0]===42;
    read.unmap();g.destroy();
    out.reason=out.compute?"PASS":"BAD_READBACK";
  } catch(e){out.reason=["OperationError","GPUValidationError","TypeError","AbortError","InvalidStateError","SecurityError"].includes(e.name)?e.name:"OTHER_ERROR";}
  return out;
}
const url=URL.createObjectURL(new Blob(["("+compute.toString()+")().then(v=>self.postMessage(v))"],{type:"text/javascript"}));
const worker=new Worker(url);
let timer;
const result=new Promise(resolve=>{
  worker.onmessage=e=>resolve(e.data);
  worker.onerror=()=>resolve({reason:"WORKER_ERROR"});
  timer=setTimeout(()=>resolve({reason:"WORKER_TIMEOUT"}),25000);
});
result.then(v=>{clearTimeout(timer);worker.terminate();URL.revokeObjectURL(url);done(v);},()=>done({reason:"UNHANDLED"}));
"""
def main():
    gecko = Path(os.environ["GECKOWEBDRIVER"]) / ("geckodriver.exe" if os.name == "nt" else "geckodriver")
    if not gecko.is_file():
        raise SystemExit("D09_FIREFOX_WEBGPU=DRIVER_MISSING")
    with TemporaryDirectory() as tmp:
        Path(tmp,"index.html").write_text("<!doctype html><title>Public WebGPU control</title>",encoding="utf-8")
        server=HTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=tmp))
        Thread(target=server.serve_forever,daemon=True).start()
        opts=Options()
        opts.set_preference("dom.webgpu.enabled",True)
        if os.environ.get("D09_PUBLIC_MESA")=="1":
            opts.set_preference("dom.webgpu.wgpu-backend","vulkan")
            # Mozilla's WebGPU mochitests use this only for CI with old Mesa.
            opts.set_preference("gfx.webgpu.ignore-blocklist",True)
        if os.name=="nt":
            opts.binary_location=str(Path(os.environ["PROGRAMFILES"])/"Mozilla Firefox"/"firefox.exe")
        else:
            opts.binary_location=shutil.which("firefox")
        with webdriver.Firefox(service=Service(executable_path=str(gecko)),options=opts) as d:
            d.set_script_timeout(38)
            d.get("http://127.0.0.1:"+str(server.server_port))
            status=d.execute_async_script(JS)
            print("D09_FIREFOX_WEBGPU="+json.dumps(status,sort_keys=True),flush=True)
        server.shutdown();server.server_close()
        if status.get("secure") is not True or status.get("compute") is not True:
            raise SystemExit("D09_FIREFOX_WEBGPU=UNAVAILABLE")

if __name__=="__main__":
    main()
