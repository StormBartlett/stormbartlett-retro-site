"""Photographs the workstation's wet parts for build_hardware.py. Slow (a few minutes of Cycles), so its pictures
are kept in assets/blender/baked and only need another run when the layout or the lighting changes:
  blender -b --python assets/blender/bake_card.py [-- --only card,cpu --samples 64]

Neither of the site's renderers has reflections, refraction or normal maps. Everything those give a real
block (nickel under polished acrylic, O-ring cord, microfins, contact shadows) is rendered here once, from
close to the direction visitors look from, and projected onto light geometry. Coolant and lights stay live.
Construction follows real full-cover blocks: EK Quantum Vector3 for the RTX 5090, Corsair Hydro X XG7.
"""
import sys, numpy as np, random
from pathlib import Path
here=Path(__file__).resolve().parent
argv=sys.argv; sys.argv=argv[:1]
exec((here/'build_hardware.py').read_text().split('\ndef classic()')[0].replace("output.mkdir(parents=True, exist_ok=True)","pass"))
extra=argv[argv.index('--')+1:] if '--' in argv else []
only=extra[extra.index('--only')+1].split(',') if '--only' in extra else list(SHOTS)
samples=int(extra[extra.index('--samples')+1]) if '--samples' in extra else 256
out=here/'baked'; out.mkdir(exist_ok=True)
random.seed(5090); reset()

# --- Finishes -----------------------------------------------------------------------------------------
def shader(name,color,rough,metal=0,**extra):
    m=mat(name,color,rough,metal); q=m.node_tree.nodes['Principled BSDF']
    for key,value in extra.items(): q.inputs[key.replace('_',' ')].default_value=value
    M[name]=m; return m
def grain(m,scale,strength,stretch=(1,1,1)):
    """Fine surface texture: brushing when stretched, sandblasting when not."""
    t=m.node_tree; q=t.nodes['Principled BSDF']; c=t.nodes.new('ShaderNodeTexCoord'); g=t.nodes.new('ShaderNodeMapping'); n=t.nodes.new('ShaderNodeTexNoise'); b=t.nodes.new('ShaderNodeBump')
    g.inputs['Scale'].default_value=stretch; n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=3; b.inputs['Strength'].default_value=strength; b.inputs['Distance'].default_value=.002
    t.links.new(c.outputs['Object'],g.inputs[0]); t.links.new(g.outputs[0],n.inputs[0]); t.links.new(n.outputs[0],b.inputs['Height']); t.links.new(b.outputs[0],q.inputs['Normal']); return m
grain(shader('nickel','cfd0cf',.13,1),60,.10,(1,1,1)); grain(shader('brushed','b9bcc0',.27,1),40,.35,(1,1,40))
grain(shader('gunmetal','4d525a',.32,.9),70,.30,(1,1,30))
grain(shader('anodised','17181b',.34,.85),70,.30,(1,1,30)); shader('acetal','0c0d0f',.30); shader('cord','060607',.55); shader('screw','101114',.28,.8)
shader('mask','07090b',.36); grain(M['mask'],160,.05); shader('copper trace','151a1d',.42,.2); shader('choke','23262a',.55); shader('ferrite','34373c',.62); shader('chip','0e0f11',.42)
shader('can','c9ccd0',.25,1); shader('gold','caa24a',.25,1); shader('solder','b4b8bd',.3,1); shader('print','c9cdd2',.5); shader('white wall','e9ecee',.5); shader('sleeve','101114',.75); shader('sleeve light','c4c8cd',.75)
shader('fan','0b0c0e',.5); shader('socket','2a2d31',.4,.6)
def clear(name,tint=(1,1,1,1)):
    """Acrylic that lets the lamps through: without caustics, plain glass would shade everything beneath it black."""
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); o=t.nodes.new('ShaderNodeOutputMaterial'); g=t.nodes.new('ShaderNodeBsdfGlass'); s=t.nodes.new('ShaderNodeBsdfTransparent'); x=t.nodes.new('ShaderNodeMixShader'); l=t.nodes.new('ShaderNodeLightPath')
    g.inputs['IOR'].default_value=1.49; g.inputs['Roughness'].default_value=.0; g.inputs['Color'].default_value=tint; s.inputs[0].default_value=(.93,.95,.96,1)
    either=t.nodes.new('ShaderNodeMath'); either.operation='MAXIMUM'; t.links.new(l.outputs['Is Shadow Ray'],either.inputs[0]); t.links.new(l.outputs['Is Diffuse Ray'],either.inputs[1])
    t.links.new(either.outputs[0],x.inputs[0]); t.links.new(g.outputs[0],x.inputs[1]); t.links.new(s.outputs[0],x.inputs[2]); t.links.new(x.outputs[0],o.inputs[0]); M[name]=m; return m
clear('acrylic',(.975,.99,1,1))
def lamp(name,color,strength):
    m=bpy.data.materials.new(name); m.use_nodes=True; q=m.node_tree.nodes['Principled BSDF']; q.inputs['Base Color'].default_value=(0,0,0,1); q.inputs['Emission Color'].default_value=(*rgb(color),1); q.inputs['Emission Strength'].default_value=strength; M[name]=m; return m

# --- Building blocks ----------------------------------------------------------------------------------
layers={}
def layer(name): 
    layers[name]=o=empty('layer '+name); return o
# Meshes without operators: this scene has thousands of parts, and every bpy.ops call walks all of them.
def rounding(o,width,seg=2):
    b=o.modifiers.new('Edge','BEVEL'); b.width=width; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=math.radians(40); return o
def box(name,pos,size,material,parent,bevel=.008,seg=2,rotation=None):
    o=boxes(name,[((0,0,0),size)],material,parent,pos,rotation)
    return rounding(o,min(bevel,min(size)*.45),seg) if bevel else o
def cyl(name,pos,radius,depth,material,axis='z',parent=None,verts=32):
    turn={'x':(0,math.pi/2,0),'y':(-math.pi/2,0,0),'z':None}[axis]
    return prism(name,[(radius*math.cos(i*math.tau/verts),radius*math.sin(i*math.tau/verts)) for i in range(verts)],depth,material,parent,pos,turn)
def torus(name,pos,radius,tube,material,axis='z',parent=None):
    n,k=128,14; verts=[((radius+tube*math.cos(b*math.tau/k))*math.cos(a*math.tau/n),(radius+tube*math.cos(b*math.tau/k))*math.sin(a*math.tau/n),tube*math.sin(b*math.tau/k)) for a in range(n) for b in range(k)]
    faces=[(a*k+b,((a+1)%n)*k+b,((a+1)%n)*k+(b+1)%k,a*k+(b+1)%k) for a in range(n) for b in range(k)]
    return solid(name,verts,faces,material,parent,pos,{'x':(0,math.pi/2,0),'y':(-math.pi/2,0,0),'z':None}[axis],80)
def slab(name,outline,z0,z1,material,parent,bevel=.02,seg=3):
    o=prism(name,outline,z1-z0,material,parent,(0,0,(z0+z1)/2),smooth=30)
    if bevel: b=o.modifiers.new('Polished edge','BEVEL'); b.width=bevel; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=math.radians(40)
    return o
def turned(outline,r):
    """Rounds the corners of an outline."""
    pts=[Vector(p) for p in outline]; res=[]
    for i,p in enumerate(pts):
        a,b=pts[i-1],pts[(i+1)%len(pts)]; k=min(r,(a-p).length*.45,(b-p).length*.45); s=p+(a-p).normalized()*k; e=p+(b-p).normalized()*k
        for j in range(6): t=j/5; res.append(tuple(s*(1-t)**2+p*2*t*(1-t)+e*t*t))
    return res
def pockets(channels,extra,z0,z1):
    """One cutter for every milled channel: round-ended runs, joined."""
    parts=[]
    for points,width in channels:
        for a,b in zip(points,points[1:]):
            d=Vector((b[0]-a[0],b[1]-a[1])); n=Vector((-d.y,d.x)).normalized()*width/2; angle=math.atan2(d.y,d.x); ring_=[]
            for c,start in ((b,angle-math.pi/2),(a,angle+math.pi/2)):
                ring_+=[(c[0]+width/2*math.cos(start+math.pi*i/14),c[1]+width/2*math.sin(start+math.pi*i/14)) for i in range(15)]
            parts.append(ring_)
    parts+=extra
    obs=[prism('cut',p,z1-z0,None,None,(0,0,(z0+z1)/2)) for p in parts]
    base=obs[0]
    for o in obs[1:]:
        m=base.modifiers.new('join','BOOLEAN'); m.operation='UNION'; m.solver='EXACT'; m.object=o; bpy.context.view_layer.objects.active=base; bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(o,do_unlink=True)
    return base
def milled(name,outline,z0,z1,channels,extra,depth,parent,bevel=.022):
    """Clear acrylic with its channels cut from below, every edge polished."""
    o=prism(name,outline,z1-z0,'acrylic',None,(0,0,(z0+z1)/2),smooth=30); cut=pockets(channels,extra,z0-.02,z0+depth)
    m=o.modifiers.new('mill','BOOLEAN'); m.operation='DIFFERENCE'; m.solver='EXACT'; m.object=cut; bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(cut,do_unlink=True)
    b=o.modifiers.new('Polished edge','BEVEL'); b.width=bevel; b.segments=3; b.limit_method='ANGLE'; b.angle_limit=math.radians(45)
    o.parent=parent; return o
def cord(name,points,radius,z,parent,closed=True):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; c.bevel_depth=radius; c.bevel_resolution=4; pts=turned(points,.06) if closed else points
    s=c.splines.new('POLY'); s.points.add(len(pts)-1); s.use_cyclic_u=closed
    for p,q in zip(s.points,pts): p.co=(*v3((q[0],q[1],z)),1)
    o=bpy.data.objects.new(name,c); bpy.context.collection.objects.link(o); c.materials.append(M['cord']); c.use_fill_caps=True; o.parent=parent; return o
def hexscrew(x,y,z,parent,r=.042,material='screw'):
    """A button head sunk in its countersink, with a hex socket and a steel stand-off below."""
    torus('countersink',(x,y,z-.004),r*1.22,.006,'acrylic' if material=='screw' else material,parent=parent)
    o=cyl('screw head',(x,y,z+.004),r,.022,material,parent=parent,verts=40); b=o.modifiers.new('round','BEVEL'); b.width=.007; b.segments=3; b.limit_method='ANGLE'
    cyl('screw socket',(x,y,z+.0155),r*.46,.003,'cord',parent=parent,verts=6)
    cyl('stand-off',(x,y,z-.075),r*.62,.13,'can',parent=parent,verts=24)
def inductor(x,y,z,s,parent):
    box('choke',(x,y,z+.028),(s,s,.056),'choke',parent,.012); box('choke lid',(x,y,z+.057),(s*.72,s*.72,.004),'ferrite',parent,.002)
def mosfet(x,y,z,parent): box('mosfet',(x,y,z+.008),(.062,.062,.016),'chip',parent,.004); box('pads',(x,y-.036,z+.003),(.05,.012,.006),'solder',parent,.001)
def capacitor(x,y,z,parent,r=.030,h=.07):
    cyl('capacitor',(x,y,z+h/2),r,h,'can',parent=parent,verts=32).modifiers.new('b','BEVEL').width=.005
    cyl('capacitor print',(x,y,z+h+.0006),r*.80,.001,'chip',parent=parent,verts=32)
def smd(n,box_,z,parent):
    u0,v0,u1,v1=box_; sets={}
    for i in range(n):
        x,y=random.uniform(u0,u1),random.uniform(v0,v1); t=random.random()<.5; s=random.choice((.012,.016,.022)); w,h=(s*2,s) if t else (s,s*2)
        sets.setdefault(random.choice(('chip','gold','choke')),[]).append(((x,y,z+.005),(w*.6,h*.6,.012)))
        for k in (-1,1): sets.setdefault('solder',[]).append(((x+(k*w*.4 if t else 0),y+(0 if t else k*h*.4),z+.005),(w*.2 if t else w*.6,h*.6 if t else h*.2,.0122)))
    for finish_,items in sets.items(): boxes('smd',items,finish_,parent)

# --- The card: PCB, nickel plate, milled acrylic, terminal ------------------------------------------------
P=CARD; card=layer('card'); card.location=v3((P['u'],P['y'],P['w'])); L,H=P['L'],P['H']; pz=-.075
box('PCB',(0,0,pz-.01),(L-.02,H-.02,.02),'mask',card,.004)
slab('Backplate',[(-L/2,-H/2+.1),(-L/2+.1,-H/2),(L/2,-H/2),(L/2,H/2),(-L/2+.1,H/2),(-L/2,H/2-.1)],-.16,-.125,'anodised',card,.006)
for i in range(26):   # traces fanning to the edge
    y=-.60+i*.048; box('trace',(1.13,y,pz+.0004),(.40,.010,.001),'copper trace',card,0); box('trace',(-1.29,y,pz+.0004),(.12,.010,.001),'copper trace',card,0)
for y in (-.46,-.30,-.14,.02,.18): inductor(1.03,y,pz,.135,card)
for y in (-.48,-.40,-.32,-.24,-.16,-.08,0,.08,.16,.24): mosfet(1.155,y,pz,card)
for y in (-.40,-.08): # GDDR7, 14 x 12 mm
    box('GDDR7',(1.275,y,pz+.012),(.12,.145,.024),'chip',card,.004)
for y in (-.24,.10,.20): capacitor(1.28,y,pz,card)
for y in (-.52,-.36,-.20,-.04,.12,.28,.44): capacitor(-1.29,y,pz,card,.034,.08)
smd(70,(.97,-.64,1.34,-.54),pz,card); smd(60,(.95,.30,1.34,.44),pz,card); smd(26,(-1.35,-.62,-1.24,.60),pz,card)
box('Fuse',(1.02,.40,pz+.02),(.10,.05,.04),'chip',card,.005)
# Cold plate with its polished face, a stepped fin island and the split-flow jet.
slab('Cold plate',P['nickel'],-.050,.030,'nickel',card,.010)
fx,fy,fw,fh=P['fins']; box('Fin tray',(fx,fy,.031),(fw,fh,.004),'nickel',card,.001)
n=int((fw-.09)/.0125)
for i in range(n): box('fin',(fx-(fw-.09)/2+i*.0125,fy,.052),(.0048,fh-.05,.040),'nickel',card,0)
cord('Jet cord',[(fx-.055,fy+.20),(fx-.035,fy-.12),(fx,fy-.165),(fx+.035,fy-.12),(fx+.055,fy+.20)],.012,.080,card,False)
fin_pocket=[(fx+a,fy+b) for a,b in rounded(fw+.02,fh+.02,.07,5)]
round_ports=[[(x+.115*math.cos(a*math.pi/18),.47+.115*math.sin(a*math.pi/18)) for a in range(36)] for x,_ in P['ports']]
milled('Acrylic',P['acrylic'],.032,.160,P['channels'],[fin_pocket]+round_ports,.066,card)
cord('O-ring',P['cord'],.0135,.043,card); cord('Island cord',P['island'],.0125,.043,card,False); cord('Neck cord',[(-.15,.42),(-.15,.24)],.0125,.043,card,False)
for x,y in P['screws']: hexscrew(x,y,.158,card)
for x,y in ((-1.16,-.12),(-1.16,.22),(.88,.14)): cyl('Stand-off pin',(x,y,.05),.020,.17,'can',parent=card,verts=24)
# Black trim along the lower edge with the only lettering on the face.
slab('Trim',[(-L/2+.02,-.70),(L/2-.02,-.70),(L/2-.02,-.60),(.98,-.60),(.93,-.635),(-1.14,-.635),(-1.20,-.60),(-L/2+.02,-.60)],-.12,.150,'anodised',card,.008)
text('Lettering','GEFORCE RTX 5090',(1.02,-.668,.1515),.050,'print',card).data.align_x='RIGHT'
text('Block name','FULL COVER  G1/4',(-1.05,-.668,.1515),.028,'print',card).data.align_x='LEFT'
# Terminal: acetal block bolted over the ports.
tx,ty,tz,tw,th,td=P['terminal']; o=box('Terminal',(tx,ty-.04,tz),(tw,th+.08,td),'acetal',card,.03,4)
for x,y in P['ports']:
    cyl('Port seat',(x,y,tz+td/2),.105,.006,'cord',parent=card,verts=48); torus('Port lip',(x,y,tz+td/2+.001),.100,.006,'acetal',parent=card)
for x in (-.56,.26): hexscrew(x,ty,tz+td/2,card,.034)
# 12V-2x6 on the top edge, and the bracket end.
box('12V-2x6 shell',(.66,.62,-.02),(.30,.17,.13),'acetal',card,.010)
for i in range(6):
    for j in range(2): box('12V pin well',(.55+i*.044,.708,-.045+j*.05),(.032,.006,.034),'cord',card,.003)
box('Sense shroud',(.66,.62,.055),(.13,.12,.02),'acetal',card,.005)
box('Bracket',(L/2+.012,0,.02),(.018,H+.10,.40),'brushed',card,.003)
for y in (-.46,-.22,.02,.28): box('Output can',(L/2-.075,y,.0),(.14,.17,.15),'can',card,.012)
for i in range(16): box('edge contact',(-.30+i*.05,-H/2-.025,pz-.01),(.034,.07,.021),'gold',card,0)

# --- Processor block ---------------------------------------------------------------------------------------
c=CPU; cpu=layer('cpu'); cpu.location=v3((c['u'],c['y'],c['w'])); s=c['size']
sq=lambda k,r:[tuple(p) for p in rounded(k,k,r,8)]
slab('CPU frame',sq(s,.12),-.30,-.10,'anodised',cpu,.012); slab('CPU plate',sq(s-.10,.10),-.10,-.055,'nickel',cpu,.008)
for i in range(33): box('cpu fin',(-.20+i*.0125,0,-.035),(.0048,.34,.040),'nickel',cpu,0)
milled('CPU acrylic',sq(s-.06,.11),-.054,.060,[],[[tuple(p) for p in rounded(.56,.60,.12,8)]],.055,cpu,.018)
cord('CPU cord',[(-.31,-.31),(.31,-.31),(.31,.31),(-.31,.31)],.012,-.044,cpu)
for x in (-1,1):
    for y in (-1,1): hexscrew(x*.355,y*.355,.058,cpu,.036)
slab('CPU jet',[(-.23,-.022),(.23,-.022),(.23,.022),(-.23,.022)],-.014,-.004,'can',cpu,.003)
for x in (-1,1): box('Mount arm',(x*.50,0,-.26),(.10,.30,.05),'brushed',cpu,.008); cyl('Mount nut',(x*.50,0,-.21),.045,.07,'can',parent=cpu,verts=24)

# --- Distribution plate ---------------------------------------------------------------------------------------
d=PLATE; dist=layer('plate'); dist.location=v3((d['u'],d['y'],d['w'])); W,Hh=d['W'],d['H']
slab('Plate backing',[tuple(p) for p in rounded(W-.03,Hh-.03,.07,6)],-.16,-.115,'anodised',dist,.006)
milled('Plate acrylic',[tuple(p) for p in rounded(W,Hh,.08,6)],-.113,.020,d['channels'],[],.075,dist,.020)
cord('Plate cord',[(-1.19,-.335),(1.135,-.335),(1.135,.40),(-1.19,.40)],.012,-.103,dist)
for x,y in d['screws']: hexscrew(x,y,.018,dist,.036)
text('Plate name','HYDRO X SERIES',(.88,-.385,.0212),.045,'print',dist)

# --- Motherboard ----------------------------------------------------------------------------------------------
b=layer('board'); b.location=v3((0,0,-.48)); u0=-.24; cz=0
box('Board',(1.10,2.98,-.01),(2.44,3.06,.02),'mask',b,.004)
for i in range(60): box('board trace',(random.uniform(.0,2.2),random.uniform(2.62,4.45),.0004),(random.uniform(.15,.7),.006,.001) if i%2 else (.006,random.uniform(.15,.6),.001),'copper trace',b,0)
smd(420,(-.06,2.62,2.28,4.46),0,b)
box('Socket',(1.30,3.66,.03),(.78,.90,.06),'socket',b,.01)
def finned(name,x,y,w,h,z,n,along):
    box(name+' base',(x,y,z*.35),(w,h,z*.7),'gunmetal',b,.02)
    for i in range(n):
        k=(i+.5)/n-.5; box(name+' fin',(x+(k*w if along=='x' else 0),y+(k*h if along=='y' else 0),z*.75),(w/n*.42 if along=='x' else w-.03,h/n*.42 if along=='y' else h-.03,z*.5),'gunmetal',b,.006)
finned('VRM left',1.93,3.80,.24,1.10,.36,13,'y'); finned('VRM top',1.33,4.40,.92,.20,.36,12,'x')
for i in range(9): inductor(.92+i*.105,4.235,0,.092,b); 
for i in range(9): inductor(1.755,3.34+i*.105,0,.092,b)
for i in range(7): capacitor(.86+i*.10,3.10,0,b,.034,.09)
for i in range(4): capacitor(.70,3.24+i*.10,0,b,.034,.09)
box('IO shroud',(2.17,3.72,.22),(.22,1.46,.44),'gunmetal',b,.04); text('IO mark','Z890',(2.17,3.30,.4412),.075,'print',b,(0,0,math.pi/2))
for i in range(5): box('IO groove',(2.17,3.62+i*.11,.441),(.17,.018,.006),'acetal',b,.002)
for x in RAM['u']:
    box('DIMM slot',(x,3.66,.04),(.075,1.50,.08),'acetal',b,.006)
    for y in (2.93,4.39): box('DIMM latch',(x,y,.10),(.06,.09,.14),'choke',b,.01)
box('M.2 shield',(1.12,2.86,.045),(1.50,.25,.07),'brushed',b,.015)
for i in range(18): box('M.2 groove',(.52+i*.035,2.86,.0805),(.010,.25,.006),'acetal',b,0)
text('M.2 mark','PCIe 5.0  M.2',(1.50,2.86,.0812),.050,'chip',b)
box('24-pin',(-.05,3.34,.07),(.11,.56,.14),'acetal',b,.008)
for i in range(12):
    for j in range(2): box('24-pin well',(-.075+j*.05,3.10+i*.0435,.141),(.034,.030,.004),'cord',b,0)
box('EPS',(2.02,4.44,.07),(.40,.11,.14),'acetal',b,.008)
box('Chipset',(.42,2.66,.05),(.60,.20,.08),'anodised',b,.02)
text('Board mark','STORM  Z890  WATERCOOLED',(.62,3.02,.0012),.030,'print',b,(0,0,0))

# --- Compression fittings, one per axis ------------------------------------------------------------------------
STAGE=(1.0,2.4,.5)
def fitting(axis):
    """`length` runs from the seat at -.10 to the lip at +.10."""
    f=layer('fit_'+axis); f.location=v3(STAGE); turnto={'x':(0,math.pi/2,0),'y':(-math.pi/2,0,0),'z':(0,0,0)}[axis]; inner=empty('turn',(0,0,0),turnto,f)
    def disc(z,r,h,m,bevel=.008):
        o=cyl('ring',(0,0,z),r,h,m,parent=inner,verts=72); k=o.modifiers.new('b','BEVEL'); k.width=bevel; k.segments=3; k.limit_method='ANGLE'; return o
    disc(-.075,.118,.05,'nickel'); disc(-.030,.106,.04,'acetal',.004); disc(.030,.122,.082,'nickel',.010); disc(.088,.104,.034,'nickel',.012)
    for i in range(44):
        a=i*math.tau/44; box('knurl',(.1215*math.cos(a),.1215*math.sin(a),.030),(.007,.007,.056),'screw' if i%2 else 'nickel',inner,.001,rotation=(0,0,a))
    disc(.1055,.078,.004,'cord',.001)
    return f
for axis in 'xyz': fitting(axis)

# --- Light sources: frosted plastic, with LEDs behind it when `power` is up ----------------------------------------
def frosted(name,axis,count,start,length):
    """Bright beads fading into each other along an angle or a line of the object."""
    m=mat(name,'33373d',.36); t=m.node_tree   # smoked: a lit diffuser shows its LEDs, not the room
    q=t.nodes['Principled BSDF']; c=t.nodes.new('ShaderNodeTexCoord'); x=t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(c.outputs['Object'],x.inputs[0])
    def math_(op,a,b=None):
        n=t.nodes.new('ShaderNodeMath'); n.operation=op
        for i,v in enumerate((a,b)):
            if v is None: continue
            if hasattr(v,'links') or not isinstance(v,(int,float)): t.links.new(v,n.inputs[i])
            else: n.inputs[i].default_value=v
        return n.outputs[0]
    # Object space here is Blender's: Three's Y is Z, and its Z is -Y.
    phase=math_('MULTIPLY',math_('ARCTAN2',x.outputs['Z'],x.outputs['X']),count) if axis=='turn' else math_('MULTIPLY',math_('SUBTRACT',x.outputs['Z' if axis=='y' else 'X'],start),math.tau*count/length)
    bead=math_('POWER',math_('ADD',math_('MULTIPLY',math_('COSINE',phase),.5),.5),2.2); strength=math_('ADD',math_('MULTIPLY',bead,1.0),.42)
    power=t.nodes.new('ShaderNodeValue'); power.name='power'; power.outputs[0].default_value=0
    q.inputs['Emission Color'].default_value=(1,1,1,1); t.links.new(math_('MULTIPLY',strength,power.outputs[0]),q.inputs['Emission Strength']); M[name]=m; return m
frosted('frost ring','turn',18,0,0); frosted('frost bar','y',10,0,1.30); frosted('frost edge','x',8,0,1.06)
grain(shader('spreader','868c94',.30,.95),70,.30,(1,1,30)); shader('blade','1a1d21',.26,0); shader('painted','15171a',.40,.25); grain(M['painted'],220,.10); shader('fins','3b3f45',.34,.85); shader('rubber pad','0a0b0c',.8); shader('black liquid','000000',1)

# --- Fan: frame, bore with its struts, a slim diffuser ring; and the impeller on its own ---------------------------
f=layer('fan'); f.location=v3((FANS['u'],2.22,FANS['w'])); S=FANS['size']; bore,ring_r=FANS['bore'],FANS['ring']
frame=prism('Frame',[tuple(p) for p in rounded(S,S,.09,8)],.25,'painted',None); hole=cyl('hole',(0,0,0),bore+.036,.40,None,verts=128); cut_=frame.modifiers.new('bore','BOOLEAN'); cut_.object=hole; cut_.solver='EXACT'; bpy.context.view_layer.objects.active=frame; bpy.ops.object.modifier_apply(modifier='bore'); bpy.data.objects.remove(hole,do_unlink=True)
rounding(frame,.012,3); frame.parent=f
torus('Ring seat',(0,0,.105),ring_r+.020,.012,'acetal',parent=f); d_=torus('Diffuser',(0,0,.112),ring_r,.0165,'frost ring',parent=f)
torus('Inner lip',(0,0,.098),bore-.004,.010,'painted',parent=f)
for i in range(4):
    a_=math.pi/4+i*math.pi/2; o=box('Strut',(.32*math.cos(a_),.32*math.sin(a_),-.09),(.50,.045,.03),'painted',f,.008,rotation=(0,0,a_))
cyl('Motor',(0,0,-.09),.15,.04,'painted',parent=f,verts=48); box('Shroud floor',(0,0,-.118),(1.12,1.12,.006),'cord',f,0)
for i in range(60): box('Core behind',(-.55+i*.0186,0,-.112),(.003,1.05,.008),'fins',f,0)
for x in (-.525,.525):
    for y in (-.525,.525):
        cyl('Pad',(x,y,.118),.062,.022,'rubber pad',parent=f,verts=32); hexscrew(x,y,.130,f,.036)
spill=layer('spill'); spill.location=f.location   # stands in for the turning blades while the light is measured
o=prism('Blurred blades',[(.52*math.cos(i*math.tau/96),.52*math.sin(i*math.tau/96)) for i in range(96)],.02,'blade',spill,(0,0,.045))
turning=layer('blades'); turning.location=v3((FANS['u'],2.22,FANS['w']+.055)); verts,faces=impeller(40,16); o=solid('Impeller',verts,faces,'blade',turning,outward=False,smooth=70); t_=o.modifiers.new('thickness','SOLIDIFY'); t_.thickness=.012; rounding(o,.004,2)
hub=cyl('Hub',(0,0,.028),.135,.10,'blade',parent=turning,verts=72); rounding(hub,.018,4); torus('Hub ring',(0,0,.074),.095,.004,'can',parent=turning); cyl('Hub badge',(0,0,.0795),.080,.004,'anodised',parent=turning,verts=48); text('Hub mark','S',(0,0,.0822),.085,'print',turning)

# --- Memory -------------------------------------------------------------------------------------------------------
ram=layer('ram'); ram.location=v3((0,0,0))
for x in RAM['u']:
    y=RAM['y']; box('Module',(x,y,-.20),(.012,1.33,.44),'mask',ram,0)
    for s_ in (-1,1): box('Spreader',(x+s_*.019,y,-.205),(.022,1.33,.41),'spreader',ram,.006)
    box('Spreader crown',(x,y,-.018),(.064,1.33,.034),'spreader',ram,.008); box('Light bar',(x,y,.014),(.024,1.30,.044),'frost bar',ram,.011,4)
    for i in range(16): box('Crown notch',(x,y-.62+i*.083,-.010),(.068,.010,.026),'acetal',ram,.001)
    for e in (-1,1): box('Crown end',(x,y+e*.655,.004),(.050,.022,.058),'brushed',ram,.006)

# --- Radiator under the lid, edge on: rails, tubes and pleated fins, tanks, badge, and the fans it wears ----------------
top=layer('top'); w0=LID['w']; rail=lambda y,h,n: box(n,(0,y,w0-.30),(3.72,h,.60),'painted',top,.010)
rail(5.015,.040,'Upper rail'); rail(4.785,.040,'Lower rail'); box('Core shade',(0,4.90,w0-.34),(3.70,.20,.50),'cord',top,0)
for y in (4.853,4.947): box('Water tube',(0,y,w0-.045),(3.70,.013,.06),'spreader',top,.003)
pleat=[]; n=208
for row,(y0_,y1_) in enumerate(((4.806,4.846),(4.860,4.940),(4.954,4.994))):
    for i in range(n): pleat.append(((-1.84+(i+.5*(row%2))*3.68/n,(y0_+y1_)/2,w0-.055),(.0052,y1_-y0_,.07)))
boxes('Pleated fins',pleat,'fins',top)
for e in (-1,1):
    t_=box('Tank',(e*2.06,4.90,w0-.30),(.40,.27,.60),'painted',top,.045,5); box('Tank seam',(e*1.868,4.90,w0-.30),(.018,.282,.606),'anodised',top,.004); 
    cyl('Tank plug',(e*2.10,4.90,w0+.004),.062,.014,'screw',parent=top,verts=48); cyl('Tank plug socket',(e*2.10,4.90,w0+.0125),.026,.004,'cord',parent=top,verts=6)
box('Badge',(0,4.90,w0-.004),(.98,.15,.022),'anodised',top,.008); text('Badge name','CORSAIR',(0,4.90,w0+.0078),.115,'print',top)
for u in LID['fans']:
    box('Lid fan',(u,4.655,w0-.30),(1.19,.235,.60),'painted',top,.014,3); box('Lid fan recess',(u,4.655,w0+.0005),(1.02,.075,.004),'cord',top,.001); box('Lid light',(u,4.655,w0-.001),(1.00,.026,.022),'frost edge',top,.009,4)
    for e in (-1,1): 
        for y in (4.585,4.725): cyl('Lid fan screw',(u+e*.555,y,w0+.002),.016,.006,'screw',parent=top,verts=20)
tank=layer('tank'); box('Side tank',(FANS['u'],4.19,-.37),(1.22,.32,.27),'painted',tank,.045,5); box('Side tank seam',(FANS['u'],4.052,-.37),(1.226,.018,.276),'anodised',tank,.004); text('Side tank name','360  COPPER CORE',(FANS['u'],4.19,-.2345),.045,'print',tank)

# --- Reservoir on its pump ------------------------------------------------------------------------------------------
tower_=layer('res'); u,w=TOWER['u'],TOWER['w']
def lathe(name,y,r_,h,m,bevel=.012,parent=None):
    o=cyl(name,(u,y,w),r_,h,m,'y',parent or tower_,96); return rounding(o,bevel,4) and o
box('Pump body',(u,1.00,w),(.74,.62,.74),'painted',tower_,.07,6); box('Plinth',(u,.50,w),(.60,.40,.60),'painted',tower_,.02,3); box('Pump shadow line',(u,1.235,w),(.746,.010,.746),'cord',tower_,.002)
for x in (-1,1):
    for y in (.76,1.18): hexscrew(u+x*.305,y,w+.370,tower_,.026)
o=cyl('Pump flange',(u,1.00,w+.378),.285,.035,'nickel',parent=tower_,verts=96); rounding(o,.010,3); o=cyl('Pump cap',(u,1.00,w+.395),.215,.06,'anodised',parent=tower_,verts=96); rounding(o,.012,3)
torus('Pump groove',(u,1.00,w+.396),.235,.012,'frost ring',parent=tower_); text('Pump name','D5',(u,1.012,w+.4256),.125,'print',tower_); text('Pump note','PWM',(u,.905,w+.4256),.038,'print',tower_)
for y in (1.36,3.82):
    lathe('Collar',y,.37,.10,'nickel',.016); 
    for i in range(72): a_=i*math.tau/72; box('Collar knurl',(u+.3705*math.cos(a_),y,w+.3705*math.sin(a_)),(.010,.055,.010),'nickel',tower_,.002,rotation=(0,-a_,0))
lathe('Cap',3.90,.33,.08,'anodised',.014); lathe('Gasket',1.418,.318,.016,'cord',.003); lathe('Gasket',3.762,.318,.016,'cord',.003)
for i in range(4): a_=math.pi/4+i*math.pi/2; cyl('Rod',(u+.345*math.cos(a_),2.59,w+.345*math.sin(a_)),.018,2.40,'nickel','y',tower_,32)
sleeve=layer('resglass'); shader('gloss','000000',.035); cyl('Outer wall',(u,2.59,w),.312,2.40,'gloss','y',sleeve,160)   # only what the tube's outside reflects

# --- The room it all sits in: a white case, its fans, and studio cards --------------------------------------------
room=layer('room'); lamp('key','fff4e4',9.0); lamp('fill','dfe9ff',2.6); lamp('cyan','28d8ff',3.0); lamp('magenta','ff2fb0',3.0); lamp('strip','ffffff',12.0)
box('Tray',(0,2.7,-.56),(5.3,5.0,.05),'white wall',room,0); box('Rear wall',(2.62,2.7,.35),(.05,5.0,1.9),'white wall',room,0); box('Floor',(0,.30,.35),(5.3,.08,1.9),'white wall',room,0)
RIVALS={'Lid stand-in':('top',),'Reservoir body':('res','resglass'),'Reservoir glow':('res','resglass'),'Fan glow':('fan','blades','spill')}   # stand-ins, gone while the real part is shot
box('Lid stand-in',(0,4.78,.36),(4.0,.45,1.2),'fan',room,0)
box('Reservoir body',(-.82,2.6,.28),(.60,2.4,.60),'fan',room,0); box('Reservoir glow',(-.62,2.6,.36),(.26,2.2,.40),'cyan',room,0)
for i,m in enumerate(('cyan','magenta','cyan')): torus('Fan glow',(-1.82,3.44-i*1.22,-.02),.53,.03,m,parent=room)
def light(name,centre,size,aim,m):
    o=prism(name,[(-size[0]/2,-size[1]/2),(size[0]/2,-size[1]/2),(size[0]/2,size[1]/2),(-size[0]/2,size[1]/2)],.01,m,room); o.location=v3(centre); o.rotation_mode='QUATERNION'
    o.rotation_quaternion=(v3(aim)-v3(centre)).to_track_quat('-Y','Z'); o.visible_camera=False; return o
light('Key softbox',(-2.2,7.6,5.2),(5.5,2.6),(1,2.4,0),'key'); light('Front fill',(-3.5,2.6,9.0),(4,6),(1,2.2,0),'fill')
light('Rim strip',(6.2,3.6,4.6),(.55,6.5),(1,2.4,0),'strip'); light('Low strip',(1.0,-1.6,5.4),(6,.35),(1,2.0,0),'strip')
# What the polished nickel mirrors back at the camera: a big card that falls off to one side, so flat metal
# shows a gradient instead of one grey.
g=lamp('gradient','f4f7ff',1); t=g.node_tree; q=t.nodes['Principled BSDF']; c=t.nodes.new('ShaderNodeTexCoord'); m=t.nodes.new('ShaderNodeSeparateXYZ'); ramp=t.nodes.new('ShaderNodeValToRGB'); k=t.nodes.new('ShaderNodeMath'); k.operation='MULTIPLY'; k.inputs[1].default_value=2.5
ramp.color_ramp.elements[0].position=.12; ramp.color_ramp.elements[0].color=(.05,.05,.05,1); ramp.color_ramp.elements[1].position=.72; ramp.color_ramp.elements[1].color=(1,1,1,1)
mid=ramp.color_ramp.elements.new(.45); mid.color=(.30,.30,.30,1)
t.links.new(c.outputs['Generated'],m.inputs[0]); t.links.new(m.outputs['X'],ramp.inputs[0]); t.links.new(ramp.outputs[0],k.inputs[0]); t.links.new(k.outputs[0],q.inputs['Emission Strength'])
light('Front mirror',(5.0,.7,9.0),(8.5,8.5),(1.1,2.2,0),'gradient')
world=bpy.data.worlds.new('dim'); bpy.context.scene.world=world; world.use_nodes=True; world.node_tree.nodes['Background'].inputs[0].default_value=(.055,.062,.075,1); world.node_tree.nodes['Background'].inputs[1].default_value=1

# --- Camera and film --------------------------------------------------------------------------------------------
scene=bpy.context.scene; scene.render.engine='CYCLES'; scene.cycles.samples=samples; scene.cycles.use_denoising=True; scene.cycles.denoiser='OPENIMAGEDENOISE'
scene.cycles.max_bounces=14; scene.cycles.transmission_bounces=12; scene.cycles.transparent_max_bounces=16; scene.cycles.glossy_bounces=6; scene.cycles.sample_clamp_indirect=6
prefs=bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='METAL'; prefs.get_devices()
    for device in prefs.devices: device.use=True
    scene.cycles.device='GPU'
except Exception as problem: print('CPU render',problem)
scene.render.film_transparent=True; scene.render.image_settings.file_format='OPEN_EXR'; scene.render.image_settings.color_depth='16'
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); scene.camera=cam; cam.data.type='ORTHO'
view=Vector(VIEW).normalized(); right=Vector((0,1,0)).cross(view).normalized(); up=view.cross(right)

LAMPS=('Key softbox','Front','Rim strip','Low strip')
def descendants(o):
    for child in o.children: yield child; yield from descendants(child)
CASE=('fan','spill','blades','ram','top','tank','res','resglass')
def shoot(shot):
    print('SHOOT',shot,len(bpy.data.objects),flush=True)
    sheet,(x0,y0,x1,y1),(a0,b0,a1,b1),depth=SHOTS[shot]
    # Only this part faces the camera, but the rest of the build still shades it and shows in its metal.
    fittings=shot.startswith('fit'); part=shot.rstrip('+'); glow=shot.endswith('+') and part!='res'; actors={'fan+':('fan','spill'),'res+':('resglass',)}.get(shot,(part,))
    wet=('card','cpu','plate')
    for name,root in layers.items():
        for o in descendants(root):
            mine=name in actors; lit=o.name.startswith(LAMPS); show=mine
            if name=='room': show=(lit and not glow) or (part!='res' or not shot.endswith('+')) and (not lit and not fittings and not any(o.name.startswith(k) and part in v for k,v in RIVALS.items()) and not (glow and 'glow' in o.name.lower()))
            elif name=='board' and part in ('card','cpu','plate','ram'): show=True
            elif name in wet and part in wet: show=not(shot=='cpu' and name=='card')
            if not lit: o.visible_camera=mine
            o.hide_render=not show
    for name in ('frost ring','frost bar','frost edge'): M[name].node_tree.nodes['power'].outputs[0].default_value=6.0 if glow else 0
    world.node_tree.nodes['Background'].inputs[1].default_value=0 if glow else 1
    look=Vector((0,0,1)) if part=='blades' else view; r_=Vector((0,1,0)).cross(look).normalized(); u_=look.cross(r_)
    centre=Vector(((a0+a1)/2,(b0+b1)/2,depth)); home=Vector((FANS['u'],2.22,FANS['w']+(.055-.06 if part=='blades' else 0))) if part in ('fan','blades') else Vector((0,0,0)); home=Vector(STAGE) if fittings else home; corners=[Vector((a,b,depth))-centre for a in (a0,a1) for b in (b0,b1)]
    w=2*max(abs(q.dot(r_)) for q in corners); h=2*max(abs(q.dot(u_)) for q in corners); density=(x1-x0)/(a1-a0)*1.6
    scene.render.resolution_x=int(w*density); scene.render.resolution_y=int(h*density); cam.data.ortho_scale=max(w,h)
    cam.location=v3(centre+look*8+home); cam.rotation_mode='QUATERNION'
    basis=Matrix((v3(r_),v3(u_),v3(look))).transposed(); cam.rotation_quaternion=basis.to_quaternion()
    path=Path(bpy.app.tempdir)/(shot+'.exr'); scene.render.filepath=str(path); bpy.ops.render.render(write_still=True)
    image=bpy.data.images.load(str(path)); iw,ih=image.size; px=np.array(image.pixels[:],dtype=np.float32).reshape(ih,iw,4)
    # Straighten: walk the flat rectangle in the picture and look up where the slanted camera saw it. 2x2 samples a texel.
    tw,th=x1-x0,y1-y0; total=np.zeros((th,tw,4),np.float32); scale=max(w,h)/max(iw,ih)
    for ox in (.25,.75):
        for oy in (.25,.75):
            gu,gv=np.meshgrid(a0+(np.arange(tw)+ox)/tw*(a1-a0),b1-(np.arange(th)+oy)/th*(b1-b0)); du,dv=gu-centre.x,gv-centre.y
            sx=(du*r_.x+dv*r_.y)/scale+iw/2-.5; sy=(du*u_.x+dv*u_.y)/scale+ih/2-.5
            i=np.clip(np.floor(sx).astype(int),0,iw-2); j=np.clip(np.floor(sy).astype(int),0,ih-2); fx=np.clip(sx-i,0,1)[...,None]; fy=np.clip(sy-j,0,1)[...,None]
            total+=(px[j,i]*(1-fx)+px[j,i+1]*fx)*(1-fy)+(px[j+1,i]*(1-fx)+px[j+1,i+1]*fx)*fy
    return total/4

def lightmap(linear,gain):
    """Light alone: black where there is none, and rolled off so the beads keep their shape."""
    y=np.maximum(linear[...,:3].mean(axis=2,keepdims=True).repeat(3,2),0)
    # The beads would drown what they light up, so the spill is developed separately and laid underneath.
    x=.66*(1-np.exp(-y*gain))+.34*(1-np.exp(-y*gain*24)) if gain<1 else np.power(np.clip(y*gain-.05,0,1),1.35)*.85; return np.where(x<=.0031308,12.92*x,1.055*np.power(np.maximum(x,1e-6),1/2.4)-.055)
def develop(linear,gain=1):
    """Exposure, a soft shoulder and a little sharpening, then sRGB."""
    alpha=linear[...,3:]; colour=np.where(alpha>1e-3,linear[...,:3]/np.maximum(alpha,1e-3),0); solid=alpha[...,0]>.5
    # Bleed the part past its own outline, so filtering never pulls in the void.
    for _ in range(12):
        grow=np.zeros_like(solid); fill=np.zeros_like(colour); count=np.zeros(solid.shape,np.float32)
        for ax,step in ((0,1),(0,-1),(1,1),(1,-1)): near=np.roll(solid,step,ax); fill+=np.roll(colour,step,ax)*near[...,None]; count+=near
        grow=(count>0)&~solid; colour[grow]=(fill[grow].T/count[grow]).T; solid=solid|grow
    colour[~solid]=.004
    x=np.maximum(colour*EXPOSURE*gain,0); x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)
    soft=(np.roll(x,1,0)+np.roll(x,-1,0)+np.roll(x,1,1)+np.roll(x,-1,1))/4; x=np.clip(x+(x-soft)*.35,0,1)
    return np.where(x<=.0031308,12.92*x,1.055*np.power(np.maximum(x,1e-6),1/2.4)-.055)
EXPOSURE=.62
sheets={}
for name,(w,h) in SHEETS.items():
    path=out/(name+'.png'); sheets[name]=np.zeros((h,w,3),np.float32)
    if path.exists():
        old=bpy.data.images.load(str(path)); 
        if tuple(old.size)==(w,h): sheets[name]=np.array(old.pixels[:],dtype=np.float32).reshape(h,w,4)[::-1,:,:3].copy()
for shot in SHOTS:
    if shot not in only: continue
    sheet,(x0,y0,x1,y1),_,_=SHOTS[shot]; sheets[sheet][y0:y1,x0:x1]=lightmap(shoot(shot),{'fan+':.30,'ram+':.30,'top+':.30,'res+':1.1}[shot]) if shot.endswith('+') else develop(shoot(shot),{'board':1.7,'fan':1.5,'blades':1.6,'ram':1.4,'top':1.6,'tank':1.6}.get(shot,1)); print('SHOT',shot)
for name,data in sheets.items():
    h,w,_=data.shape; image=bpy.data.images.new(name,w,h); image.colorspace_settings.name='sRGB'; image.pixels=np.dstack([data[::-1],np.ones((h,w),np.float32)]).ravel()
    image.filepath_raw=str(out/(name+'.png')); image.file_format='PNG'; image.save()
