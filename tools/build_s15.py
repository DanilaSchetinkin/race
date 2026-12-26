"""Blender 5, run from project root with --background --factory-startup -P tools/build_s15.py.
Optional -- absolute/path/to/scene.blend. Distances are metres, +Y points rearward.
Reuse the instruments, cage and seats of the local Night build, not the scanned shell.
"""
from pathlib import Path
from math import sin, cos, pi, sqrt, exp, atan2, hypot
import sys
import bpy
import bmesh
from mathutils import Vector as V, Matrix

root = Path.cwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / 'public/models/s15/s15-night.glb'))
for o in list(bpy.context.scene.objects):
    if o.name.startswith(('Cockpit ', 'Driver_', 'Steering ', 'Tach ', 'Speed ', 'Fuel ', 'Plate')):
        if o.name=='Plate':
            w=o.matrix_world.copy()
            o.parent=None
            o.matrix_world=w
        continue
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.outliner.orphans_purge(do_recursive=True)

def finish(name, rgb, metal=0, rough=.35, glow=0, alpha=1, coat=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    c=tuple((int(rgb[i:i+2],16)/255)**2.2 for i in [0,2,4])+(1,)
    p=m.node_tree.nodes.get('Principled BSDF')
    for key,v in [('Base Color',c),('Metallic',metal),('Roughness',rough),
                  ('Coat Weight',coat),('Coat Roughness',.115),('Alpha',alpha),
                  ('Emission Color',c),('Emission Strength',glow)]:
        p.inputs[key].default_value=v
    if alpha<1:m.surface_render_method='BLENDED'
    return m

pearl=finish('Moonstone','bcc9dc',.56,.225,coat=.95)
graphite=finish('Graphite','303643',.55,.29,coat=.55)
seal=finish('Rubber seal','101116',0,.56)
shadow=finish('Recess','040508',0,.91)
carbon=finish('Carbon','181c23',.22,.33,coat=.45)
glass=finish('Smoke glass','243449',.34,.095,alpha=.78,coat=.76)
steel=finish('Polished edge','cdd2dd',.88,.18)
alloy=finish('Forged titanium','9496a1',.76,.25,coat=.4)
rubber=finish('Tyre','191b20',.015,.76)
rotor=finish('Rotor','64636a',.67,.42)
caliper=finish('Caliper','c62315',.35,.27)
red=finish('Tail Light Red','ff0712',.05,.23,1.55)
ruby=finish('Optic ruby','8d0310',.29,.17,.13,coat=1)
white=finish('LED White','d6eaff',.08,.14,4)
amber=finish('Amber','ff7910',.31,.2,.6)
reflector=finish('Refractor','94aabc',.52,.14,coat=.7)
lens=finish('Optical cover','71869c',.16,.09,alpha=.18,coat=.84)
group='Shell'
batches={}
def add(mat,verts,faces,smooth=True):
    vs,fs,ss=batches.setdefault((group,mat),([],[],[]))
    n=len(vs)
    vs.extend(verts)
    fs.extend([tuple(n+i for i in f) for f in faces])
    ss.extend([smooth]*len(faces))
def grid(mat,fn,n=28,m=10,smooth=True):
    vs=[fn(i/n,j/m) for i in range(n+1) for j in range(m+1)]
    add(mat,vs,[(a,a+m+1,a+m+2,a+1) for i in range(n) for j in range(m)
               for a in [i*(m+1)+j]],smooth)
def tube(mat,path,r=.004,k=6):
    pts=[V(p) for p in path]
    v=[]; f=[]; side=None
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        side=(d.orthogonal() if side is None else side-side.dot(d)*d).normalized()
        up=d.cross(side)
        v.extend(p+r*(side*cos(2*pi*j/k)+up*sin(2*pi*j/k)) for j in range(k))
        if i:
            for j in range(k):
                a=(i-1)*k+j; b=(i-1)*k+(j+1)%k
                f.append((a,b,b+k,a+k))
    f.extend([tuple(reversed(range(k))),tuple(range(len(v)-k,len(v)))])
    add(mat,v,f)
def line(mat,fn,r=.004,n=32,k=6):
    tube(mat,[fn(i/n) for i in range(n+1)],r,k)
def box(mat,p,size,bevel=.004,rotation=None):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:v.co=V([v.co[j]*size[j] for j in range(3)])
    if bevel:bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(bevel,min(size)*.44),segments=3,affect='EDGES')
    bm.verts.index_update()
    add(mat,[V(p)+(rotation @ v.co if rotation else v.co) for v in bm.verts],
        [tuple(v.index for v in f.verts) for f in bm.faces],False)
    bm.free()
def ell(mat,p,d,n=20,m=9):
    grid(mat,lambda u,v:(p[0]+d[0]*cos(u*2*pi)*sin(v*pi),p[1]+d[1]*sin(u*2*pi)*sin(v*pi),p[2]+d[2]*cos(v*pi)),n,m)
def smooth(a,b,x):
    t=min(1,max(0,(x-a)/(b-a)))
    return t*t*(3-2*t)
def gauss(x):return exp(-x*x)
def mix(a,b,t):return a+(b-a)*t
def curve(seq,t):
    # Hermite interpolation with one shared tangent at each station.
    if t<=seq[0][0]:return seq[0][1]
    if t>=seq[-1][0]:return seq[-1][1]
    i=next(i for i in range(len(seq)-1) if seq[i+1][0]>=t)
    a,b=seq[i]; c,d=seq[i+1]; e,f=seq[max(0,i-1)];g,h=seq[min(len(seq)-1,i+2)]
    u=(t-a)/(c-a)
    return mix(b,d,u*u*(3-2*u))+u*(1-u)*(c-a)*((1-u)*(d-f)/(c-e)-u*(h-b)/(g-a))

# The shoulder, sill, hood and wheel returns share the same longitudinal surface.
front=-2.355
rear=2.352
axles=(-1.378,1.403)
def width(y):
    return curve([(front,.912),(-2.01,.961),(-1.4,.986),(-.78,.945),(-.15,.924),(.56,.951),(1.36,1.005),(1.92,.985),(rear,.924)],y)
def high(y):
    return curve([(front,.766),(-2.14,.795),(-1.46,.86),(-.91,.918),(-.44,.926),(.49,.939),(1.58,.971),(2.03,.984),(rear,.955)],y)
def face_y(y,x,z):
    # Wrap bumpers around the front and rear corners.
    t=smooth(1.82,2.38,abs(y))
    f=abs(x)/width(y)
    reach=(.126*f*f+.192*f**7 if y<0 else .078*f*f+.16*f**7)
    lip=.026*gauss((z-.53)/.078)+.021*gauss((z-.155)/.037)-.039*gauss((z-.26)/.092)
    lip-=.024*smooth(high(y)-.048,high(y)+.004,z)
    return y+(1 if y>0 else -1)*t*(lip-reach)
def arch(y):
    return min(abs(y-axles[0]),abs(y-axles[1]))
def bottom(y):
    a=arch(y)
    if a<.377:return .351+sqrt(.377**2-a*a)
    return .124+.227*(1-smooth(.377,.394,a))
def sx(y,z):
    h=high(y);a=arch(y)
    flare=.046*gauss((hypot(a,z-.352)-.398)/.088)
    waist=.016*gauss((z-h+.101)/.028)-.012*gauss((z-h+.186)/.074)
    return width(y)+flare+waist-.041*smooth(.46,.13,z)-.057*smooth(h-.087,h,z)
def flank(s,y,z,out=0):
    x=s*(sx(y,z)+out)
    return V((x,face_y(y,x,z),z))
def deck(x,y):
    h=high(y)
    r=abs(x)/sx(y,h)
    crown=(1-r*r)*(.032-.03*smooth(-.85,-1.92,y))
    ridge=.017*gauss((r-.76)/.105)*smooth(-.7,-1.2,y)
    z=h+crown+ridge-.012*r**10
    z=mix(z,h,smooth(.87,1,r))
    return V((x,face_y(y,x,z),z))
def deck_uv(y,t):return deck(sx(y,high(y))*t,y)
# The cowl and rear parcel shelf stop at the glass, leaving the cockpit open.
for a,b in [(front,-.836),(1.495,rear)]:
    grid(pearl,lambda u,v:deck_uv(mix(a,b,v),2*u-1),54,34)
for s in [-1,1]:
    grid(pearl,lambda u,v:deck_uv(mix(-.836,1.495,v),s*(.864+.136*u)),7,52)
    stations=[mix(front,rear,i/156) for i in range(157)]
    for axle in axles:
        stations.extend(axle+.377*cos(i*pi/42) for i in range(43))
        stations.extend(axle+q*d for q in [-1,1] for d in [.379,.382,.386,.390,.394])
    stations=sorted(set(stations))
    def surface(y,t):
        h=high(y);b=bottom(y)
        return flank(s,y,h-(h-b)*t**1.55)
    grid(pearl,lambda u,v:surface(stations[round(u*(len(stations)-1))],v),len(stations)-1,34)
    for axle in axles:
        ys=[y for y in stations if abs(y-axle)<.404]
        points=[flank(s,y,bottom(y)) for y in ys]
        linepts=[p+V((s*.001,0,.002)) for p in points]
        tube(pearl,linepts,.009)
        grid(shadow,lambda u,v:points[round(u*(len(ys)-1))]-V((s*.51*v,0,.016*v)),len(ys)-1,2)
        box(shadow,(s*.64,axle,.392),(.08,.81,.65),.027)
    # Sills, door shuts, handle and bonnet cut lines
    grid(pearl,lambda u,v:flank(s,mix(-.984,1.007,u),.109+.116*v,.054*(1-v)**3+.006),56,9)
    for a,b in [(front,-1.774),(1.799,rear)]:
        grid(pearl,lambda u,v:flank(s,mix(a,b,u),.102+.13*v,.034*(1-v)**3+.003),26,8)
        line(carbon,lambda u:flank(s,mix(a,b,u),.098,.032),.016)
    line(carbon,lambda u:flank(s,mix(-.993,1.01,u),.109,.056),.018)
    cuts=[(-.785,.879),(-.803,.745),(-.793,.58),(-.762,.306),(-.726,.225),(-.66,.214),(.615,.214),(.695,.244),(.746,.366),(.795,.756),(.799,.915)]
    line(seal,lambda t:flank(s,mix(-.677,.637,t),.228,.009),.0035)
    tube(seal,[flank(s,mix(a,c,i/8),mix(b,d,i/8),.003) for (a,b),(c,d) in zip(cuts,cuts[1:]) for i in range(8)],.0037)
    ell(graphite,flank(s,.601,.758),(.011,.095,.026))
    box(pearl,flank(s,.596,.765,.015),(.026,.161,.021),.009)
    line(seal,lambda u:deck_uv(mix(front,-.905,u),s*mix(.382,.738,u)),.0034)
    line(seal,lambda u:deck_uv(mix(1.64,rear,u),s*mix(.678,.596,u)),.003)
    line(seal,lambda u:flank(s,mix(1.86,2.344,u),.628+.011*u),.0032)
    if s==1:
        line(seal,lambda u:flank(s,1.795+.088*cos(2*pi*u),.774+.088*sin(2*pi*u),.002),.003)
box(shadow,(0,0,.143),(1.52,4.27,.064))

# Bumpers on the same perimeter as the side panels.
def cap(end,t,z,offset=0):
    x=t*sx(end,z)
    return V((x,face_y(end,x,z)+(1 if end>0 else -1)*offset,z))
def at(end,x,z,out=0):return cap(end,x/sx(end,z),z,out)
for end in [front,rear]:
    def fascia(u,v):
        t=2*u-1
        rim=deck_uv(end,t)
        z=mix(.124,rim.z,v)
        x=mix(sx(end,z)*t,rim.x,smooth(high(end)-.01,rim.z,z))
        return at(end,x,z)
    grid(pearl,fascia,84,48)
    grid(carbon,lambda u,v:cap(end,(2*u-1)*1.018,.085+v*.046,.036-.03*v),72,5)
    line(carbon,lambda u:cap(end,(2*u-1)*1.018,.091,.037),.013,68)
    line(seal,lambda u:cap(end,2*u-1, .622 if end>0 else .561,.002),.0032,62)
def opening(end,left,right,base,top,m,off=.006,edge=seal,r=.009,n=32):
    def p(u,v,zoff=0):
        x=mix(left,right,u) if not callable(left) else mix(left(v),right(v),u)
        z=mix(base(u),top(u),v)
        return at(end,x,z,off+zoff)
    grid(m,p,n,12)
    if edge:
        for i in [0,1]:
            line(edge,lambda u:p(u,i,.002),r,n)
            line(edge,lambda v:p(i,v,.002),r,10)
    return p
group='Nose'
opening(front,lambda v:-.49+.081*v,lambda v:.49-.081*v,lambda u:.165+.009*(2*u-1)**2,lambda u:.485-.018*(2*u-1)**2,shadow,.006,carbon,.016)
for i in range(13):
    z=.197+.0202*i
    line(rotor,lambda u:at(front,(u-.5)*.775,z,.014),.005,14,4)
for i in range(-10,11):
    line(graphite,lambda u:at(front,i*.039,.188+.266*u,.022),.003,9,4)
opening(front,-.296,.296,lambda u:.593-.018*sin(pi*u),lambda u:.675+.015*sin(pi*u),shadow,.008,carbon,.009)
for i in [-1,1]:
    line(steel,lambda u:at(front,i*.028*(1-u),.67-u*.069,.028),.006,5)
for s in [-1,1]:
    opening(front,lambda v:s*(.58-.075*v),lambda v:s*(.849-.034*v),
        lambda u:.18+.036*u,lambda u:.442+.034*u,shadow,.007,carbon,.012)
    for j in range(3):
        line(graphite,lambda u:at(front,s*(.57+.245*u),.239+.064*j+.027*u,.021),.012,18)
    line(carbon,lambda u:at(front,s*(.55+.33*u),.137+.045*u*u,.049),.024)
    light=opening(front,lambda v:s*(.294+.077*v),lambda v:s*(.848-.012*v),
        lambda u:.573+.057*u+.007*sin(pi*u),lambda u:.694+.067*u+.019*sin(pi*u),graphite,.009,seal,.009)
    for n,(x,z,r) in enumerate([(.454,.648,.042),(.585,.675,.049),(.712,.695,.041)]):
        for radius,mt,offset in [(r,steel,.016),(r*.8,shadow,.022),(r*.61,reflector,.026),(r*.36,white,.032)]:
            grid(mt,lambda u,v:at(front,s*(x+radius*v*cos(2*pi*u)),z+radius*v*sin(2*pi*u),offset+.005*(1-v*v)),24,3)
        line(white,lambda u:at(front,s*(x+.88*r*cos(2*pi*u)),z+.88*r*sin(2*pi*u),.025),.003,26)
    line(white,lambda u:light(u,.113,.029),.005)
    line(amber,lambda u:light(.87+.115*u,.43+.28*u,.028),.009,10)
    grid(lens,lambda u,v:light(u,v,.031),30,8)
    # Brake cooling channels behind the front arches.
    for j in range(3):
        line(graphite,lambda u:flank(s,-.934+.026*j+.03*u,.43+.181*u,.007),.009,10)
    line(amber,lambda u:flank(s,-1.929+.081*u,.606,.008),.009,10)
group='Tail'
for s in [-1,1]:
    # Smoked housing, double bent light guides, directional cells and reverse lens.
    lamp=opening(rear,lambda v:s*(.305-.018*v),lambda v:s*(.913-.008*v),
        lambda u:.699+.061*u**3,lambda u:.861+.027*u+.016*sin(pi*u),ruby,.012,seal,.009,48)
    grid(carbon,lambda u,v:lamp(.016+u*.965,.08+v*.84,.006),48,8)
    for j in range(2):
        line(red,lambda u:lamp(.042+.927*u,.207+.191*j+.197*u**5,.019),.013,42,8)
    line(red,lambda u:lamp(.042+.927*u,.814+.026*u,.017),.006,40)
    for i in range(16):
        t=.356+.0345*i
        line(ruby if i<11 else amber,lambda u:lamp(t+.019*u,.55+.167*u,.018),.007,4)
    grid(reflector,lambda u,v:lamp(.06+.212*u,.53+.18*v,.015),10,4)
    grid(lens,lambda u,v:lamp(u,v,.032),44,10)
    line(ruby,lambda u:at(rear,s*(.65+.175*u),.338+.018*u,.008),.017,20)
    # Burnished exhaust with a dark bore.
    for a,b,r,m in [(2.17,2.426,.077,steel),(2.42,2.455,.08,graphite),(2.45,2.458,.077,steel)]:
        grid(m,lambda u,v:(s*.50+r*cos(2*pi*u),mix(a,b,v),.19+r*sin(2*pi*u)),36,2)
    grid(shadow,lambda u,v:(s*.50+.071*v*cos(2*pi*u),2.454,.19+.071*v*sin(2*pi*u)),40,1)
    line(steel,lambda u:(s*.5+.075*cos(2*pi*u),2.458,.19+.075*sin(2*pi*u)),.0045,40)
opening(rear,-.42,.42,lambda u:.125,lambda u:.249-.03*(2*u-1)**4,carbon,.012,carbon,.009)
for j in range(-2,3):
    box(graphite,(j*.165,2.307,.145),(.014,.19,.146),.005)
opening(rear,-.239,.239,lambda u:.33,lambda u:.528+.018*sin(pi*u),graphite,.007,carbon,.007)
plate=bpy.data.objects['Plate']
plate.location+=V((0,2.389-sum((plate.matrix_world@V(v)).y for v in plate.bound_box)/8,.006))
for s in [-1,1]:ell(steel,(s*.143,2.409,.481),(.006,.005,.006),10,6)
# A small recessed plate surround and separate deck trim
box(carbon,(0,2.369,.437),(.39,.039,.159),.014)
line(graphite,lambda u:at(rear,(u-.5)*.546,.693,.012),.007)
line(steel,lambda u:(.047*cos(u*2*pi),2.369,.809+.042*sin(u*2*pi)),.006)
box(steel,(0,2.376,.81),(.112,.009,.019))
line(red,lambda u:at(rear,(u-.5)*.349,.91,.012),.009)
badge=bpy.data.curves.new('Deck badge','FONT')
badge.body='S  I  L  V  I  A'
badge.align_x='CENTER'; badge.align_y='CENTER'; badge.shear=.17
badge.size=.043; badge.extrude=.001; badge.bevel_depth=.0006; badge.resolution_u=4
badge.materials.append(graphite)
label=bpy.data.objects.new('Deck badge',badge)
bpy.context.collection.objects.link(label)
label.location=(0,2.358,.726)
label.rotation_euler=(pi/2,0,pi)
bpy.context.view_layer.objects.active=label
bpy.ops.object.select_all(action='DESELECT')
label.select_set(True)
bpy.ops.object.convert(target='MESH')
# A swept, low pedestal wing follows the curve of the decklid.
group='Wing'
for s in [-1,1]:
    for j in [0,1]:
        grid(graphite,lambda u,v:(s*(.576+.119*v+.014*j),2.018+.222*u+.082*v-.05*u*v,.969+.18*v+.019*u),8,4)
    box(carbon,(s*.583,2.132,.986),(.067,.276,.023),.007)
    box(graphite,(s*.946,2.259,1.151),(.019,.267,.119),.008,Matrix.Rotation(.116,3,'X'))
def blade(t,a):
    return (.949*t,2.261-.127*t*t+.123*cos(a),1.163+.017*cos(a)+.019*sin(a)-.024*t*t)
grid(carbon,lambda u,v:blade(2*u-1,2*pi*v),38,16)
line(steel,lambda u:blade(2*u-1,.24),.0025)

# Glazing and pillars. A single shared boundary around each opening.
group='Greenhouse'
def roof(t,w):
    return V((w*(.653+.038*sin(pi*t)),.016+.936*t+.068*w*w*(1-2*t),
              1.324+.047*sin(pi*t)-.036*w*w-.027*w**10-.009*t))
def windshield(t,w,u):
    y=mix(-.961,1.683,t)+(.17-.317*t)*w*w
    p=deck(.825*w,y)
    return p.lerp(roof(t,w),u)+V((.016*w,(t*2-1)*.025,.036))*sin(pi*u)
def window(t,u,s):
    p=windshield(0,s,u).lerp(windshield(1,s,u),t)
    return p+V((s*(.019+.026*u),0,.012+.036*u))*sin(pi*t)
grid(pearl,lambda u,v:roof(v,u*2-1),36,25)
for t in [0,1]:
    border=.946-.136*t
    grid(glass,lambda u,v:windshield(t,(2*u-1)*border,v),38,16)
    for u in [0,1]:line(seal,lambda v:windshield(t,(2*v-1)*border,u),.011)
    for s in [-1,1]:
        grid(pearl,lambda u,v:windshield(t,s*mix(border,1,u),v),6,20)
        line(seal,lambda u:windshield(t,s*border,u),.008)
    if t:
        for j in range(1,11):
            line(graphite,lambda u:windshield(1,(2*u-1)*.786,j/12),.001,18,4)
for s in [-1,1]:
    def pane(t,u):return window(t,u,s)
    grid(glass,lambda t,u:pane(.028+.785*t,u),36,14)
    for a,b,mt in [(0,.028,pearl),(.612,.635,carbon),(.813,1,pearl)]:
        grid(mt,lambda t,u:pane(mix(a,b,t),u)+V((s*.004,0,0)),8,16)
    for end in [.028,.612,.635,.813]:
        line(seal,lambda u:pane(end,u),.008)
    for end in [0,1]:
        line(pearl,lambda t:pane(t,end),.018)
        line(seal,lambda t:pane(.028+.785*t,.045+.904*end),.009)
    grid(pearl,lambda t,u:pane(t,0).lerp(flank(s,mix(-.791,1.536,t),high(mix(-.791,1.536,t))),u),46,4)
    tube(carbon,[pane(.09,.096),(s*.996,-.573,1.003)],.027)
    ell(carbon,(s*1.012,-.595,1.031),(.123,.076,.058))
    ell(pearl,(s*1.012,-.615,1.049),(.12,.066,.049))
    ell(reflector,(s*1.013,-.536,1.034),(.091,.018,.041))
    for j in [0,1]:
        line(seal,lambda u:windshield(0,-.8+j*.83+.717*u,.056+.025*u)+V((0,-.009,.008)),.006)

# Lathed sidewalls, channels and rims. Calipers stay fixed in the steering rig.
def lathe(mat,profile,n=56):
    for j in range(len(profile)-1):
        a,b=profile[j];c,d=profile[j+1]
        grid(mat,lambda u,v:(side*mix(a,c,v),mix(b,d,v)*cos(2*pi*u),mix(b,d,v)*sin(2*pi*u)),n,1)
pivots={}
for axle,y in enumerate(axles):
    for side in [-1,1]:
        group='wheel_'+('f' if not axle else 'r')+('l' if side<0 else 'r')
        pivot=bpy.data.objects.new(group,None)
        bpy.context.collection.objects.link(pivot)
        pivot.location=(side*(.869 if not axle else .891),y,.351)
        pivots[group]=pivot
        tread=[(-.132,.247),(-.143,.297),(-.138,.321),(-.13,.34),(-.104,.351)]
        for x in [-.076,-.023,.023,.076]:
            tread.extend([(x-.005,.351),(x-.004,.343),(x+.004,.343),(x+.005,.351)])
        tread.extend([(.103,.351),(.125,.344),(.138,.331),(.144,.312),(.144,.294),(.14,.269),(.134,.253)])
        lathe(rubber,tread)
        lathe(seal,[(.143,.297),(.146,.299),(.144,.303)])
        lathe(graphite,[(-.126,.25),(-.126,.224),(.135,.224)])
        lathe(steel,[(.139,.225),(.151,.244),(.147,.256),(.133,.258),(.131,.246),(.115,.234),(.094,.229)])
        lathe(rotor,[(.039,.061),(.039,.198),(.024,.198)])
        lathe(graphite,[(.048,.014),(.048,.086),(.037,.087)])
        for k in range(30):
            a=2*pi*k/30
            for r in [.17,.186]:
                grid(shadow,lambda u,v:(side*.04,r*cos(a)+.004*v*cos(u*2*pi),r*sin(a)+.004*v*sin(u*2*pi)),7,1)
        for k in range(6):
            a=2*pi*(k+.5)/6
            # Swept, concave spoke with a diamond-cut edge.
            for q in [-1,1]:
                def spoke(t,u):
                    r=.047+.187*t
                    w=.016-.007*t
                    b=a+q*(.153*t+.057)
                    f=.093+.042*sin(t*2.15)+.018*cos(u*2*pi)
                    return (f*side,r*cos(b)-w*sin(2*pi*u)*sin(b),r*sin(b)+w*sin(2*pi*u)*cos(b))
                grid(alloy,spoke,8,8)
        lathe(alloy,[(.114,.01),(.117,.067),(.104,.074),(.06,.069)],32)
        lathe(carbon,[(.124,0),(.124,.035),(.11,.035)],28)
        lathe(steel,[(.125,.029),(.126,.034)],28)
        for k in range(5):
            a=2*pi*k/5
            pt=V((side*.119,.051*cos(a),.051*sin(a)))
            tube(steel,[pt,pt+V((side*.012,0,0))],.009,6)
        box(caliper,(side*.064,.162 if not axle else -.162,0),(.049,.074,.164),.019)

for (key,mat),(verts,faces,flags) in batches.items():
    name=key+' '+mat.name
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(mat)
    mesh.polygons.foreach_set('use_smooth',flags)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    if key in pivots:obj.parent=pivots[key]
bpy.context.view_layer.update()
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index('--')+1],compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'public/models/s15/s15-moon.glb'),export_format='GLB',export_animations=False,export_yup=True)

