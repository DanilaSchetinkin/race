# Regenerate the eight original Touge texture JPGs (optional development tool).
# Requires numpy, scipy, and Pillow. No source download or runtime dependency.
import numpy as np
from scipy.ndimage import gaussian_filter, sobel
from PIL import Image,ImageDraw
from pathlib import Path
R=np.random.default_rng(12874); N=1024; OUT=Path(__file__).resolve().parents[1]/'public/touge-real'; OUT.mkdir(parents=True,exist_ok=True)
def smooth(s):
 a=gaussian_filter(R.normal(size=(N,N)),s,mode='wrap'); return a/(a.std()+1e-8)
def norm(a): return (a-a.min())/(a.max()-a.min())
def save(a,name): Image.fromarray(np.uint8(np.clip(a,0,255))).save(OUT/name,quality=91,subsampling=0)
def normal(height,name,strength=1.5):
 dx=sobel(height,1,mode='wrap')*strength;dy=sobel(height,0,mode='wrap')*strength;v=np.stack([-dx,-dy,np.ones_like(dx)],axis=-1);v/=np.linalg.norm(v,axis=-1,keepdims=True);save((v*.5+.5)*255,name)
# Original wet forest floor. Individual curled leaf shapes have shading,
# contact shadow and vein detail; no scanned texture is redistributed.
a=smooth(47);b=smooth(15);c=smooth(2);micro=R.normal(size=(N,N));m=np.clip((a+b*.28+.15)*.37+.34,0,1)
col=np.array([69.,57.,42.])+m[...,None]*np.array([-18,3,-13])+a[...,None]*5+b[...,None]*5+c[...,None]*3+micro[...,None]*3
h=.16*a+.11*b+.055*c+.024*micro
rough=np.clip(.76-.16*norm(a)*.5+.04*micro,.48,.96)
for i in range(9200):
 cx,cy=R.integers(0,N,2);length=np.clip(R.gamma(1.7,3.8),2.6,20.0); width=length*R.uniform(.22,.52);ang=R.uniform(0,np.pi*2);rad=int(length+3)
 y,x=np.mgrid[-rad:rad+1,-rad:rad+1]; u=(x*np.cos(ang)+y*np.sin(ang))/length;v=(-x*np.sin(ang)+y*np.cos(ang))/width
 vv=v-.22*np.sin(u*np.pi*.8)*R.uniform(-1,1); d=u*u+(vv/(.89+.10*np.cos(u*11)+.04*np.sin(u*19)))**2
 mask=np.clip((1-d)*2.5,0,1);mask=np.minimum(mask,np.clip((1-np.abs(u))*5,0,1));
 ids=np.ix_((cy+np.arange(-rad,rad+1))%N,(cx+np.arange(-rad,rad+1))%N)
 shadow=np.clip((1.28-d)*2.3,0,1)*.23*(1-mask);col[ids]*=(1-shadow[...,None]);
 shade=R.uniform(.55,1.14); palette=np.array([[107,76,45],[92,62,38],[81,72,41],[112,91,54],[70,72,40],[70,50,31],[95,83,56]])
 leaf=palette[int(R.integers(0,len(palette)))].astype(float)*shade
 vein=np.exp(-np.abs(vv)*22)*.16+np.exp(-np.abs((u+.32)*10-np.abs(vv)*4-np.round(((u+.32)*10-np.abs(vv)*4)))*16)*.04
 light=(.93+.26*vv+vein+.08*np.cos(u*8)+R.normal(0,.05,u.shape))
 leafRgb=leaf[None,None,:]*light[...,None]
 col[ids]=col[ids]*(1-mask[...,None])+leafRgb*mask[...,None]
 h0=h[cy,cx]; volume=(.08+.085*np.sqrt(np.maximum(0,1-d))+.025*np.cos(u*7)+vein*.1)
 h[ids]=h[ids]*(1-mask)+(h0+volume)*mask
 rough[ids]=rough[ids]*(1-mask)+R.uniform(.54,.91)*mask
# Fine sand/grit and tiny mineral fragments catch the headlight between leaves.
for i in range(4900):
 x,y=R.integers(0,N,2);r=int(R.integers(1,4));yy,xx=np.mgrid[-r:r+1,-r:r+1];v=1-(xx*xx+yy*yy)/(r*r+.1);mask=np.clip(v*2.,0,1)*R.uniform(.24,.74);idx=np.ix_((y+np.arange(-r,r+1))%N,(x+np.arange(-r,r+1))%N);color=np.array([85,80,68])*R.uniform(.62,1.28)
 col[idx]=col[idx]*(1-mask[...,None])+color[None,None,:]*mask[...,None];h[idx]+=np.maximum(v,0)*.05;rough[idx]=rough[idx]*(1-mask)+.82*mask
save(col,'forest-ground.jpg');normal(h,'forest-normal.jpg',.53);save(rough*255,'forest-rough.jpg')
# Fractured gray schist with several oblique strata, fine crystalline grains,
# oxidized weathering and naturally patchy moss. Tile-compatible frequencies.
y,x=np.mgrid[0:N,0:N];a=smooth(36);b=smooth(8);c=smooth(1.5);z=(x*3+y*10)/N+0.013*a+0.006*b;layers=np.sin(z*2*np.pi);f=np.tanh(layers*3);m=np.clip((a+b*.33-.12)*.55,0,1)
col=np.stack([102+11*f+8*b+3*c,100+11*f+8*b+3*c,96+11*f+7*b+3*c],axis=-1);col=col*(1-m[...,None]*.40)+m[...,None]*np.array([6,14,2]);h=.16*f+.07*b+.035*c+.025*R.normal(size=(N,N));save(col,'schist.jpg');normal(h,'schist-normal.jpg',.70)
# Deep longitudinal cedar bark plates, raised flakes, old moist fissures.
# Periodic noise avoids a hard seam around the trunk circumference.
R=np.random.default_rng(69283)
w,hp=np.mgrid[0:N,0:N]; a=smooth(39);b=smooth(10);c=smooth(1.7)
vertical=gaussian_filter(R.normal(size=(N,N)),(29,2.4),mode='wrap');vertical/=vertical.std()+1e-8
medium=gaussian_filter(R.normal(size=(N,N)),(11,5.2),mode='wrap');medium/=medium.std()+1e-8
phase=(hp*28/N+.07*a+.038*b+.022*medium);crack=np.exp(-np.power(np.sin(phase*np.pi)*4.7,2));
plate=np.tanh(vertical*.84)+.35*medium;decay=smooth(32);moist=np.clip((decay+.22)*.35,0,1)
bark=np.array([103.,76.,59.])+plate[...,None]*np.array([17,14,10])+c[...,None]*4+moist[...,None]*np.array([-18,-8,-7]);bark*=1-crack[...,None]*.57
relief=.14*plate-.23*crack+.025*c+.04*b;save(bark,'cedar-bark.jpg');normal(relief,'cedar-normal.jpg',.72);save(np.clip((.83+.08*plate-.07*moist)*255,0,255),'cedar-rough.jpg')
print('textures done')
