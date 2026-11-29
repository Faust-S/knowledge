"""Compare only public original source PNGs, no product inputs.
Enumerate contiguous stacks and select a non-overlapping, source-ordered
mapping to the flattened backgrounds using measured raster differences.
The report includes near matches; it never modifies a source image."""
import hashlib
import json
import struct
import sys
import zlib
from pathlib import Path
from functools import lru_cache

ROOT = Path(sys.argv[1]) / "backgrounds"
W, H = 137, 89
N = W * H
LIMIT = 13
MAX_DIFF = N // 50  # 2% candidate threshold; report exact differences

def read_png(path):
    raw = path.read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n"
    pos, chunks, palette, alpha = 8, [], None, None
    while pos < len(raw):
        length = struct.unpack_from(">I", raw, pos)[0]
        kind, data = raw[pos+4:pos+8], raw[pos+8:pos+8+length]
        assert zlib.crc32(kind + data) == struct.unpack_from(">I", raw, pos+8+length)[0]
        pos += 12 + length
        if kind == b"IHDR":
            w, h, depth, color, compression, filtering, interlace = struct.unpack(">IIBBBBB", data)
            assert (w,h,depth,compression,filtering,interlace)==(W,H,8,0,0,0)
            assert color in (3,6)
        elif kind == b"IDAT":
            chunks.append(data)
        elif kind == b"PLTE":
            palette = data
        elif kind == b"tRNS":
            alpha = data
        elif kind == b"IEND":
            break
    channels = 4 if color == 6 else 1
    stride = W * channels
    stream = zlib.decompress(b"".join(chunks))
    assert len(stream)==(stride+1)*H
    samples = bytearray(stride*H)
    for y in range(H):
        f = stream[y*(stride+1)]
        assert f <= 4
        for x in range(stride):
            i = y*stride+x
            a = samples[i-channels] if x>=channels else 0
            b = samples[i-stride] if y else 0
            c = samples[i-stride-channels] if y and x>=channels else 0
            p = a+b-c
            pa,pb,pc=abs(p-a),abs(p-b),abs(p-c)
            pred = [0,a,b,(a+b)//2,a if pa<=pb and pa<=pc else b if pb<=pc else c][f]
            samples[i]=(stream[y*(stride+1)+1+x]+pred)&255
    if color == 3:
        assert palette is not None
        rgba=bytearray(N*4)
        for i, index in enumerate(samples):
            rgba[i*4:i*4+3]=palette[index*3:index*3+3]
            rgba[i*4+3]=alpha[index] if alpha is not None and index<len(alpha) else 255
    else:
        rgba=samples
    pixels=tuple(int.from_bytes(rgba[i:i+4],"big") if rgba[i+3] else 0 for i in range(0,len(rgba),4))
    return pixels

def read_folder(name, expected):
    paths=sorted((ROOT/name).glob("*.png"),key=lambda p:int(p.stem))
    assert [int(p.stem) for p in paths]==list(range(1,expected+1))
    return [read_png(p) for p in paths]

def over(dst,src):
    a=src&255
    if a==0:return dst
    if a==255 or dst==0:return src
    b=dst&255
    out=a/255+(b/255)*(1-a/255)
    channels=[int(((src>>s&255)*a/255+(dst>>s&255)*b/255*(1-a/255))/out+0.5) for s in (24,16,8)]
    return (channels[0]<<24)|(channels[1]<<16)|(channels[2]<<8)|int(out*255+0.5)

bg=read_folder("backgrounds",41)
layers=read_folder("layers",105)
# Start with exact hash checks; use a deterministic sample to shortlist
# near matches. Sample <= MAX_DIFF, so allow 20% sample disagreement
# to avoid discarding local variations. Independently measure full rasters.
sample=tuple(range(13,N,37))
bg_sample=[tuple(r[i] for i in sample) for r in bg]
exact_index={}
for j, raster in enumerate(bg):
    exact_index.setdefault(raster,[]).append(j)
candidates={}
for start in range(len(layers)):
    composite=(0,)*N
    for end in range(start,min(start+LIMIT,len(layers))):
        layer=layers[end]
        composite=tuple(over(d,s) for d,s in zip(composite,layer))
        if end==start: # a multi-plan set must contain at least 2 source files
            continue
        matches=[(j,0) for j in exact_index.get(composite,[])]
        if not matches:
            ss=tuple(composite[i] for i in sample)
            short=[j for j,ref in enumerate(bg_sample) if sum(a!=b for a,b in zip(ss,ref))<=len(sample)//5]
            for j in short:
                diff=sum(a!=b for a,b in zip(composite,bg[j]))
                if diff<=MAX_DIFF:matches.append((j,diff))
        for j,diff in matches:
            # Fully hidden prepended images are not part of the visible stack.
            # Require every layer to change at least one final pixel.
            count=end-start+1
            visible=[]
            for omit in range(start,end+1):
                reduced=(0,)*N
                for k in range(start,end+1):
                    if k!=omit:reduced=tuple(over(d,s) for d,s in zip(reduced,layers[k]))
                visible.append(sum(a!=b for a,b in zip(composite,reduced)))
            if min(visible)==0:continue
            candidates.setdefault((start,j),[]).append((end,diff,visible))

@lru_cache(None)
def choose(i,j):
    if i>=len(layers) or j>=len(bg):return (0,0,0,())
    # Maximize covered plans, then number of reconstructed backgrounds,
    # then minimize total differences. Skip unmatched backgrounds/layers.
    options=[choose(i+1,j),choose(i,j+1)]
    for end,diff,visible in candidates.get((i,j),[]):
        n,m,c,tail=choose(end+1,j+1)
        options.append((n+end-i+1,m+1,c-diff,((j+1,i+1,end+1,diff,tuple(visible)),)+tail))
    return max(options,key=lambda v:v[:3])
n,m,c,mapping=choose(0,0)
used={i for _,start,end,_,_ in mapping for i in range(start,end+1)}
print("D09_PUBLIC_SCENERY_MAP="+json.dumps({"plans":n,"sets":m,"differences":-c,"mapping":mapping,"unused":[i for i in range(1,106) if i not in used]},separators=(",",":")))
assert mapping[:3][0][:4]==(1,1,3,0)
assert mapping[:3][1][:4]==(2,4,7,0)
assert mapping[:3][2][:4]==(3,8,10,16)
