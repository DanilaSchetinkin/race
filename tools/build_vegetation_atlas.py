"""Slice original generated botanical atlas into game-ready alpha WebP sprites.
Usage: python tools/build_vegetation_atlas.py tools/vegetation-source.png
"""
import sys
from pathlib import Path
from PIL import Image
import numpy as np
from scipy import ndimage as ndi

atlas=np.asarray(Image.open(sys.argv[1]).convert("RGBA"))
out=Path(__file__).resolve().parents[1]/"public/vegetation"
out.mkdir(parents=True,exist_ok=True)
h,w=atlas.shape[:2]
for k,name in enumerate(("cherry-a","cherry-b","cedar","pine","broadleaf","fern")):
    row,col=divmod(k,3)
    p=atlas[round(row*h/2):round((row+1)*h/2),round(col*w/3):round((col+1)*w/3)].copy()
    a=p[:,:,3].astype(float)
    # Keep only meaningful alpha; generated transparent RGB is undefined.
    # Preserve small detached leaves if close to the principal cluster.
    solid=a>120
    labels,count=ndi.label(solid)
    counts=np.bincount(labels.flatten()); counts[0]=0
    largest=labels==counts.argmax()
    close=ndi.distance_transform_edt(~largest)<12
    a=np.where(close,np.clip((a-78)*255/(228-78),0,255),0)
    # Suppress the extremely saturated fringe pixels left by transparent edge extraction.
    rgb=p[:,:,:3].astype(float)
    sat=(rgb.max(2)-rgb.min(2))/np.maximum(rgb.max(2),1)
    if k<2:
        fringe=(sat>.61)&(rgb.max(2)>185)
    else:
        fringe=(sat>.86)&(rgb.max(2)>170)
    a[fringe]*=.04
    m=a>110
    if not m.any(): raise ValueError(f"No foreground: {name}")
    # Flood-fill transparent RGB with nearest opaque leaf colour, preventing
    # dark or coloured outlines when mipmaps are filtered at road speed.
    _,inds=ndi.distance_transform_edt(~m,return_indices=True)
    mask=a<32
    p[mask,:3]=p[inds[0][mask],inds[1][mask],:3]
    p[:,:,3]=a.astype(np.uint8)
    ys,xs=np.where(a>30); p=p[max(0,ys.min()-4):ys.max()+5,max(0,xs.min()-4):xs.max()+5]
    im=Image.fromarray(p,"RGBA")
    im.thumbnail((466,466),Image.Resampling.LANCZOS)
    # Paste with alpha-independent copy and bleed colour again.
    sprite=Image.new("RGBA",(512,512),(0,0,0,0))
    sprite.paste(im,((512-im.width)//2,(512-im.height)//2))
    arr=np.array(sprite);mask=arr[:,:,3]>110
    _,ind=ndi.distance_transform_edt(~mask,return_indices=True)
    low=arr[:,:,3]<24
    arr[low,:3]=arr[ind[0][low],ind[1][low],:3]
    Image.fromarray(arr,"RGBA").save(out/f"{name}.webp",quality=90,method=6,exact=True)
    print(name,im.size,round(float(np.mean(arr[:,:,3]>120)),3))
