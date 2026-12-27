"""Original periodic rock/shotcrete PBR sets, no external image sources."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter,sobel
from scipy.spatial import cKDTree
from PIL import Image
R=np.random.default_rng(41182); N=1024; OUT=Path(__file__).resolve().parents[1]/'public/touge-real';OUT.mkdir(parents=True,exist_ok=True)
y,x=np.mgrid[0:N,0:N].astype(float);x/=N;y/=N
def noise(s):
 a=gaussian_filter(R.normal(size=(N,N)),s,mode='wrap');return a/(a.std()+1e-8)
def norm(a):return (a-a.min())/(a.max()-a.min()+1e-8)
def save(a,name): Image.fromarray(np.uint8(np.clip(a,0,255))).save(OUT/name,quality=94,subsampling=0)
def normal(z,name,scale):
 p=sobel(z,1,mode='wrap')*scale;q=sobel(z,0,mode='wrap')*scale;v=np.stack([-p,-q,np.ones_like(p)],axis=-1);v/=np.linalg.norm(v,axis=-1,keepdims=True);save((v*.5+.5)*255,name)
def cells(n,distort=.008):
 pts=R.random((n,2));tree=cKDTree(pts,boxsize=1);query=np.stack([(x+noise(17)*distort)%1,(y+noise(17)*distort)%1],axis=-1);d,ix=tree.query(query,k=2,workers=2);return (d[:,:,1]-d[:,:,0]),ix[:,:,0],d[:,:,0]
large=noise(65);mid=noise(22);fine=noise(5);grain=noise(1.2);micro=R.normal(size=(N,N))
d,ids,core=cells(91,.014);fault=np.exp(-np.power(d*190,2));minor,ids2,_=cells(760,.004);crack=np.exp(-np.power(minor*630,2))
# Distorted oblique mineral strata with discontinuities at granular fractures.
phase=(x*3+y*10+mid*.047+large*.12+R.normal(size=(N,N))*.006);band=np.sin(phase*2*np.pi);strata=np.tanh(band*5);seam=np.exp(-np.power(np.sin(phase*np.pi)*15,2));
plate=R.uniform(-.13,.14,91)[ids];chips=np.clip(fine*.35+.45,0,1)*np.exp(-d*72)
base=np.stack([115+large*5+mid*9+fine*7+grain*5,112+large*5+mid*8+fine*6+grain*5,104+large*4+mid*7+fine*6+grain*5],axis=-1)
base*=1+(plate+.04*strata+.035*micro)[...,None];base*=1-(.34*fault+.13*crack+.18*seam)[...,None];base+=chips[...,None]*np.array([10,8,2]);
lichen=np.clip((noise(13)*.58+noise(4)*.26+large*.16-.54)*.88,0,.8);base=base*(1-lichen[...,None])+np.array([78,88,61])*lichen[...,None]
oxidized=np.clip((noise(24)+strata*.4-.72)*.32,0,.55);base=base*(1-oxidized[...,None])+np.array([101,80,54])*oxidized[...,None]
height=.14*plate+.105*strata+.05*fine+.022*grain+.008*micro-.17*fault-.054*crack-.065*seam+.04*chips
save(base,'schist.jpg');normal(height,'schist-normal.jpg',.82);save(np.clip((.86+.04*grain-.075*lichen-.05*fault)*255,0,255),'schist-rough.jpg')
# A light, irregular pebble-rich shotcrete panel. Mineral streaks and broad
# stains originate in the game shader; this tile carries local physical relief.
large=noise(46);mid=noise(12);grain=noise(1.3);micro=R.normal(size=(N,N));small,ids,core=cells(6300,.0007);aggregate=np.exp(-np.power(core*125,2));mortar=np.clip((large+.3*mid)*.25+.48,0,1)
shade=R.uniform(-24,17,6300)[ids];pit=np.exp(-np.power(small*930,2))*np.maximum(0,-grain)*.3
c0=np.array([126.,123.,113.])+large[...,None]*9+mid[...,None]*4+grain[...,None]*3+micro[...,None]*2
c0+=shade[...,None]*aggregate[...,None];c0-=pit[...,None]*30;c0*=1-.09*mortar[...,None]
height=.06*aggregate+.021*mid+.019*grain-.065*pit+.006*micro
save(c0,'shotcrete.jpg');normal(height,'shotcrete-normal.jpg',.95);save(np.clip((.91+.039*grain-.06*mortar)*255,0,255),'shotcrete-rough.jpg')
# Loose gravel in the narrow road verge; rough stones sit on compact damp soil.
large=noise(48);fine=noise(2.4);micro=R.normal(size=(N,N));small,ids,core=cells(4300,.001);edge=1-np.exp(-small*450);grains=np.clip(edge*(.84+.16*norm(fine)),0,1);shades=R.uniform(44,118,4300)[ids];soil=R.uniform(0,1,4300)[ids]>.16
rgb=np.stack([shades+7,shades+5,shades],axis=-1)*(.76+.25*norm(large))[...,None];earth=np.array([63,53,38])+fine[...,None]*5;rgb=rgb*grains[...,None]+earth*(1-grains[...,None]);rgb+=micro[...,None]*2.7
height=.15*grains+.018*fine+.006*micro;save(rgb,'gravel.jpg');normal(height,'gravel-normal.jpg',.90);save(np.clip((.87+.05*fine-.11*(1-grains))*255,0,255),'gravel-rough.jpg')
print('nine original V4 stone/concrete/gravel maps generated')
