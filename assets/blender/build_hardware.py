"""Original portfolio hardware. Blender 4.1+: blender -b --python this_file -- --output public/models.
Author in Three.js coordinates (X right, Y up, Z toward visitor); glTF handles axis conversion.
"""
import bpy, math, json, os, sys, argparse
from mathutils import Vector, Matrix, Euler
from pathlib import Path
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
p = argparse.ArgumentParser(); p.add_argument('--output', default='public/models'); p.add_argument('--sources'); p.add_argument('--classic-style', choices=['angular','rounded'], default='angular')
opt = p.parse_args(args); output = Path(opt.output).resolve(); output.mkdir(parents=True, exist_ok=True)
C = Matrix(((1,0,0),(0,0,-1),(0,1,0)))
def v3(v): return C @ Vector(v)
def rot3(v): return (C @ Euler(v, 'XYZ').to_matrix() @ C.transposed()).to_quaternion()
def linear(n): return n / 12.92 if n < .04045 else ((n+.055)/1.055)**2.4
def rgb(h): return tuple(linear(int(h[i:i+2],16)/255) for i in (0,2,4))
def mat(name, color, rough=.45, metal=0, emission=0, alpha=1):
    m=bpy.data.materials.new(name); m.use_nodes=True; q=m.node_tree.nodes.get('Principled BSDF'); c=rgb(color)
    q.inputs['Base Color'].default_value=(*c,alpha); q.inputs['Roughness'].default_value=rough; q.inputs['Metallic'].default_value=metal
    if emission: q.inputs['Emission Color'].default_value=(*c,1); q.inputs['Emission Strength'].default_value=emission
    if alpha<1: q.inputs['Alpha'].default_value=alpha; m.blend_method='BLEND'; m.use_screen_refraction=False; m.show_transparent_back=True
    m.diffuse_color=(*c,alpha); return m
M={}
def reset():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for mesh in list(bpy.data.meshes):
        if not mesh.users: bpy.data.meshes.remove(mesh)
    global M
    M={n:mat(n,*a) for n,a in {
      'ivory':('d8d0b7',.38,0), 'edge':('bcb397',.42,0), 'cream':('e9e2ce',.38,0),
      'rubber':('22272b',.7,0), 'black':('090d12',.34,.1), 'ink':('3b403b',.6,0),
      'silver':('989fa7',.3,.65), 'aluminum':('bac0c6',.28,.7), 'graphite':('343a42',.28,.65),
      'white':('e1e5e7',.3,.2), 'pcb':('16382f',.6,.1), 'brass':('bd9b5c',.35,.7),
      'teal':('5de8d2',.3,.1,3), 'pink':('f882d7',.3,.1,3), 'violet':('a899ff',.3,.1,3),
      'amber':('e6ad59',.35,0,2), 'label':('c7ceca',.5,0), 'glass':('a1c8d5',.16,.12,0,.12),
    }.items()}
def finish(o,name, material, parent=None, rotation=None):
    o.name=name
    if material: o.data.materials.append(M[material] if isinstance(material,str) else material)
    if rotation: o.rotation_mode='QUATERNION'; o.rotation_quaternion=rot3(rotation)
    if parent: o.parent=parent
    return o
def cube(name, pos, size, material, bevel=.015, parent=None, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=v3(pos)); o=bpy.context.object; o.dimensions=(size[0],size[2],size[1]); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
      b=o.modifiers.new('Machined radii','BEVEL'); b.width=min(bevel,min(size)*.45); b.segments=3; b.harden_normals=True
      o.modifiers.new('Weighted face normals','WEIGHTED_NORMAL')
    return finish(o,name,material,parent,rotation)
def empty(name, pos=(0,0,0), rotation=None, parent=None):
    o=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(o); o.location=v3(pos)
    if parent:o.parent=parent
    if rotation:o.rotation_mode='QUATERNION';o.rotation_quaternion=rot3(rotation)
    return o
def cyl(name,pos,radius,depth,material,axis='z',parent=None,verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=radius,depth=depth,location=v3(pos));o=bpy.context.object
    rotation={'x':(0,math.pi/2,0),'y':(-math.pi/2,0,0),'z':(0,0,0)}[axis]
    # Blender cylinders default along Blender Z, which is Three Y.
    o.rotation_mode='QUATERNION';o.rotation_quaternion=rot3(rotation) @ rot3((math.pi/2,0,0))
    for poly in o.data.polygons:poly.use_smooth=True
    return finish(o,name,material,parent)
def torus(name,pos,radius,tube,material,axis='z',parent=None):
    bpy.ops.mesh.primitive_torus_add(major_segments=36,minor_segments=8,location=v3(pos),major_radius=radius,minor_radius=tube);o=bpy.context.object
    rotation={'x':(0,math.pi/2,0),'y':(-math.pi/2,0,0),'z':(0,0,0)}[axis]
    o.rotation_mode='QUATERNION';o.rotation_quaternion=rot3(rotation) @ rot3((math.pi/2,0,0))
    for poly in o.data.polygons:poly.use_smooth=True
    return finish(o,name,material,parent)
def text(name,body,pos,size,material='ink',parent=None,rotation=None):
    c=bpy.data.curves.new(name,'FONT');c.body=body;c.size=size;c.align_x='CENTER';c.align_y='CENTER';c.extrude=.0004;c.resolution_u=3
    o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.location=v3(pos)
    # Text local XY becomes Three XY, normal toward visitor.
    o.rotation_mode='QUATERNION';o.rotation_quaternion=rot3(rotation or (0,0,0)) @ rot3((math.pi/2,0,0))
    if parent:o.parent=parent
    c.materials.append(M[material]);return o

def ring(name,pos,w,h,radius,thick,material,depth=.035,parent=None,rotation=None):
    # Smooth rounded rectangular frame with a genuine aperture.
    def outline(width,height,r):
      out=[]
      for x,y,a in [(width/2-r,height/2-r,0),(-width/2+r,height/2-r,90),(-width/2+r,-height/2+r,180),(width/2-r,-height/2+r,270)]:
        for i in range(9):
          t=math.radians(a+i*90/8);out.append((x+r*math.cos(t),y+r*math.sin(t)))
      return out
    outer=outline(w,h,radius);inner=outline(w-2*thick,h-2*thick,max(.005,radius-thick));n=len(outer)
    verts=[v3((x,y,z))[:] for z in (-depth/2,depth/2) for loop in (outer,inner) for x,y in loop];faces=[]
    for i in range(n):
      j=(i+1)%n;faces.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],[tuple(reversed(face)) for face in faces]);mesh.update();o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);o.location=v3(pos)
    return finish(o,name,material,parent,rotation)
def fan(name,pos,radius,color,axis='z',parent=None):
    """One curved nine-blade impeller mesh per rotor. Its local Z is always the bearing axis."""
    g=empty(name,pos,parent=parent,rotation=(0,math.pi/2,0) if axis=='x' else None)
    r=radius
    cyl(name+' throat',(0,0,-.018),r+.013,.036,'black',parent=g)
    torus(name+' diffuser',(0,0,.012),r,r*.063,color,parent=g)
    torus(name+' lip',(0,0,.022),r*.908,.004,'silver',parent=g)
    # Span, sweep, chord, pitch and tip clearance. Local curvature catches moving highlights.
    verts=[]; faces=[]
    for i in range(9):
        start=len(verts)
        for j in range(7):
            t=j/6
            for k in range(4):
                u=k/3
                a=i*math.tau/9 + .60*t*t - .16*t + (u-.5)*(.75-.22*t)
                d=r*(.185+.69*t-.038*(2*u-1)**4*t**4)
                z=.018+r*((u-.5)*(.15-.08*t)+.021*math.sin(u*math.pi))
                verts.append(v3((math.cos(a)*d,math.sin(a)*d,z))[:])
                if j and k:
                    n=start+j*4+k
                    faces.append((n-5,n-1,n,n-4))
    mesh=bpy.data.meshes.new(name+' impeller')
    mesh.from_pydata(verts,[],faces); mesh.update()
    for face in mesh.polygons: face.use_smooth=True
    blade=bpy.data.objects.new(name+' blade 0',mesh); bpy.context.collection.objects.link(blade)
    finish(blade,blade.name,'turbine',g)
    cyl(name+' hub',(0,0,.023),r*.255,.046,'graphite',parent=g,verts=24)
    cyl(name+' cap',(0,0,.047),r*.18,.004,'silver',parent=g,verts=20)
    cyl(name+' bearing',(0,0,.051),r*.10,.006,'black',parent=g,verts=16)
    return g

def hose(name, points, radius, material, parent):
    """Continuous tubing with a round section and smoothly routed strain relief."""
    curve=bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D'; curve.resolution_u=5; curve.bevel_depth=radius; curve.bevel_resolution=1
    spline=curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for control,point in zip(spline.bezier_points, points):
        control.co=v3(point)
        control.handle_left_type=control.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,curve); bpy.context.collection.objects.link(o)
    return finish(o,name,material,parent)

def ribs(name,pos,size,step,count,material,parent):
    """Batch repeated rectangular slots and individual exposed heatsink fins into one mesh."""
    vertices=[]; faces=[]
    for i in range(count):
        n=len(vertices)
        for side in [(x,y,z) for x in (-1,1) for y in (-1,1) for z in (-1,1)]:
            vertices.append(v3(tuple(i*step[k]+side[k]*size[k]*.5 for k in range(3)))[:])
        for face in [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]:
            faces.append(tuple(n+j for j in face))
    mesh=bpy.data.meshes.new(name); mesh.from_pydata(vertices,[],faces); mesh.update()
    o=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(o); o.location=v3(pos)
    return finish(o,name,material,parent)

def graphics_card(tower,index,y,color):
    card=empty('RTX assembly '+str(index),(.103,y,-.073),parent=tower)
    side=(0,math.pi/2,0)
    cube('RTX backplate',(-.008,0,0),(.045,.51,1.21),'graphite',.012,parent=card)
    cube('RTX PCB',(.028,0,0),(.022,.495,1.19),'pcb',0,parent=card)
    cube('RTX cold plate',(.07,0,0),(.056,.44,1.145),'black',0,parent=card)
    ribs('Aluminium fin stack',(.141,-.012,-.565),(.122,.42,.009),(0,0,.0226),51,'silver',card)
    for sign in [-1,1]:
        hose('Copper heat pipe',[(.09,sign*.172,-.47),(.143,sign*.172,-.577),
             (.162,sign*.211,-.582),(.16,sign*.227,-.46),(.16,sign*.227,.44),
             (.155,sign*.211,.58),(.14,sign*.151,.58),(.1,sign*.142,.49)],.011,'copper',card)
    # The narrow raised surround leaves the side and end of the fin stack exposed.
    ring('RTX titanium surround',(.23,0,0),1.22,.522,.055,.041,'aluminum',.058,card,side)
    cube('RTX machined shroud',(.214,-.014,0),(.053,.445,1.19),'graphite',.022,parent=card)
    cube('RTX addressable rail',(.26,.24,.12),(.012,.021,.87),color,.004,parent=card)
    for j in range(3):
        cube('RTX status bar',(.26,.239,-.40-j*.054),(.012,.019,.033),color,0,parent=card)
    for j in range(3):
        fan('RTX GPU fan '+str(index*3+j),(.263,-.027,.391*(1-j)),.17,color,'x',card)
    cube('RTX title strip',(.26,.184,0),(.021,.074,1.09),'black',.005,parent=card)
    text('RTX engraving','GEFORCE RTX',(.273,.184,.238),.064,'label',card,side)
    ribs('Power phases',(.272,.184,-.49),(.012,.04,.015),(0,0,.032),9,'silver',card)
    for z in [-.563,.563]:
        for sy in [-.224,.224]:
            cyl('Shroud fastener',(.264,sy,z),.012,.012,'black','x',card,8)
    # Copper return loop and the heat sink behind the lower exhaust slit.
    cube('RTX exhaust aperture',(.261,-.229,0),(.011,.049,1.065),'black',0,parent=card)
    ribs('RTX exhaust grille',(.269,-.229,-.51),(.012,.032,.011),(0,0,.027),39,'silver',card)
    hose('RTX return loop',[(.145,-.215,-.51),(.222,-.268,-.495),
         (.249,-.27,-.34),(.249,-.27,.34),(.222,-.268,.495),(.145,-.215,.51)],.008,'copper',card)
    cube('Power socket',(.065,.27,.247),(.086,.057,.148),'rubber',.006,parent=card)
    for i in range(4):
        z=.20+i*.032
        hose('Sleeved PCIe lead',[(.064,.277,z),(.05,.331,z),(-.07,.355,z+.054),
             (-.18,.342,z+.09),(-.334,.294,z+.074)],.013,'silver' if i==1 else 'rubber',card)

def classic():
    if opt.classic_style == 'rounded':
      body=cube('Macintosh porcelain shell',(0,-.08,-.65),(2.25,2.75,1.65),'ivory',.095)
    else:
      # Broad planar front, tapered back and crisp chamfers echo the original Plus.
      vertices=[(-1.15,-1.42,.19),(1.15,-1.42,.19),(1.15,1.30,.19),(-1.15,1.30,.19),(-1.04,-1.42,-1.48),(1.04,-1.42,-1.48),(.99,1.17,-1.48),(-.99,1.17,-1.48)]
      mesh=bpy.data.meshes.new('Angular Plus shell');mesh.from_pydata([v3(v)[:] for v in vertices],[],[(0,1,2,3),(1,5,6,2),(5,4,7,6),(4,0,3,7),(3,2,6,7),(4,5,1,0)]);mesh.update()
      body=bpy.data.objects.new('Angular Plus shell',mesh);bpy.context.collection.objects.link(body);body.data.materials.append(M['ivory'])
      bevel=body.modifiers.new('Crisp chamfers','BEVEL');bevel.width=.016;bevel.segments=1
      body.modifiers.new('Weighted face normals','WEIGHTED_NORMAL')
    cut=cube('screen pocket cutter',(0,.43,.18),(1.83,1.43,.5),None,.12)
    bpy.context.view_layer.objects.active=cut;bpy.ops.object.modifier_apply(modifier=cut.modifiers[0].name)
    mod=body.modifiers.new('Recessed CRT pocket','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut
    bpy.context.view_layer.objects.active=body;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
    ring('Deep CRT bezel',(0,.43,.205),1.84,1.44,.15 if opt.classic_style=='rounded' else .065,.09,'edge',.16)
    ring('Black glass seal',(0,.43,.286),1.68,1.28,.09,.025,'rubber',.025)
    cube('CRT dark backing',(0,.43,.274),(1.63,1.23,.018),'black',.006)
    cube('Floppy slot recess',(.35,-.68,.203),(.99,.075,.018),'rubber',.008)
    cube('Floppy upper lip',(.35,-.635,.201),(1.06,.035,.055),'cream',.008)
    cube('Disk eject',(.93,-.68,.203),(.12,.065,.042),'edge',.012)
    text('Disk legend','800K',(.71,-.79,.212),.04)
    cube('Badge surround',(-.78,-.78,.205),(.25,.25,.022),'cream',.006)
    for i,col in enumerate(('teal','violet','pink','amber')):cube('Prismatic badge '+str(i),(-.78,-.704-i*.035,.223),(.15,.031,.01),col,.002)
    text('Case wordmark','storm',(-.61,-1.02,.212),.105)
    text('Case edition','PERSONAL COMPUTER',(.27,-1.045,.212),.039)
    cyl('Power jewel',(-.93,-1.15,.195),.021,.022,'amber')
    for row in range(5):
      for side in (-1,1):
        for j in range(4):cube('Side ventilation', (side*(1.126 if opt.classic_style=='rounded' else 1.151-(.43+j*.16)/1.67*.15),.76-row*.095,-.24-j*.16),(.011,.027,.11),'ink',.004)
    cube('Carry handle inset',(0,1.297 if opt.classic_style=='rounded' else 1.218,-.85),(.88,.013,.32),'rubber',.006)
    cube('Carry handle bridge',(0,1.308 if opt.classic_style=='rounded' else 1.234,-.82),(.94,.028,.10),'ivory',.012)
    for i in range(10):cube('Rear exhaust '+str(i),(-.72+i*.16,.65,-1.48),(.055,.65,.012),'ink',.006)
    # Back panel, seen when the visitor orbits behind: a recessed port strip, power inlet and rocker.
    cube('Rear port strip',(0,-.50,-1.482),(1.56,.30,.014),'edge',.006)
    for i in range(3):cube('Rear serial port '+str(i),(.58-i*.26,-.50,-1.49),(.17,.07,.012),'rubber',0)
    for i in range(2):cyl('Rear round port '+str(i),(-.16-i*.17,-.50,-1.49),.042,.012,'rubber',verts=16)
    cyl('Rear audio jack',(-.56,-.50,-1.49),.02,.012,'rubber',verts=12)
    cube('Rear power inlet',(.70,-1.08,-1.486),(.24,.17,.02),'rubber',.008)
    cube('Rear power rocker surround',(-.70,-1.08,-1.486),(.13,.19,.02),'rubber',.008)
    cube('Rear power rocker',(-.70,-1.075,-1.497),(.085,.13,.012),'edge',.006,rotation=(.12,0,0))
    cube('Lower plinth',(0,-1.46,-.69),(2.04,.13,1.45),'edge',.035)
    for x in (-.76,.76):
      for z in (-1.16,-.2):cube('Rubber foot',(x,-1.525,z),(.22,.06,.22),'rubber',.025)
    return dict(id='classic',label='Classic Mac',subtitle='Warm ivory · CRT glass · 800K',asset='/models/studio-mac.glb',screen=dict(position=[0,.43,.295],rotation=[0,0,0],width=1.6,height=1.2,cssWidth=800,cssHeight=600,radius=24),framing=dict(target=[.25,-.15,.35],width=4.8,height=3.8,distance=8.6),keyboard=True,mouse=[1.9,-1.54,1.65],bounds=[1.0,2.9,.65,2.4])

def laptop():
    cube('Unibody lower shell',(0,-1.38,.35),(3.85,.17,2.52),'aluminum',.09)
    cube('Polished seam',(0,-1.315,.35),(3.81,.025,2.47),'silver',.011)
    cube('Palm rest',(0,-1.298,.35),(3.80,.032,2.46),'aluminum',.015)
    cube('Keyboard well',(0,-1.272,-.02),(2.91,.025,1.02),'rubber',.012)
    rows=[list('1234567890-='),list('qwertyuiop[]'),list("asdfghjkl;'"),list('zxcvbnm,./')]
    for row,keys in enumerate(rows):
      for i,key in enumerate(keys):
        x=(i-(len(keys)-1)/2)*.225;z=-.37+row*.22
        cap=cube('keycap_'+str(row)+'_'+str(i),(x,-1.247,z),(.202,.045,.187),'black',.018);cap['key']=key
        lab=text('key legend '+str(row)+' '+str(i),key.upper(),(x,-1.221,z),.052,'label',rotation=(-math.pi/2,0,0));lab['key']=key
    for key,x,w in [('Escape',-1.55,.19),('Backspace',1.47,.25),('Enter',1.42,.31)]:
      z=-.37 if key!='Enter' else .07;cap=cube('keycap_'+key,(x,-1.247,z),(w,.045,.187),'black',.016);cap['key']=key
    cap=cube('keycap_space',(0,-1.247,.51),(1.30,.045,.18),'black',.018);cap['key']=' '
    for side in (-1,1):
      for i in range(13):
        cube('Speaker perforation',(side*1.65,-1.271,-.37+i*.065),(.11,.006,.016),'ink',.002)
    cube('Trackpad edge',(0,-1.273,1.03),(1.48,.014,.70),'graphite',.04)
    pad=cube('Haptic trackpad',(0,-1.263,1.03),(1.45,.015,.67),'silver',.035);pad['control']='trackpad'
    cube('Front finger scoop',(0,-1.31,1.61),(.48,.06,.025),'graphite',.015)
    for x in (-1.94,1.94):
      for z in (-.35,.05):cube('USB C port',(x,-1.38,z),(.012,.037,.15),'black',.009)
    cyl('Continuous hinge',(0,-1.24,-.84),.065,3.3,'graphite',axis='x')
    display=empty('Laptop display',(0,-.03,-1.01),rotation=(-.15,0,0))
    cube('Aluminium lid',(0,0,0),(3.86,2.42,.073),'graphite',.035,parent=display)
    cube('Lid back inlay',(0,0,-.043),(3.78,2.34,.016),'silver',.007,parent=display)
    ring('Thin display bezel',(0,0,.045),3.79,2.35,.10,.12,'black',.024,parent=display)
    cube('Display backing',(0,0,.05),(3.46,2.164,.012),'black',.005,parent=display)
    cube('Camera notch',(0,1.102,.067),(.28,.067,.018),'black',.007,parent=display)
    cyl('Camera sapphire',(0,1.106,.079),.012,.009,'teal',parent=display,verts=16)
    text('Rear signature','S',(0,0,-.058),.3,'label',parent=display,rotation=(0,math.pi,0))
    for x in (-1.5,1.5):
      for z in (-.56,1.25):cube('Laptop rubber foot',(x,-1.493,z),(.31,.05,.20),'rubber',.025)
    dz=.066;return dict(id='laptop',label='Studio Laptop',subtitle='Aluminium · backlit keys · 16:10',asset='/models/studio-laptop.glb',screen=dict(position=[0,-.03+math.sin(.15)*dz,-1.01+math.cos(.15)*dz],rotation=[-.15,0,0],width=3.45,height=2.15625,cssWidth=1000,cssHeight=625,radius=18),framing=dict(target=[.3,-.1,.30],width=6,height=3.8,distance=9.2),keyboard=False,mouse=[2.7,-1.54,1.4],bounds=[2.1,3.5,.6,2.2])

def pc():
    # Wide studio display: one real screen shared with the other machines.
    display=empty('Studio monitor',(-.75,.18,-.44))
    cube('Monitor rear shell',(0,0,-.035),(3.68,2.16,.17),'graphite',.065,parent=display)
    ring('Micro bezel',(0,0,.067),3.63,2.11,.085,.065,'black',.035,parent=display)
    cube('IPS screen backing',(0,0,.082),(3.50,1.969,.012),'black',.003,parent=display)
    cyl('Monitor standby',(1.68,-1.025,.09),.012,.009,'teal',parent=display,verts=12)
    text('Monitor lower mark','STORM',(-1.46,-1.025,.09),.038,'label',parent=display)
    # Back of the display: electronics hump with exhaust slots, a port bay, the mark and the stand's neck.
    cube('Monitor rear hump',(0,-.06,-.135),(1.70,.96,.07),'graphite',.03,parent=display)
    for i in range(11):cube('Monitor rear slot '+str(i),(-.5+i*.1,.24,-.172),(.055,.20,.006),'black',0,parent=display)
    cube('Monitor port bay',(0,-.36,-.172),(.82,.08,.006),'black',0,parent=display)
    cube('Monitor stand neck',(0,-.78,-.125),(.17,.62,.05),'silver',.02,parent=display)
    text('Monitor rear mark','STORM',(0,.72,-.123),.11,'label',parent=display,rotation=(0,math.pi,0))
    cube('Monitor stem',(-.75,-1.13,-.54),(.19,.65,.19),'silver',.04)
    cube('Monitor foot',(-.75,-1.49,-.24),(1.15,.07,.66),'graphite',.035)
    # Angle the glazed side toward the desk camera. The complete rotated case
    # stays within the existing 1.82 x 1.96 collision footprint.
    tower=empty('Custom RTX workstation',(2.20,-.20,-.05),rotation=(0,-.92,0))
    M['turbine']=mat('Satin impeller','71869a',.36,.37,.13)
    M['copper']=mat('Heat pipe','dc895b',.27,.61)
    for x in (-.455,.455):
        for z in (-.722,.722):
            cube('Case upright',(x,0,z),(.062,2.36,.068),'white',.012,parent=tower)
    for y in (-1.18,1.18):
        cube('Case tray',(0,y,0),(.99,.10,1.53),'white',.025,parent=tower)
        cube('Window gasket',(.473,y*.94,0),(.034,.051,1.45),'rubber',0,parent=tower)
    cube('Cable side panel',(-.461,0,0),(.051,2.29,1.398),'graphite',.018,parent=tower)
    cube('Motherboard PCB',(-.406,.246,-.025),(.04,1.70,1.28),'pcb',.008,parent=tower)
    cube('PSU shroud',(0,-.918,0),(.90,.424,1.39),'graphite',.022,parent=tower)
    cube('Shroud cap',(0,-.709,0),(.919,.042,1.39),'silver',.009,parent=tower)
    ribs('Power supply vents',(.452,-.92,-.635),(.012,.201,.015),(0,0,.034),21,'black',tower)
    text('PSU mark','1600W',(.46,-.916,.35),.10,'label',tower,(0,math.pi/2,0))
    # Front intakes sit behind a single thin sheet of tinted glass.
    cube('Intake plate',(0,0,.669),(.866,2.26,.04),'rubber',.012,parent=tower)
    for i,col in enumerate(('teal','violet','pink')):
        y=.724-i*.724
        ring('Inlet carrier',(0,y,.694),.716,.716,.084,.039,'graphite',.028,tower)
        fan('Front RGB '+str(i),(0,y,.705),.312,col,parent=tower)
        for sign in (-1,1):
            for offset in (-.304,.304):
                cyl('Fan screw',(sign*.304,y+offset,.712),.013,.012,'silver',parent=tower,verts=8)
    cube('Front glass',(0,0,.767),(.845,2.24,.008),'glass',0,parent=tower)
    cube('Side glass',(.49,0,0),(.008,2.22,1.37),'glass',0,parent=tower)
    for y in (-1.062,1.062):
        for z in (-.636,.636):
            cyl('Glass standoff',(.494,y,z),.022,.014,'silver','x',tower,12)
            cyl('Allen key seat',(.503,y,z),.009,.006,'black','x',tower,6)
    # Stack two complete vertical triple-fan cards, with room for the power looms.
    graphics_card(tower,0,-.39,'violet')
    graphics_card(tower,1,.215,'teal')
    cube('GPU support rail',(.121,-.076,-.658),(.136,1.24,.052),'silver',.009,parent=tower)
    # Cable covers on the blind side. Leave a useful exhaust path behind the board.
    ribs('Back tray louvres',(-.488,.129,-.624),(.009,.569,.018),(0,0,.042),11,'black',tower)
    for y in (-1.05,1.05):
        for z in (-.646,.646):
            cyl('Blind panel fastener',(-.491,y,z),.022,.012,'silver','x',tower,8)
    # Water block, radiator, memory and two continuous hoses with metal ferrules.
    cube('Top radiator',(-.015,1.055,0),(.79,.15,1.36),'rubber',.012,parent=tower)
    ribs('Radiator fins',(.383,1.058,-.635),(.012,.099,.012),(0,0,.035),37,'silver',tower)
    cube('CPU coldplate',(-.318,.747,-.084),(.14,.384,.384),'silver',.022,parent=tower)
    cyl('CPU pump',(-.19,.747,-.084),.177,.18,'graphite','x',tower)
    cyl('Pump face',(-.092,.747,-.084),.161,.026,'black','x',tower)
    torus('Pump light',(-.074,.747,-.084),.142,.011,'teal','x',tower)
    text('Pump mark','S',(-.068,.747,-.084),.215,'label',tower,(0,math.pi/2,0))
    for i in range(4):
        z=-.318-i*.085
        cube('Memory heat spreader',(-.285,.702,z),(.224,.409,.061),'black',.01,parent=tower)
        cube('Memory diffuser',(-.157,.702,z),(.031,.373,.039),'teal' if i%2 else 'violet',.009,parent=tower)
    for i in range(2):
        y=.779+.078*i
        cyl('Pump collar',(-.152,y,.112),.041,.074,'silver',parent=tower,verts=16)
        hose('Coolant loop',[(-.152,y,.144),(-.09,y-.025,.252),(.09,y-.084,.29),
             (.21+i*.078,y-.107,.126),(.236+i*.078,.849,-.088),(.239+i*.078,.99,-.161)],.03,'rubber',tower)
        cyl('Radiator union',(.239+i*.078,.964,-.161),.037,.065,'silver','y',tower,16)
    # Keep the coolant tubes clipped together with metal bands.
    for i in range(2):
        cyl('Coolant crimp',(.239+i*.078,.917,-.14),.034,.023,'silver','y',tower,16)
    # Back plate is fully modelled so the reverse orbit still reads as a working build.
    cube('Rear panel',(0,0,-.731),(.901,2.26,.039),'graphite',0,parent=tower)
    ribs('PSU grille',(-.215,-.909,-.756),(.018,.284,.012),(.036,0,0),18,'black',tower)
    cube('Power socket',(-.338,-.917,-.76),(.127,.105,.022),'black',.008,parent=tower)
    cube('Rocker',(-.338,-.806,-.765),(.079,.046,.019),'label',.004,parent=tower)
    cyl('Rear exhaust mesh',(.109,.736,-.757),.275,.015,'black',parent=tower)
    torus('Exhaust trim',(.109,.736,-.77),.258,.011,'silver',parent=tower)
    for row in range(-5,6):
        span=2*math.sqrt(.245**2-(row*.044)**2)
        cube('Louvre',(.109,.736+row*.044,-.77),(span,.018,.015),'graphite',0,parent=tower)
    cube('Rear IO shield',(-.3,.692,-.756),(.167,.784,.018),'silver',0,parent=tower)
    ribs('Rear IO ports',(-.3,.406,-.767),(.098,.068,.01),(0,.113,0),6,'black',tower)
    for y in (.2,-.4):
        cube('PCI slot shield',(.023,y,-.759),(.70,.186,.017),'silver',0,parent=tower)
        ribs('Display outputs',(-.204,y,-.771),(.102,.045,.015),(.146,0,0),4,'black',tower)
    ribs('Top grille',(0,1.232,-.636),(.786,.007,.019),(0,0,.036),28,'graphite',tower)
    cube('Front IO',(0,1.236,.538),(.782,.022,.202),'graphite',.009,parent=tower)
    cyl('Power switch',(-.258,1.254,.538),.058,.019,'silver','y',tower,20)
    torus('Power indicator',(-.258,1.262,.538),.05,.006,'teal','y',tower)
    for x in (-.079,.083,.23):
        cube('USB socket',(x,1.25,.538),(.099,.013,.047),'black',.005,parent=tower)
    for x in (-.344,.344):
        for z in (-.58,.58):
            cube('Case rubber foot',(x,-1.285,z),(.16,.11,.182),'rubber',.016,parent=tower)
    return dict(id='rgb',label='RTX Workstation',subtitle='Glass side · dual RTX · RGB',asset='/models/studio-pc.glb',screen=dict(position=[-.75,.18,-.337],rotation=[0,0,0],width=3.50,height=1.96875,cssWidth=1120,cssHeight=630,radius=12),framing=dict(target=[.65,-.12,.30],width=7.1,height=4.3,distance=10.2),keyboard=True,mouse=[1.1,-1.54,1.45],bounds=[.8,2.4,1.25,2.65])

profiles=[]
for factory,name in [(classic,'studio-mac'),(laptop,'studio-laptop'),(pc,'studio-pc')]:
    reset(); profile=factory(); profiles.append(profile)
    # Convert type and hoses to meshes; geometry/modifiers remain reproducible in this source.
    for o in list(bpy.context.scene.objects):
      if o.type in ('FONT','CURVE'):
        bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH')
    bpy.ops.object.select_all(action='SELECT')
    # The PC has no textures. Omitting UVs saves space and lets Three batch custom
    # geometry, primitives and converted lettering into one draw per static finish.
    bpy.ops.export_scene.gltf(filepath=str(output/(name+'.glb')),export_format='GLB',
        use_selection=True,export_apply=True,export_extras=True,export_texcoords=name!='studio-pc',
        export_cameras=False,export_lights=False)
    if opt.sources:
      Path(opt.sources).mkdir(parents=True,exist_ok=True);bpy.ops.wm.save_as_mainfile(filepath=str(Path(opt.sources)/(name+'.blend')))
    print('EXPORTED',name, (output/(name+'.glb')).stat().st_size, 'bytes',len(bpy.context.scene.objects),'objects')
(output/'hardware-manifest.json').write_text(json.dumps(profiles,indent=2)+'\n')
