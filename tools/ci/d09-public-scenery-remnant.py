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

# The first pass matched 85 plans in 30 source-ordered stacks.
# Search unused contiguous blocks independently of background number.
# All orders and nonempty subsets inside each unused block are eligible.
from itertools import permutations,groupby
bg=read_folder("backgrounds",41)
layers=read_folder("layers",105)
unused=[16,17,39,47,48,49,77,78,79,80,81,82,86,87,88,101,102,103,104,105]
missing=[5,15,18,29,30,31,32,34,35,40,41]
blocks=[list(map(lambda x:x[1],g)) for _,g in groupby(enumerate(unused),lambda x:x[1]-x[0])]
assert max(map(len,blocks))<=6
sample=tuple(range(13,N,37))
small={i:tuple(layers[i-1][k] for k in sample) for i in unused}
targets={j:tuple(bg[j-1][k] for k in sample) for j in missing}
candidates={}
def compose(order):
    current=(0,)*N
    for k in order:
        current=tuple(over(d,s) for d,s in zip(current,layers[k-1]))
    return current
tried=0
for block in blocks:
    # Reuse partial sample composites across all permutations.
    def visit(order, remaining, ss):
        global tried
        if order:
            tried+=1
            possible=[j for j,t in targets.items() if sum(a!=b for a,b in zip(ss,t))<=len(sample)//5]
            if possible:
                actual=compose(order)
                for j in possible:
                    diff=sum(a!=b for a,b in zip(actual,bg[j-1]))
                    if diff>MAX_DIFF:continue
                    visibility=[sum(a!=b for a,b in zip(actual,compose(order[:i]+order[i+1:]))) for i in range(len(order))]
                    if min(visibility)==0:continue
                    candidates.setdefault(j,[]).append((order,diff,visibility))
        for k in remaining:
            visit(order+(k,),tuple(n for n in remaining if n!=k),tuple(over(d,s) for d,s in zip(ss,small[k])))
    visit((),tuple(block),(0,)*len(sample))
# No reuse of an original source plane across distinct sets; source
# permutations need not be monotone with respect to flattened background IDs.
bits={n:1<<i for i,n in enumerate(unused)}
@lru_cache(None)
def choose(at,used):
    if at>=len(missing):return (0,0,0,())
    j=missing[at]
    options=[choose(at+1,used)]
    for order,diff,visible in candidates.get(j,[]):
        mask=sum(bits[k] for k in order)
        if mask&used:continue
        n,m,c,tail=choose(at+1,used|mask)
        options.append((n+len(order),m+1,c-diff,((j,order,diff,tuple(visible)),)+tail))
    return max(options,key=lambda x:x[:3])
n,m,c,mapping=choose(0,0)
used={k for _,order,_,_ in mapping for k in order}
print("D09_PUBLIC_SCENERY_REMNANT="+json.dumps({"testedOrders":tried,"plans":n,"sets":m,"differences":-c,"mapping":mapping,"unused":[n for n in unused if n not in used],"unmatchedBackgrounds":[j for j in missing if j not in {row[0] for row in mapping}]},separators=(",",":")))
