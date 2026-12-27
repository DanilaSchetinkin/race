"""Generate original, tileable parking concrete PBR maps. No external images."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image
rng=np.random.default_rng(763011)
N=1536
# Wrapped broad noise at independent scales. No harsh cloud-like contrast:
# trowel marks occupy an intermediate band, while aggregate lives at mm scale.
def periodic(g):
    n=rng.normal(0,1,(N,N)).astype(np.float32)
    a=gaussian_filter(n,g,mode="wrap")
    return a/(a.std()+1e-6)
coarse=periodic(66)
stipple=periodic(9)
fine=periodic(1.7)
grain=rng.normal(0,1,(N,N)).astype(np.float32)
# Asymmetric fine pores and flecks remain readable under grazing headlights.
points=(rng.random((N,N))>.993).astype(np.float32)
pits=np.clip(gaussian_filter(points,.85,mode="wrap")*11,0,1)
specks=gaussian_filter((rng.random((N,N))>.984).astype(np.float32),1.2,mode="wrap")
specks=np.clip(specks*6.9,0,1)
# subtle directional finishing lines; 4 m world tile gives believable scale
x=np.arange(N,dtype=np.float32)[None,:]*2*np.pi/N
y=np.arange(N,dtype=np.float32)[:,None]*2*np.pi/N
streak=np.sin(x*67 + np.sin(y*4)*2+np.sin(x*5)*.8)*.45 + np.sin(y*83 + np.sin(x*4)*3)*.35
base=149+coarse*2.7+stipple*2.2+fine*2.6+grain*1.7 - 29*pits+8*specks+streak
rgb=np.stack([base*1.012+1.6,base*1.003,base*.964-1],axis=2)
# Physical normal profile. Fine relief dominates; large scale should not
# appear as marble or mountains under artificial light.
height=.50 + coarse*.005 + stipple*.008 + fine*.018 + grain*.007 - pits*.055 + specks*.029 + streak*.0018
dx=(np.roll(height,1,1)-np.roll(height,-1,1))*3.8
dy=(np.roll(height,-1,0)-np.roll(height,1,0))*3.8
z=np.ones_like(dx)
length=np.sqrt(dx*dx+dy*dy+z*z)
normal=np.stack([dx/length,dy/length,z/length],axis=2)*.5+.5
rough=183+coarse*4.5+stipple*4.1+fine*5.2+grain*2.2+pits*9-specks*4.8
dest=Path(__file__).parent.parent/"public"/"parking"
dest.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(dest/"concrete-color.jpg",quality=94)
Image.fromarray(np.uint8(np.clip(normal*255,0,255))).save(dest/"concrete-normal.png",optimize=True)
Image.fromarray(np.uint8(np.clip(rough,0,255))).save(dest/"concrete-roughness.jpg",quality=93)
