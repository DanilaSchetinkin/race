"""Original, deterministic packed surface masks. No third-party inputs."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
import random, math
OUT=Path(__file__).resolve().parents[1]/'public/pbr-v62'
OUT.mkdir(exist_ok=True)
rng=random.Random(620026)
W,H=1024,2048
# 12 x 24 m. One pixel = 11.7 mm. Draw at native resolution, vary
# fracture widths/lengths and opacity rather than using a grid.
crack=Image.new('L',(W,H)); seal=Image.new('L',(W,H)); rubber=Image.new('L',(W,H)); patch=Image.new('L',(W,H))
cd,sd,rd,pd=map(ImageDraw.Draw,[crack,seal,rubber,patch])
def fracture(x,y,angle,length,width,branch=True):
    points=[(x,y)]
    for _ in range(length):
        angle += rng.uniform(-.42,.42)
        step=rng.uniform(8,21)
        x+=math.cos(angle)*step; y+=math.sin(angle)*step
        if not (20<x<W-20 and 20<y<H-20):break
        points.append((x,y))
    if len(points)<2:return
    if rng.random()<.54:sd.line(points,fill=rng.randint(95,210),width=width+3,joint='curve')
    for j in range(len(points)-1):
        cd.line(points[j:j+2],fill=rng.randint(125,245),width=max(1,width+rng.choice([-1,0,0,1])))
    if branch and len(points)>6:
        for i in [len(points)//3,2*len(points)//3]:
            a,b=points[i]
            fracture(a,b,angle+rng.choice([-1,1])*rng.uniform(.8,2.1),rng.randint(3,9),1,False)
for i in range(24):
    fracture(rng.uniform(55,W-55),rng.uniform(55,H-55),rng.uniform(0,math.tau),rng.randint(6,25),rng.choice([1,1,2,2,3]))
# Irregular resurfaced repair areas, low amplitude, feathered edges.
for _ in range(8):
    x,y=rng.uniform(120,W-120),rng.uniform(150,H-150)
    a,b=rng.uniform(30,100),rng.uniform(35,110)
    poly=[(x+math.cos(i*math.tau/11)*a*rng.uniform(.85,1.15),y+math.sin(i*math.tau/11)*b*rng.uniform(.85,1.15)) for i in range(11)]
    pd.polygon(poly,fill=rng.randint(80,175))
# Paired skid / braking traces; tapered, curved and broken at their ends.
for i in range(6):
    x0=rng.uniform(200,W-210); y0=rng.uniform(155,H-430); span=rng.uniform(180,420)
    bend=rng.uniform(-105,105)
    for off in (-64,64):  # ~1.5 m track width
        for j in range(64):
            t=j/64; u=(j+1)/64
            taper=math.sin(math.pi*t)**.48
            x=lambda p:x0+off+bend*p*p+18*math.sin(p*math.pi)
            y=lambda p:y0+p*span
            if rng.random()>.09:
                rd.line([(x(t),y(t)),(x(u),y(u))],fill=int((80+rng.random()*90)*taper),width=max(1,int(15*taper)))
                if rng.random()<.42: rd.line([(x(t)-3,y(t)),(x(u)-3,y(u))],fill=int(130*taper),width=2)
# Packed map RGB (crack, seal, rubber); patch in separate alpha is valid
# but PNG alpha premultiplication is platform-dependent, so use RGB only and
# combine feathered patch with the seal channel.
seal=Image.fromarray(np.maximum(np.array(seal.filter(ImageFilter.GaussianBlur(.65))),np.array(patch.filter(ImageFilter.GaussianBlur(2.6)))*.46).astype('uint8'))
road=Image.merge('RGB',(crack.filter(ImageFilter.GaussianBlur(.3)),seal,rubber.filter(ImageFilter.GaussianBlur(.75))))
road.save(OUT/'road-wear.png',optimize=True)
road.resize((512,1024),Image.Resampling.LANCZOS).save(OUT/'road-wear-mobile.png',optimize=True)
# Fine arc-shaped polishing marks, all non-colour scalar data. Narrow
# stroke coverage and variable depth, never opaque white albedo scratches.
size=512
scratch=Image.new('L',(size,size)); dr=ImageDraw.Draw(scratch)
for _ in range(115):
    x,y=rng.uniform(12,size-12),rng.uniform(12,size-12)
    l=rng.uniform(8,43); a=rng.uniform(0,math.tau); curvature=rng.uniform(-.6,.6)
    pts=[(x+math.cos(a)*l*t+math.sin(a)*curvature*l*t*t,y+math.sin(a)*l*t-math.cos(a)*curvature*l*t*t) for t in (0,.25,.5,.75,1)]
    dr.line(pts,fill=rng.randint(65,185),width=1)
scratch=scratch.filter(ImageFilter.GaussianBlur(.38))
scratch.convert('RGB').save(OUT/'clearcoat-micro.png',optimize=True)
print('generated',*[str(p) for p in OUT.glob('*.png')])
