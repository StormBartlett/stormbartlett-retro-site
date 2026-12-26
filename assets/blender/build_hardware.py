"""Original portfolio hardware. Blender 4.1+: blender -b --python this_file -- --output public/models.
Author in Three.js coordinates (X right, Y up, Z toward visitor); glTF handles axis conversion.
"""
import bpy, bmesh, math, json, os, sys, argparse
from mathutils import Vector, Matrix, Euler
from pathlib import Path
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
p = argparse.ArgumentParser(); p.add_argument('--output', default='public/models'); p.add_argument('--sources'); p.add_argument('--only', help='Rebuild one asset, e.g. studio-pc, and update only its manifest entry'); p.add_argument('--classic-style', choices=['angular','rounded'], default='angular')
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

def spline(points, count, closed=False):
    """Catmull-Rom through tuples of any length: position, or position plus the size of a section."""
    n=len(points); out=[]
    for i in range(count):
        t=i*(n if closed else n-1)/(count if closed else count-1); k=min(int(t),n-1 if closed else n-2); f=t-k
        a,b,c,d=(points[j%n] if closed else points[max(0,min(n-1,j))] for j in (k-1,k,k+1,k+2))
        out.append(tuple(.5*(2*q+(r-p)*f+(2*p-5*q+4*r-s)*f*f+(3*q-p-3*r+s)*f**3) for p,q,r,s in zip(a,b,c,d)))
    return out

def oval(center, u, v, a, b, count=12, power=1):
    """A section across a path: `a` along u, `b` along v. A power below 1 squares it off."""
    ring=[]
    for k in range(count):
        c,s=math.cos(k*math.tau/count),math.sin(k*math.tau/count)
        x=math.copysign(abs(c)**power,c)*a; y=math.copysign(abs(s)**power,s)*b
        ring.append(tuple(center[i]+u[i]*x+v[i]*y for i in range(3)))
    return ring

def stadium(width, depth, radius, inset, y, z=0, steps=10):
    """A rounded rectangle lying at height `y`, drawn in by `inset`."""
    hw,hd,r=width/2-inset,depth/2-inset,max(.001,radius-inset); ring=[]
    for cx,cz,start in ((hw-r,hd-r,0),(-hw+r,hd-r,90),(-hw+r,-hd+r,180),(hw-r,-hd+r,270)):
        for i in range(steps+1):
            a=math.radians(start+i*90/steps); ring.append((cx+math.cos(a)*r,y,z+cz+math.sin(a)*r))
    return ring

def shell(name, rings, material, parent=None, closed=True, cap=False, flip=False):
    """Skins rings of points into one smooth surface. `closed` joins the last ring to the first."""
    n=len(rings[0]); m=len(rings); faces=[]
    for i in range(m if closed else m-1):
        for k in range(n):
            a,b,c,d=i*n+k,i*n+(k+1)%n,((i+1)%m)*n+(k+1)%n,((i+1)%m)*n+k; faces.append((d,c,b,a) if flip else (a,b,c,d))
    if cap: faces+=[tuple(range(n))[::-1],tuple((m-1)*n+k for k in range(n))]
    mesh=bpy.data.meshes.new(name); mesh.from_pydata([v3(p)[:] for ring in rings for p in ring],[],faces); mesh.update()
    if closed or cap:
        solid=bmesh.new(); solid.from_mesh(mesh); bmesh.ops.recalc_face_normals(solid,faces=solid.faces); solid.to_mesh(mesh); solid.free()
    for face in mesh.polygons: face.use_smooth=len(face.vertices)==4
    o=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(o)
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

# --- Workstation helpers. These devices are authored in decimetres, standing on y=0, so a part's
# --- desk placement is one scale (see RIG_PARTS) and the real datasheet sizes can be typed in.
def solid(name,verts,faces,material,parent=None,pos=(0,0,0),rotation=None,smooth=35,outward=True):
    """Closed or open mesh from Three.js coordinates; edges sharper than `smooth` degrees stay crisp."""
    import bmesh
    mesh=bpy.data.meshes.new(name); mesh.from_pydata([v3(v)[:] for v in verts],[],faces); mesh.update()
    if outward:
        b=bmesh.new(); b.from_mesh(mesh); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(mesh); b.free()
    mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons)); mesh.set_sharp_from_angle(angle=math.radians(smooth))
    o=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(o); o.location=v3(pos)
    return finish(o,name,material,parent,rotation)
def rounded(w,h,r,seg=6):
    r=min(r,w/2,h/2)
    return [(x+r*math.cos(math.radians(a+i*90/seg)),y+r*math.sin(math.radians(a+i*90/seg)))
        for x,y,a in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)] for i in range(seg+1)]
def prism(name,outline,depth,material,parent=None,pos=(0,0,0),rotation=None,smooth=35):
    """A flat outline in XY given thickness along Z."""
    n=len(outline)
    verts=[(x,y,z) for z in (-depth/2,depth/2) for x,y in outline]
    faces=[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    return solid(name,verts,faces,material,parent,pos,rotation,smooth)
def plate(name,pos,w,h,depth,radius,material,parent=None,rotation=None,chamfer=.012,seg=6):
    """Rounded, chamfered slab facing +Z: milled lids, fan frames, feet and buttons."""
    c=min(chamfer,depth*.45); n=4*(seg+1); inner=rounded(w-2*c,h-2*c,max(.004,radius-c),seg); outer=rounded(w,h,radius,seg)
    loops=[(inner,-depth/2),(outer,-depth/2+c),(outer,depth/2-c),(inner,depth/2)]
    verts=[(x,y,z) for loop,z in loops for x,y in loop]
    faces=[tuple(range(n))[::-1],tuple(range(3*n,4*n))]+[(k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i) for k in range(3) for i in range(n)]
    return solid(name,verts,faces,material,parent,pos,rotation)
FLAT=(-math.pi/2,0,0)   # lays a +Z-facing plate on the desk, facing up
RIGHT=(0,math.pi/2,0)   # turns it to face +X
BACK=(0,math.pi,0)
def boxes(name,items,material,parent=None,pos=(0,0,0),rotation=None,taper=0):
    """Many small blocks in one mesh. `taper` narrows each top, which is all a keycap needs."""
    verts=[];faces=[]
    for (x,y,z),(w,h,d) in items:
        n=len(verts)
        for sy in (-1,1):
            t=taper if sy>0 else 0
            verts.extend((x+sx*(w/2-t),y+sy*h/2,z+sz*(d/2-t)) for sx,sz in ((-1,-1),(1,-1),(1,1),(-1,1)))
        faces.extend(tuple(n+i for i in f) for f in [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)])
    return solid(name,verts,faces,material,parent,pos,rotation)
def dots(name,points,size,material,parent=None,pos=(0,0,0),rotation=None):
    """Perforations: small diamonds lying in XY, facing +Z."""
    verts=[];faces=[]
    for x,y in points:
        n=len(verts); s=size/2; verts.extend([(x+s,y,0),(x,y+s,0),(x-s,y,0),(x,y-s,0)]); faces.append((n,n+1,n+2,n+3))
    return solid(name,verts,faces,material,parent,pos,rotation,outward=False)
def arc(name,section,x0,x1,curve,material,parent=None,steps=28,smooth=30):
    """Sweeps a (y, z) outline sideways while `curve(x)` pushes it away: every curved part of the ultrawide."""
    n=len(section); verts=[]
    for i in range(steps+1):
        x=x0+(x1-x0)*i/steps; verts.extend((x,y,curve(x)+z) for y,z in section)
    faces=[tuple(range(n)),tuple(range(steps*n,(steps+1)*n))[::-1]]+[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(steps) for j in range(n)]
    return solid(name,verts,faces,material,parent,smooth=smooth)
def mark(body,pos,size,material='label',parent=None,rotation=None,align='CENTER'):
    """Printed lettering: one flat face per glyph, a tenth of the cost of raised type."""
    o=text('Mark '+body,body,pos,size,material,parent,rotation); o.data.extrude=0; o.data.resolution_u=2; o.data.fill_mode='FRONT'; o.data.align_x=align
    return o
def apple(size,pos,material,parent,rotation=None):
    """The rear logo, from the same outline as public/apple.svg."""
    def path(start,curves):
        out=[];x,y=start
        for a,b,c,d,e,f in curves:
            for i in range(5):
                t=i/5;u=1-t;out.append((x+3*u*u*t*a+3*u*t*t*c+t**3*e,y+3*u*u*t*b+3*u*t*t*d+t**3*f))
            x+=e;y+=f
        return [((px-256)/360*size,(232-py)/360*size) for px,py in out][::-1]
    body=[(-20.2,0,-41.7,-11.8,-55.5,-11.8),(-14.3,0,-35.6,11.3,-52.1,11.3),(-27,0,-52.9,-21.3,-72.6,-21.3),(-37.9,0,-97.4,56,-97.4,148.4),(0,89.4,77.5,183.5,114.9,183.5),(18.6,0,30.2,-10.9,52.6,-10.9),(22.9,0,30.7,10.9,52.6,10.9),(30,0,80,-52,103,-118),(-40,-14,-66,-46,-66,-88),(0,-40,20,-66,52,-84),(-20,-14,-34,-20,-54,-20)]
    leaf=[(11.4,-13.7,20.4,-33.1,17.1,-53.3),(-18.1,1.2,-39.2,12.7,-51.6,27.6),(-11.3,13.3,-21,32.9,-17.4,52.1),(19,.8,40,-12.7,51.9,-26.4)]
    return [prism(name,outline,.004,material,parent,pos,rotation) for name,outline in [('Apple',path((351.7,167.9),body)),('Apple leaf',path((316.6,80.6),leaf))]]
def node(name,parent,pos=(0,0,0),rotation=None,**extras):
    o=empty(name,pos,rotation,parent)
    for key,value in extras.items(): o[key]=value
    return o

def coolant(name,points,heat,parent,radius=.075,bend=.17,fitted=True,kind='tube'):
    """One run of the water loop. The page grows the tube and its moving coolant from the route kept on
    this node (WorkstationScene.tsx); only the metal fittings are modelled. `heat` is 0 cold to 1 hot.
    A `film` is the thin sheet of coolant showing through a milled channel, `radius` half its width."""
    node(name,parent,route=';'.join(','.join(str(round(v,4)) for v in p) for p in points),heat='%g,%g'%heat,radius=radius,bend=bend,kind=kind)
    if not fitted: return
    for a,b in ((points[0],points[1]),(points[-1],points[-2])):
        k=max(range(3),key=lambda i:abs(b[i]-a[i])); s=1 if b[k]>a[k] else -1; axis='xyz'[k]
        at=lambda d:tuple(v+(s*d if i==k else 0) for i,v in enumerate(a)); c=at(.10)
        for d,r,h in ((.025,.118,.05),(.07,.106,.04),(.130,.122,.084),(.188,.104,.034)): 
            o=cyl(name+' fitting',at(d),r*radius/.075,h,'nickel',axis,parent,24); shade_fitting(o,c,axis,s)

# --- Photographed parts. bake_card.py models the wet parts of the build in full detail and renders them in
# --- Cycles; build_hardware.py projects those pictures onto light geometry. Both read this one layout.
# --- Panel frame: X runs toward the back of the case, Y up, Z out through the side glass.
VIEW=(-.42,.15,.895)   # where the picture is taken from, halfway between square on and the front camera
CARD=dict(u=1.18,y=2.06,w=.28,L=2.72,H=1.40,
    acrylic=[(-1.22,-.50),(-1.10,-.62),(.80,-.62),(.92,-.50),(.92,.24),(.80,.36),(.46,.36),(.36,.46),(.36,.62),(-1.10,.62),(-1.22,.50)],
    nickel=[(-1.05,-.60),(.82,-.60),(.82,.34),(.44,.34),(.34,.44),(.34,.60),(-1.05,.60)],
    # Machined pockets as centre lines with a width; coolant runs in exactly these.
    channels=[([(-.40,.47),(-.40,.27),(-.26,.13)],.17),([(-.42,-.08),(-.62,-.08),(-.62,.30),(-.84,.30),(-.84,-.43),(.60,-.43),(.60,.16),(.44,.29),(.10,.29),(.10,.47)],.17),([(.08,-.08),(.33,-.08),(.33,.10),(.55,.10)],.15)],
    fins=(-.17,-.08,.50,.44),
    cord=[(-1.00,-.44),(-.88,-.565),(.64,-.565),(.765,-.44),(.765,.22),(.60,.425),(.235,.425),(.235,.575),(-.035,.575),(-.035,.425),(-.265,.425),(-.265,.575),(-.535,.575),(-.535,.445),(-.88,.445),(-1.00,.33)],
    island=[(-.735,.19),(-.735,-.30),(.475,-.30),(.475,-.02)],
    screws=[(-1.08,-.30),(-1.08,.05),(-1.08,.38),(-.72,.53),(-.15,.53),(.29,.53),(.72,.29),(.845,.02),(.845,-.30),(.70,-.545),(.30,-.575),(-.16,-.575),(-.62,-.575),(-.98,-.54)],
    terminal=(-.15,.835,.215,.98,.27,.36), ports=[(-.40,.835),(.10,.835)])
CPU=dict(u=1.30,y=3.66,w=-.06,size=.92)
PLATE=dict(u=.86,y=.77,w=.40,W=2.48,H=.86,
    channels=[([(-1.12,.18),(1.03,.18),(1.03,-.14),(-.55,-.14)],.15),([(-1.05,.30),(-1.05,-.26)],.13),([(-.55,-.14),(-.55,.01),(.86,.01)],.07)],
    screws=[(x,y) for x in (-1.17,-.60,0,.60,1.17) for y in (-.36,.36)])
# Pictures: name -> (file, pixel box in it, panel box it shows, depth of the plane it is taken on)
FANS=dict(u=-1.82,w=-.15,size=1.20,bore=.545,ring=.562); RAM=dict(u=(.24,.345,.45,.555),y=3.66,top=.026)
LID=dict(w=.965,fans=(-1.22,0,1.22)); TOWER=dict(u=-.82,w=.28,surface=3.44)
# The last sheet is not a photograph of the parts but of their light: the same parts with every lamp off and
# only their LEDs on. The page adds it over the photograph in whatever colour the build is wearing.
SHEETS={'wet':(1024,1024),'board':(1024,768),'case':(1024,1024),'lit':(1024,940)}
SHOTS={
    'card':('wet',(0,0,1024,652),(CARD['u']-1.46,CARD['y']-.76,CARD['u']+1.46,CARD['y']+1.10),CARD['w']+.16),
    'plate':('wet',(0,656,640,872),(PLATE['u']-1.28,PLATE['y']-.44,PLATE['u']+1.28,PLATE['y']+.44),PLATE['w']+.02),
    'cpu':('wet',(648,656,1016,1024),(CPU['u']-.50,CPU['y']-.50,CPU['u']+.50,CPU['y']+.50),CPU['w']),
    'fit_x':('wet',(0,880,136,1016),(-.17,-.17,.17,.17),0),'fit_y':('wet',(144,880,280,1016),(-.17,-.17,.17,.17),0),'fit_z':('wet',(288,880,424,1016),(-.17,-.17,.17,.17),0),
    'board':('board',(0,0,1024,768),(-.24,2.55,2.50,4.605),-.48),
    'fan':('case',(0,0,444,444),(-.63,-.63,.63,.63),.125),'blades':('case',(0,448,444,892),(-.56,-.56,.56,.56),.06),
    'ram':('case',(448,0,744,814),(.135,2.93,.665,4.39),.03),'tank':('case',(448,818,744,896),(-2.47,4.02,-1.17,4.363),-.235),
    'res':('case',(748,0,1020,896),(-1.46,.28,-.42,3.974),.60),'top':('case',(0,900,1024,1022),(-2.31,4.51,2.31,5.06),.965),
    'fan+':('lit',(0,0,500,500),(-.63,-.63,.63,.63),.125),'ram+':('lit',(504,0,708,562),(.135,2.93,.665,4.39),.03),
    'res+':('lit',(712,0,916,812),(-1.30,1.38,-.62,3.86),.59),'top+':('lit',(0,816,1024,938),(-2.31,4.51,2.31,5.06),.965),
}
def panel(x,y,z): return (-z,y,x)
def photo(o,shot,centre=(0,0,0),mirror=None,ink=None,remap=None):
    """Projects a picture onto a finished mesh along the direction it was taken from. Faces that direction
    cannot see take the darkest corner of the picture instead of a smear."""
    sheet,(x0,y0,x1,y1),(u0,v0,u1,v1),depth=SHOTS[shot]; SW,SH=SHEETS[sheet]
    bpy.context.view_layer.update(); mesh=o.data; world=o.matrix_world; root=o
    while root.parent: root=root.parent
    to_root=root.matrix_world.inverted()@world; turn=to_root.to_3x3().inverted().transposed()
    see=(0,0,1) if shot=='blades' else VIEW   # blades turn, so they are shot square on
    layer=mesh.uv_layers.get('UVMap') or mesh.uv_layers.new(name='UVMap')
    back=C.transposed()
    for face in mesh.polygons:
        n=back@(turn@face.normal); q=list(panel(*n))
        if mirror is not None: q[mirror]*=-1
        nu,nv,nw=q; facing=1 if remap else nu*see[0]+nv*see[1]+nw*see[2]
        for k in face.loop_indices:
            p=back@(to_root@mesh.vertices[mesh.loops[k].vertex_index].co); q=[v-w for v,w in zip(panel(*p),centre)]
            if mirror is not None: q[mirror]*=-1
            a,b,c=q; t=(depth-c)/see[2]; a+=see[0]*t; b+=see[1]*t
            if remap: a,b=remap(*q)
            px=x0+(a-u0)/(u1-u0)*(x1-x0); py=y0+(v1-b)/(v1-v0)*(y1-y0)
            if facing<.02: px,py=x0+3,y1-3
            layer.data[k].uv=(min(max(px,x0+1),x1-1)/SW,1-min(max(py,y0+1),y1-1)/SH)
    mesh.materials.clear(); mesh.materials.append(M[ink or 'photo '+sheet]); return o

def shade_fitting(o,centre,axis,sign):
    """All fittings are one part, photographed lying along each axis; the far-facing ones use it mirrored."""
    shot={'x':'fit_z','y':'fit_y','z':'fit_x'}[axis]; cx,cy,cz=panel(*centre); mirror=None
    along={'x':2,'y':1,'z':0}[axis]; out=sign if axis!='z' else -sign   # the picture's lip points along +panel axis
    photo(o,shot,(cx,cy,cz),mirror=along if out<0 else None)

def impeller(verts_along=13,verts_across=7,r=.53):
    """Nine swept blades as (vertices, faces), with the hub cap they grow from; shared by the picture and the rotor."""
    verts=[];faces=[]
    for i in range(9):
        start=len(verts)
        for j in range(verts_along):
            t=j/(verts_along-1)
            for k in range(verts_across):
                u=k/(verts_across-1); a=i*math.tau/9+.62*t*t-.16*t+(u-.5)*(.76-.20*t); d=r*(.20+.785*t-.030*(2*u-1)**4*t**4)
                verts.append((math.cos(a)*d,math.sin(a)*d,r*((u-.5)*(.17-.08*t)+.024*math.sin(u*math.pi))))
                if j and k: n=start+j*verts_across+k; faces.append((n-verts_across-1,n-1,n,n-verts_across))
    return verts,faces
def rotor(name,pos,parent):
    """One spinning mesh. Its local Z is the bearing axis, and its name is how the page finds it."""
    g=empty(name,pos,None,parent); verts,faces=impeller(); n=len(verts); hub=20
    for z,q in ((-.02,.135),(.062,.135),(.078,.112)): verts+=[(q*math.cos(i*math.tau/hub),q*math.sin(i*math.tau/hub),z) for i in range(hub)]
    for b in (0,1): faces+=[(n+b*hub+i,n+b*hub+(i+1)%hub,n+(b+1)*hub+(i+1)%hub,n+(b+1)*hub+i) for i in range(hub)]
    faces.append(tuple(n+2*hub+i for i in range(hub)))
    o=solid(name+' blade 0',verts,faces,'black',g,outward=False,smooth=50)
    return photo_local(o,'blades')
def photo_local(o,shot):
    """Projects straight along the mesh's own Z, whichever way it faces in the case."""
    sheet,(x0,y0,x1,y1),(u0,v0,u1,v1),_=SHOTS[shot]; SW,SH=SHEETS[sheet]; mesh=o.data; layer=mesh.uv_layers.new(name='UVMap'); back=C.transposed()
    for loop in mesh.loops:
        p=back@mesh.vertices[loop.vertex_index].co; layer.data[loop.index].uv=((x0+(p.x-u0)/(u1-u0)*(x1-x0))/SW,1-(y0+(v1-p.y)/(v1-v0)*(y1-y0))/SH)
    mesh.materials.clear(); mesh.materials.append(M['photo '+sheet]); return o
def bored(name,size,radius,bore,z0,z1,floor,parent,pos,seg=104):
    """A fan frame: rounded square, round bore, and a dark floor inside it."""
    def edge(a):
        x,y=math.cos(a),math.sin(a); k=size/2/max(abs(x),abs(y)); x*=k;y*=k; inner=size/2-radius
        if abs(x)>inner and abs(y)>inner:
            cx,cy=math.copysign(inner,x),math.copysign(inner,y); dx,dy=x-cx,y-cy; l=math.hypot(dx,dy) or 1; x,y=cx+dx/l*radius,cy+dy/l*radius
        return x,y
    angles=[i*math.tau/seg for i in range(seg)]; loops=[[(*edge(a),z0) for a in angles],[(*edge(a),z1) for a in angles],[(bore*math.cos(a),bore*math.sin(a),z1) for a in angles],[(bore*math.cos(a),bore*math.sin(a),floor) for a in angles]]
    verts=[v for l in loops for v in l]; faces=[(k*seg+i,k*seg+(i+1)%seg,(k+1)*seg+(i+1)%seg,(k+1)*seg+i) for k in range(3) for i in range(seg)]+[tuple(3*seg+i for i in range(seg))]
    return solid(name,verts,faces,'black',parent,pos,None,40,outward=False)
def pane(name,box_,w,parent):
    """A flat sheet in the panel frame, to carry light over what is behind it."""
    u0,v0,u1,v1=box_; return solid(name,[(u0,v0,w),(u1,v0,w),(u1,v1,w),(u0,v1,w)],[(0,1,2,3)],'black',parent,outward=False)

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
    return dict(id='classic',label='Classic Mac',asset='/models/studio-mac.glb',screen=dict(position=[0,.43,.295],rotation=[0,0,0],width=1.6,height=1.2,cssWidth=800,cssHeight=600,radius=24),framing=dict(target=[.25,-.15,.35],width=4.8,height=3.8,distance=8.6),keyboard=True,mouse=[1.9,-1.54,1.65],bounds=[1.0,2.9,.65,2.4])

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
    dz=.066;return dict(id='laptop',label='Studio Laptop',asset='/models/studio-laptop.glb',screen=dict(position=[0,-.03+math.sin(.15)*dz,-1.01+math.cos(.15)*dz],rotation=[-.15,0,0],width=3.45,height=2.15625,cssWidth=1000,cssHeight=625,radius=18),framing=dict(target=[.3,-.1,.30],width=6,height=3.8,distance=9.2),keyboard=False,mouse=[2.7,-1.54,1.4],bounds=[2.1,3.5,.6,2.2])

def pc():
    # The owner's desk. Everything here is in decimetres; 2.1 of them make one rig unit.
    DM=1/2.1
    for name,spec in {
      'graphite':('2b3036',.36,.45), 'steel':('6f767e',.34,.6), 'black':('0b0d10',.42,.1), 'aluminum':('b4bac1',.3,.55), 'keys':('14161a',.6,0),
      'space':('5d6167',.38,.5), 'studio':('d3d6da',.34,.42), 'nickel':('c3c9d0',.16,.82), 'turbine':('6d7c8a',.4,.25), 'white':('e9ecee',.36,.05),
      'led':('f2f8ff',.3,0,1.6), 'silver':('989fa7',.32,.5), 'red':('d8262c',.4,.1), 'glass':('a9c4cf',.14,.1,0,.10), 'acrylic':('cfe6f2',.10,.05,0,.16),
      'logo':('f7faff',.3,0,1.8),
    }.items(): M[name]=mat(name,*spec)

    # Kogan 40-inch 5K2K ultrawide, 94.6 x 41.8 cm, 1000R. z=0 is the chord through the two side edges:
    # the glass falls 12 cm away behind it, and the live desktop is bent to match (curvedScreen.ts).
    monitor=empty('Studio monitor',(0,-1.54,.295/.84)); monitor.scale=(DM,)*3
    R,hw=10,4.73; chord=math.sqrt(R*R-hw*hw)
    def curve(x): return chord-math.sqrt(R*R-x*x)
    bottom,top=1.61,5.79; aw,ah=9.29,9.29*27/64; cy=top-.07-ah/2; chin=cy-ah/2
    arc('Curved rear shell',[(bottom,-.005),(bottom,-.10),(bottom+.10,-.17),(bottom+.75,-.30),(top-.75,-.30),(top-.10,-.17),(top,-.10),(top,-.005)],-hw,hw,curve,'graphite',monitor,48)
    arc('Curved black glass',[(bottom+.05,-.03),(top-.03,-.03),(top-.03,-.010),(bottom+.05,-.010)],-hw+.03,hw-.03,curve,'black',monitor,48)
    arc('Curved chin',[(bottom,-.01),(chin-.008,-.01),(chin-.008,.016),(chin-.03,.026),(bottom+.02,.026),(bottom,.012)],-hw,hw,curve,'keys',monitor,48)
    arc('Curved top lip',[(top-.062,-.01),(top,-.01),(top,.012),(top-.012,.022),(top-.062,.022)],-hw,hw,curve,'keys',monitor,48)
    lean=math.asin(hw/R)
    for s in (-1,1): cube('Side lip',(s*(hw-.030),(top+bottom)/2,-.006),(.062,top-bottom,.060),'keys',.012,monitor,(0,-s*lean,0))
    mark('KOGAN',(-hw+.66,(bottom+chin)/2,curve(-hw+.66)+.034),.135,'label',monitor,(0,math.asin((hw-.66)/R),0))
    cyl('Power light',(hw-.40,(bottom+chin)/2,curve(hw-.40)+.024),.016,.02,'led',parent=monitor,verts=12)
    # Rear: electronics bulge, exhaust slots, port bay, joystick, the arm and its lift.
    back=curve(0)
    plate('Rear electronics bulge',(0,3.62,back-.32),3.3,2.3,.28,.18,'graphite',monitor,None,.06)
    ribs('Rear exhaust slots',(-1.35,4.42,back-.462),(.05,.36,.006),(.10,0,0),28,'black',monitor)
    plate('Rear port bay',(-.95,2.68,back-.46),1.25,.26,.02,.03,'black',monitor,None,.004,3)
    boxes('Rear ports',[((-1.42+i*.20,2.69,back-.475),(.145,.06,.012)) for i in range(4)]+[((-.60,2.69,back-.475),(.09,.035,.012)),((-.44,2.69,back-.475),(.12,.10,.012))],'steel',monitor)
    plate('Rear power inlet',(1.10,2.70,back-.465),.30,.22,.03,.03,'black',monitor,None,.004,3)
    cyl('Menu joystick',(1.52,3.05,back-.47),.045,.05,'steel',parent=monitor,verts=16)
    mark('KOGAN',(0,5.10,back-.305),.34,'steel',monitor,BACK)
    mark('40" 5K2K 1000R',(.92,3.05,back-.463),.11,'steel',monitor,BACK)
    plate('Stand mount',(0,3.55,back-.49),1.02,1.02,.08,.10,'steel',monitor)
    plate('Stand column',(0,2.12,back-.60),.52,4.0,.15,.07,'silver',monitor,None,.03)
    plate('Stand lift rail',(0,2.55,back-.69),.20,2.9,.04,.05,'black',monitor,None,.008)
    plate('Stand lift slider',(0,3.15,back-.72),.30,.34,.06,.05,'steel',monitor,None,.015)
    cyl('Cable pass',(0,1.10,back-.60),.17,.165,'black',parent=monitor)
    torus('Cable pass trim',(0,1.10,back-.52),.17,.018,'aluminum',parent=monitor)
    plate('Stand base',(0,.07,back+.10),3.0,2.2,.10,.26,'silver',monitor,FLAT,.02,8)
    boxes('Stand base pads',[((x,.01,back+.10+z),(.34,.02,.20)) for x in (-1.1,1.1) for z in (-.8,.8)],'rubber',monitor)

    macbook_stand(); mini_pc(); mac_studio(); tower()
    return dict(id='rgb',label='RTX Workstation',asset='/models/studio-pc.glb',
        screen=dict(position=[0,-1.54+cy*DM,.295/.84],rotation=[0,0,0],width=aw*DM,height=ah*DM,cssWidth=600*2*R*math.asin(aw/2/R)/ah,cssHeight=600,radius=4,
            curve=dict(radius=R*DM)),
        framing=dict(target=[.2,-.1,.30],width=10.6,height=4.3,distance=12),keyboard=True,mouse=[1.45,-1.54,1.95],bounds=[.95,2.75,1.35,2.75])

def macbook_stand():
    # MacBook Pro 16 (M1 Max), shut and standing on its hinge in a slim aluminium dock, lid to the room.
    root=empty('MacBook Pro in stand'); W,H,T=3.557,2.481,.168; y=.13+H/2
    plate('Dock foot',(0,.045,0),2.5,1.02,.09,.16,'aluminum',root,FLAT,.022,8)
    boxes('Dock foot pads',[((x,.006,z),(.3,.012,.14)) for x in (-.95,.95) for z in (-.34,.34)],'rubber',root)
    for s in (-1,1):
        plate('Dock cheek',(0,.23,s*.150),2.3,.36,.085,.10,'aluminum',root,None,.022,6)
        boxes('Dock felt',[((0,.24,s*.100),(2.1,.28,.014))],'rubber',root)
    book=empty('MacBook Pro 16',(0,y,0),None,root)
    plate('MacBook Pro base',(0,0,-.026),W,H,.112,.12,'space',book,None,.022,8)
    plate('MacBook Pro seam',(0,.002,.034),W-.03,H-.03,.014,.11,'black',book,None,.002,8)
    plate('MacBook Pro lid',(0,0,.0625),W,H,.045,.12,'space',book,None,.016,8)
    for part in apple(.52,(0,.02,.0875),'logo',book): part['control']='logo'
    node('Logo light',book,(0,.02,.0885),halo=.52)
    mark('MacBook Pro',(0,-.55,-.0845),.13,'steel',book,BACK)
    for x in (-1,1):
        for z in (-1,1): cyl('MacBook Pro foot',(x*1.5,z*1.0,-.088),.085,.014,'rubber',parent=book,verts=16)
    # Ports sit on the short edges once it stands up: MagSafe, USB-C and audio left, HDMI, USB-C and SD right.
    for s,items in ((-1,[(-.90,.19),(-.64,.09),(-.44,.09),(-.24,.045)]),(1,[(-.88,.16),(-.62,.09),(-.34,.26)])):
        boxes('MacBook Pro ports',[((s*(W/2-.003),py,-.026),(.012,w,.034)) for py,w in items],'black',book)

def mini_pc():
    # A generic 13 x 13 x 5 cm box: no badge, one light, every port it can fit.
    mini=empty('Mini PC'); f=.652
    plate('Mini PC body',(0,.275,0),1.30,1.30,.45,.15,'graphite',mini,FLAT,.02,8)
    plate('Mini PC lid',(0,.510,0),1.24,1.24,.03,.13,'keys',mini,FLAT,.010,8)
    dots('Mini PC lid vents',[((c-6)*.062+(r%2)*.031,(r-6)*.054) for r in range(13) for c in range(13) if math.hypot((c-6)*.062+(r%2)*.031,(r-6)*.054)<.36],.030,'steel',mini,(0,.5265,0),FLAT)
    boxes('Mini PC seam',[((0,.46,0),(1.306,.012,1.05)),((0,.46,0),(1.05,.012,1.306))],'black',mini)
    boxes('Mini PC feet',[((x,.025,z),(.18,.05,.18)) for x in (-.45,.45) for z in (-.45,.45)],'rubber',mini)
    boxes('Mini PC USB A',[((x,.27,f),(.145,.065,.014)) for x in (-.28,-.09)],'black',mini)
    boxes('Mini PC USB A tongue',[((x,.262,f+.006),(.115,.018,.008)) for x in (-.28,-.09)],'steel',mini)
    boxes('Mini PC USB C',[((.09,.27,f),(.095,.036,.014))],'black',mini)
    cyl('Mini PC audio',(.21,.27,f),.024,.014,'black',parent=mini,verts=12)
    power=cyl('Mini PC power',(.44,.27,f+.006),.060,.028,'silver',parent=mini,verts=20); power['control']='power'
    torus('Mini PC power light',(.44,.27,f+.006),.076,.011,'teal',parent=mini)
    for s in (-1,1): boxes('Mini PC side vents',[((s*.649,.27,-.34+i*.062),(.012,.24,.026)) for i in range(12)],'black',mini)
    boxes('Mini PC rear ports',[((x,.27,-.650),(w,h,.014)) for x,w,h in ((-.44,.15,.12),(-.25,.15,.12),(-.04,.15,.065),(.14,.15,.065),(.31,.095,.036),(.46,.08,.08))],'black',mini)

def mac_studio():
    # 19.7 x 19.7 x 9.5 cm of silver aluminium.
    root=empty('Mac Studio'); W,H=1.97,.95; mid=.05+(H-.05)/2; f=W/2
    cyl('Mac Studio foot',(0,.025,0),.84,.05,'black','y',root,40)
    plate('Mac Studio body',(0,mid,0),W,W,H-.05,.36,'studio',root,FLAT,.035,12)
    apple(.40,(0,H+.002,0),'steel',root,FLAT)
    boxes('Mac Studio USB C',[((x,.27,f-.004),(.092,.034,.014)) for x in (-.66,-.50)],'black',root)
    boxes('Mac Studio SD slot',[((-.20,.27,f-.004),(.26,.030,.014))],'black',root)
    cyl('Mac Studio light',(.62,.27,f-.002),.014,.012,'led',parent=root,verts=12)
    # The rear is one field of perforations over a strip of ports.
    dots('Mac Studio exhaust',[((c-14)*.050+(r%2)*.025,(r-4)*.044) for r in range(9) for c in range(28)],.030,'black',root,(0,.70,-f-.002),BACK)
    boxes('Mac Studio rear ports',[((x,.30,-f+.004),(w,h,.014)) for x,w,h in [(.62-i*.13,.092,.036) for i in range(4)]+[(.02,.15,.12),(-.17,.13,.13),(-.36,.15,.065),(-.36+.0,.15,.0),(-.55,.16,.055),(-.70,.05,.05)] if h],'black',root)

def tower():
    # Dual-chamber case, 26 x 52 x 53 cm, with no pillar where the front and side glass meet.
    case=empty('Custom RTX workstation')
    X,Z,Y0,Y1=1.30,2.65,.18,5.20; mid=(Y0+Y1)/2; tray=-.52
    for name in [*('photo '+sheet for sheet in SHEETS if sheet!='lit'),*('glow '+ink for ink in ('teal','violet','pink','glass'))]:
        m=mat(name,'ffffff',.5); sheet='lit' if name.startswith('glow') else name[6:]; t=m.node_tree; n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(str(Path(__file__).resolve().parent/'baked'/(sheet+'.png')))
        t.links.new(n.outputs[0],t.nodes['Principled BSDF'].inputs['Base Color']); M[name]=m
    for x,z in ((-1,-1),(-1,1),(1,-1)): plate('Case upright',(x*(X-.06),mid,z*(Z-.06)),.12,Y1-Y0,.12,.03,'white',case,None,.012,2)
    for x in (-1,1):
        for z in (-1,1): plate('Case foot',(x*.92,.09,z*2.1),.34,.46,.18,.05,'rubber',case,FLAT,.02,3)
    plate('Case floor',(0,Y0+.07,0),2*X,2*Z,.14,.05,'white',case,FLAT,.018,3)
    plate('Case blind panel',(-X+.03,mid,0),2*Z-.2,Y1-Y0-.16,.05,.03,'white',case,RIGHT,.01,3)
    ribs('Blind panel vents',(-X-.002,1.2,-2.1),(.008,1.7,.03),(0,0,.09),14,'black',case)
    boxes('Motherboard tray',[((tray-.03,mid,0),(.05,Y1-Y0-.2,2*Z-.14))],'white',case)
    ring('Lid frame',(0,Y1-.05,0),2*X,2*Z,.06,.20,'white',.10,case,FLAT)
    boxes('Dust filter',[((0,Y1-.07,-.10),(2.24,.03,4.6))],'black',case)
    boxes('Dust filter bars',[((0,Y1-.048,-2.32+i*.145),(2.16,.02,.05)) for i in range(31)],'graphite',case)
    boxes('Lid control strip',[((0,Y1-.04,2.33),(2.22,.05,.24))],'white',case)
    cyl('Case power switch',(-.72,Y1-.005,2.33),.075,.03,'silver','y',case,20); torus('Case power light',(-.72,Y1+.008,2.33),.075,.010,'teal','y',case)
    boxes('Case front ports',[((x,Y1-.008,2.33),(w,.014,.07)) for x,w in ((-.25,.16),(.02,.16),(.26,.10),(.48,.06))],'black',case)
    # Two sheets of tempered glass meeting at a bare corner, and a lit edge along the floor below them.
    boxes('Tempered glass',[((X-.008,mid+.05,.03),(.016,Y1-Y0-.26,2*Z-.12)),((.03,mid+.05,Z-.008),(2*X-.12,Y1-Y0-.26,.016))],'glass',case)
    boxes('Glass corner seam',[((X-.006,mid+.05,Z-.006),(.012,Y1-Y0-.26,.012))],'steel',case)
    boxes('Floor light',[((X-.03,Y0+.150,0),(.02,.022,5.0)),((.0,Y0+.150,Z-.03),(2.3,.022,.02))],'teal',case)

    # Everything behind the glass that is metal, acrylic or circuit board wears a Cycles picture (bake_card.py).
    # These meshes only have to put each part of the picture at its real depth.
    face=empty('Panel frame',(0,0,0),RIGHT,case)
    def shot(name,*meshes):
        for o in meshes: photo(o,name)
    def block(centre,size,parent=face): return boxes('Photo block',[((0,0,0),size)],None,parent,centre)
    def lift(outline,u,y): return [(u+a,y+b) for a,b in outline]
    # Motherboard.
    boxes('Board lower half',[((1.10,2.0,-.49),(2.44,1.12,.02))],'keys',face)
    shot('board',block((1.10,3.535,-.49),(2.44,1.95,.02)),block((2.17,3.72,-.26),(.22,1.46,.44)),block((1.12,2.86,-.435),(1.50,.25,.07)),block((-.05,3.34,-.41),(.11,.56,.14)),block((2.02,4.44,-.41),(.40,.11,.14)),
        block((1.93,3.80,-.40),(.22,1.08,.17)),block((1.33,4.40,-.40),(.90,.18,.17)))
    shot('board',*[block((1.93,3.80+((i+.5)/13-.5)*1.10,-.21),(.21,1.10/13*.42,.18)) for i in range(13)],*[block((1.33+((i+.5)/12-.5)*.92,4.40,-.21),(.92/12*.42,.17,.18)) for i in range(12)])
    # Memory: finned spreaders under a frosted light bar each.
    for i,colour in enumerate(('teal','violet','pink','teal')):
        m=RAM['u'][i]; shot('ram',block((m,RAM['y'],-.21),(.060,1.33,.43)),block((m,RAM['y'],.012),(.026,1.30,.046)))
        photo(pane('Memory light',(m-.0525,2.945,m+.0525,4.375),RAM['top']+.018,face),'ram+',ink='glow '+colour)

    # Radiators: one 360 under the lid, one 360 standing beside the board. Both wear three RGB fans.
    shot('top',block((0,4.90,LID['w']-.605),(4.52,.27,1.21)),*[block((u,4.655,LID['w']-.605),(1.19,.235,1.20)) for u in LID['fans']])
    fu,fw=FANS['u'],FANS['w']; tw_=TOWER['w']
    block_=block((fu,2.22,fw-.24),(1.16,3.72,.20)); photo(block_,'top',remap=lambda a,b,c:(b-2.22,4.90+(c-(fw-.24))*1.25))
    shot('tank',block((fu,4.19,-.37),(1.22,.32,.27))); boxes('Side radiator end',[((fu,.375,-.37),(1.22,.09,.27))],'keys',face)
    for i,colour in enumerate(('teal','violet','pink')):
        y=3.44-i*1.22; at=(fu,y,fw)
        photo(bored('Fan frame',FANS['size'],.09,FANS['bore']+.01,-.125,.125,-.05,face,at),'fan',at)
        rotor('Side RGB '+str(i),(fu,y,fw+.055),face)
        photo(pane('Fan light',(fu-.60,y-.60,fu+.60,y+.60),fw+.142,face),'fan+',at,ink='glow '+colour)
        u=LID['fans'][i]; photo(pane('Lid fan light',(u-.60,4.53,u+.60,4.765),LID['w']+.004,face),'top+',ink='glow '+colour)
        down=empty('Top fan',(.36,4.60,-u),(math.pi/2,0,0),case); rotor('Top RGB '+str(i),(0,0,0),down)
    # Processor block.
    u,y,w=CPU['u'],CPU['y'],CPU['w']; s=CPU['size']
    shot('cpu',prism('CPU frame',rounded(s,s,.12,5),.20,None,face,(u,y,w-.20)),prism('CPU acrylic',rounded(s-.06,s-.06,.11,5),.15,None,face,(u,y,w-.015)))
    ring('CPU block light',(u,y,w-.095),s-.02,s-.02,.11,.012,'violet',.014,face)
    # RTX 5090: PCB, the block on it, terminal, connectors and bracket.
    u,y,w=CARD['u'],CARD['y'],CARD['w']; L,H=CARD['L'],CARD['H']; tx,ty,tz,tw,th,td=CARD['terminal']
    shot('card',block((u,y,w-.1175),(L-.01,H-.01,.085)),prism('Card block',lift(CARD['acrylic'],u,y),.21,None,face,(0,0,w+.055)),
        prism('Card trim',lift([(-L/2+.02,-.70),(L/2-.02,-.70),(L/2-.02,-.60),(.98,-.60),(.93,-.635),(-1.14,-.635),(-1.20,-.60),(-L/2+.02,-.60)],u,y),.27,None,face,(0,0,w+.015)),
        plate('Card terminal',(u+tx,y+ty-.04,w+tz),tw,th+.08,td,.03,None,face,None,.022,2),block((u+.66,y+.62,w-.02),(.30,.17,.13)),block((u+L/2+.012,y,w+.02),(.018,H+.10,.40)),block((u+.075,y-H/2-.025,w-.085),(.78,.07,.02)))
    shot('card',*[block((u+1.03,y+b,w-.045),(.135,.135,.06)) for b in (-.46,-.30,-.14,.02,.18)],*[block((u+L/2-.075,y+b,w),(.14,.17,.15)) for b in (-.46,-.22,.02,.28)],
        *[cyl('Photo cap',(u-1.29,y+b,w-.035),.034,.08,'black',parent=face,verts=14) for b in (-.52,-.36,-.20,-.04,.12,.28,.44)],*[cyl('Photo screw',(u+a,y+b,w+.166),.044,.012,'black',parent=face,verts=14) for a,b in CARD['screws']])
    boxes('Card light edge',[((u-.13,y-.628,w+.160),(1.90,.010,.006))],'pink',face)
    boxes('Riser slot',[((u+.075,1.30,w-.09),(1.0,.10,.12))],'black',face); boxes('Riser bracket',[((u,1.27,.02),(2.3,.05,.34))],'graphite',face); boxes('Riser legs',[((u+s_*1.05,.78,.02),(.08,.94,.10)) for s_ in (-1,1)],'graphite',face)
    # Distribution plate.
    u,y,w,W,Hh=PLATE['u'],PLATE['y'],PLATE['w'],PLATE['W'],PLATE['H']
    shot('plate',prism('Distro body',rounded(W,Hh,.08,4),.18,None,face,(u,y,w-.07)),*[cyl('Photo screw',(u+a,y+b,w+.026),.038,.012,'black',parent=face,verts=14) for a,b in PLATE['screws']])

    # Sleeved, combed looms: 24-pin into the tray, and twelve leads from the card's 12V-2x6.
    for y,z,h in ((3.34,.40,.72),(2.98,.36,.36)): plate('Tray grommet',(tray,y,z),.20,h,.04,.09,'rubber',case,RIGHT,.012,5)
    for i in range(12):
        y=3.10+i*.0435; hose('Sleeved 24-pin lead',[(-.35,y,.05),(-.21,y,.08),(-.18,y,.20),(-.24,y,.34),(tray,y,.40)],.0195,'white',case)
    boxes('Cable comb',[((-.18,3.34,.20),(.030,.57,.024))],'black',case)
    for i in range(6):
        for j in range(2):
            x,z,y=.235+j*.048,-1.95+i*.044,2.872+(5-i)*.044
            hose('Sleeved GPU lead',[(x,2.765,z),(x,y-.05,z),(x,y,z+.05),(x,y,-.60),(x,y,.24),(x-.08,y,.34),(tray,y,.36)],.0195,'white',case)
    boxes('GPU cable comb',[((.259,2.982,z),(.105,.275,.022)) for z in (-1.45,-.22)],'black',case)

    # Reservoir tower on its pump: the bright thing in the middle of the build. The glass itself is only its
    # reflections, added over the coolant the page draws inside.
    rx,rz=TOWER['w'],-TOWER['u']; ru=TOWER['u']
    def turned_(name,y,r,h,verts=40): return cyl(name,(ru,y,rx),r,h,'black','y',face,verts)
    shot('res',plate('Pump housing',(ru,1.00,rx),.74,.62,.74,.10,None,face,None,.03,4),block((ru,.50,rx),(.60,.40,.60)),
        turned_('Lower collar',1.36,.37,.10),turned_('Upper collar',3.82,.37,.10),turned_('Reservoir cap',3.90,.33,.08),
        *[cyl('Reservoir rod',(ru+.345*math.cos(a),2.59,rx+.345*math.sin(a)),.018,2.40,'black','y',face,10) for a in (math.pi/4+i*math.pi/2 for i in range(4))])
    cap=cyl('Pump cap',(ru,1.00,rx+.395),.215,.06,'black','z',face,40); shot('res',cap); cap['control']='pump'
    flange=cyl('Pump flange',(ru,1.00,rx+.378),.285,.035,'black','z',face,40); shot('res',flange)
    # The pump's ring borrows the fan's light, scaled down.
    k=.235/FANS['ring']; photo(pane('Pump light',(ru-.29,.71,ru+.29,1.29),rx+.432,face),'fan+',ink='glow pink',remap=lambda a,b,c:((a-ru)/k,(b-1.00)/k))
    photo(turned_('Reservoir glass',2.62,.312,2.34,48),'res+',ink='glow glass')
    node('Reservoir fluid',case,(rx,1.41,rz),reservoir=.272,level=TOWER['surface']-1.41)

    # The loop, in order: pump, plate, card, processor, lid radiator, side radiator, back to the tower.
    port=CARD['w']+tz+td/2+.004; py=CARD['y']+ty; pa,pb=[-(CARD['u']+a) for a,_ in CARD['ports']]; front=PLATE['w']+.022; head=CPU['w']+.062
    coolant('Loop pump to plate',[(PLATE['w']-.05,.95,.47),(PLATE['w']-.05,.95,.36)],(0,0),case,fitted=False)
    coolant('Loop plate to card',[(front,.95,.26),(.92,.95,.26),(.92,py,.26),(.92,py,pa),(port,py,pa)],(.03,.10),case)
    coolant('Loop card to processor',[(port,py,pb),(.92,py,pb),(.92,3.46,pb),(head,3.46,pb)],(.78,.86),case)
    coolant('Loop processor to lid',[(head,3.86,-1.50),(.42,3.86,-1.50),(.42,3.86,-2.18),(.42,4.77,-2.18)],(.95,1),case)
    coolant('Loop lid to side',[(.42,4.77,2.16),(.42,4.20,2.16),(tray+.28,4.20,2.16)],(.62,.52),case)
    coolant('Loop side to tower',[(tray+.28,4.20,1.44),(rx,4.20,1.44),(rx,4.20,rz),(rx,3.94,rz)],(.22,.05),case)
    coolant('Loop drain',[(front,.52,.10),(.72,.52,.10)],(.02,.02),case)
    cyl('Drain valve body',(.80,.52,.10),.105,.18,'nickel','x',case,20); cyl('Drain valve cap',(.92,.52,.10),.085,.07,'keys','x',case,16)
    cyl('Drain valve stem',(.80,.64,.10),.03,.10,'nickel','y',case,12); plate('Drain valve handle',(.80,.70,.19),.09,.34,.035,.04,'red',case,FLAT,.01,4)
    # The sheet of coolant in each milled channel, moved to where the picture shows that channel.
    def film(part,surface,depth,heats):
        t=(surface-depth)/VIEW[2]; du,dv=part['u']+VIEW[0]*t,part['y']+VIEW[1]*t; at=part['w']+surface+.004
        for i,((points,width),heat) in enumerate(zip(part['channels'],heats)):
            if part is CARD and i==2: points=points[:-1]+[(.445,.10)]   # stops where the outer run already covers it
            coolant('Film %s %d'%(part is CARD and 'card' or 'plate',i),[(at,b+dv,-(a+du)) for a,b in points],heat,case,width*.45,width*.68,False,'film')
    film(CARD,.160,.070,((.05,.18),(.30,.88),(.30,.55)))
    film(PLATE,.020,-.070,((0,.08),(0,.02),(.08,.10)))

    # Rear: IO, slots, exhaust and the supply, for the reverse orbit.
    boxes('Rear panel',[((0,mid,-Z+.03),(2*X-.2,Y1-Y0-.2,.04))],'white',case)
    rear=empty('Rear side',(0,0,-Z+.008),BACK,case)   # local X is mirrored back here
    plate('Rear IO shield',(.28,3.62,.006),.42,1.55,.02,.02,'graphite',rear,None,.003,2)
    boxes('Rear IO ports',[((.28,3.00+i*.155,.018),(.26 if i%3 else .30,.09,.012)) for i in range(9)],'black',rear)
    ribs('Rear exhaust slots',(-1.0,3.05,.012),(.05,1.2,.010),(.115,0,0),9,'black',rear)
    plate('Rear card bracket',(-.30,2.06,.006),.40,1.46,.02,.02,'steel',rear,None,.003,2)
    boxes('Rear DisplayPort',[((-.30,2.50-i*.24,.020),(.055,.16,.014)) for i in range(3)],'black',rear); boxes('Rear HDMI',[((-.30,1.74,.020),(.050,.145,.014))],'black',rear)
    boxes('Rear bracket vents',[((-.18,1.50+i*.085,.018),(.09,.040,.010)) for i in range(14)],'black',rear)
    plate('Supply plate',(.80,1.05,.006),.72,1.44,.02,.03,'graphite',rear,None,.003,2)
    ribs('Supply grille',(.52,1.28,.020),(.03,.80,.008),(.062,0,0),10,'black',rear)
    boxes('Supply socket',[((.68,.54,.022),(.28,.22,.02)),((.98,.54,.022),(.12,.16,.02))],'black',rear)

def spatial():
    # Generation IV: no computer at all, only a pair of glasses on a charging stand. The live
    # desktop floats above them. One acetate front with real face-form curvature, a metal brow
    # line, clear lenses and arms thick enough to believe in.
    M.update({n:mat(n,*a) for n,a in {
      'acetate':('16202c',.2,.12),'champagne':('d3b27c',.24,.82),'lens':('5f8fb8',.05,.3,0,.5),
      'teal':('5de8d2',.3,.1,1.3),'silicone':('c9d3da',.42,0,0,.72),'sapphire':('123a66',.08,.4),'obsidian':('0a0f16',.12,.35)}.items()})
    # Drawn about three times too big, where the detail is easy to place, then set to their real 15.5 cm.
    G,S=(0,-1.0,.50),.35
    glasses=empty('Spatial glasses',G,rotation=(-.14,0,0));glasses.scale=(S,S,S)
    # SpatialScene lifts this whole node off the stand, so the static batching must leave it whole.
    glasses['loose']=True
    def wrap(x):return -.13*(x/.83)**2
    outline=spline([(.300,.180),(.105,.236),(-.155,.226),(-.292,.135),(-.300,-.030),(-.215,-.192),(-.030,-.250),(.165,-.216),(.292,-.085),(.326,.070)],72,True)
    for side in (-1,1):
      mirror=side<0;cx=.415
      at=lambda x,y,z=0,side=side:(side*x,y,wrap(x)+z)
      # Rim: a fatter brow and outer corner, thinner under the eye.
      rim=[];brow=[]
      for i,(x,y) in enumerate(outline):
        (ax,ay),(bx,by)=outline[i-1],outline[(i+1)%72];length=math.hypot(bx-ax,by-ay);nx,ny=(by-ay)/length,-(bx-ax)/length
        if nx*x+ny*y<0:nx,ny=-nx,-ny
        up=max(0,min(1,(y+.02)/.22));out=max(0,min(1,x/.3));half=.017+.013*up+.006*out;depth=.028+.006*up
        rim.append([at(cx+x+nx*(half+half*c),y+ny*(half+half*c),depth*s) for c,s in ((math.copysign(abs(math.cos(k*math.tau/14))**.6,math.cos(k*math.tau/14)),math.copysign(abs(math.sin(k*math.tau/14))**.6,math.sin(k*math.tau/14))) for k in range(14))])
        if y>.135:brow.append((i,cx+x+nx*half*1.05,y+ny*half*1.05,depth,nx,ny))
      shell('Acetate rim',rim,'acetate',glasses,flip=mirror)
      # The run crosses the end of the loop, so start it at the inner corner.
      brow.sort(key=lambda b:b[1])
      shell('Metal brow line',[oval(at(x,y,depth-.001),(side*nx,ny,0),(0,0,1),.0085*min(1,.25+k*.25,.25+(len(brow)-1-k)*.25),.0065,8) for k,(i,x,y,depth,nx,ny) in enumerate(brow)],'champagne',glasses,closed=False,cap=True,flip=not mirror)
      # Lens: a single bulged sheet; the shader treats both faces as glass.
      sheet=[[at(cx+x*s,y*s,.026*(1-s*s)-.004) for x,y in outline] for s in (1.012,.86,.68,.48,.27,.002)]
      shell('Tinted lens',sheet,'lens',glasses,closed=False,flip=mirror)
      # Light engine: where the picture enters the glass.
      cube('Light engine',at(.72,.135,-.052),(.075,.052,.05),'obsidian',.01,glasses)
      cube('Light engine window',at(.692,.12,-.032),(.02,.03,.012),'teal',.003,glasses)
      # Corner camera with a machined ring, and a recording light on one side only.
      cyl('Camera barrel',at(.775,.175,.036),.027,.024,'obsidian',parent=glasses,verts=24)
      torus('Camera ring',at(.775,.175,.048),.0265,.0038,'champagne',parent=glasses)
      cyl('Camera sapphire',at(.775,.175,.049),.0165,.006,'sapphire',parent=glasses,verts=20)
      cyl('Camera iris',at(.775,.175,.0535),.0065,.003,'black',parent=glasses,verts=12)
      # End piece: turns the corner from the front into the arm.
      corner=spline([at(.735,.150)+(.045,.030),at(.800,.158)+(.050,.032),(side*.846,.152,-.165,.052,.028),(side*.853,.146,-.245,.050,.025)],9)
      ring_=[]
      for i,(x,y,z,a,b) in enumerate(corner):
        p,q=corner[max(0,i-1)],corner[min(8,i+1)];dx,dz=q[0]-p[0],q[2]-p[2];l=math.hypot(dx,dz);ring_.append(oval((x,y,z),(0,1,0),(dz/l,0,-dx/l),a,b))
      shell('End piece',ring_,'acetate',glasses,closed=False,cap=True,flip=not mirror)
      # Three-knuckle hinge.
      for k in range(3):cyl('Hinge knuckle',(side*.838,.180-k*.034,-.262),.0135,.030,'champagne' if k==1 else 'silver','y',glasses,14)
      cyl('Hinge screw',(side*.838,.200,-.262),.008,.006,'silver','y',glasses,10)
      # Arm: battery and radio up front, slim over the ear, a weighted tip.
      path=spline([(.853,.146,-.275,.052,.027),(.858,.146,-.42,.056,.029),(.852,.146,-.68,.052,.027),(.838,.143,-.92,.040,.021),(.820,.118,-1.10,.030,.018),(.804,.040,-1.245,.029,.018),(.792,-.070,-1.350,.034,.020),(.786,-.150,-1.405,.026,.016)],30)
      arm=[];line=[]
      for i,(x,y,z,a,b) in enumerate(path):
        p,q=path[max(0,i-1)],path[min(29,i+1)];dy,dz=q[1]-p[1],q[2]-p[2];l=math.hypot(dy,dz);u=(0,-dz/l,dy/l)
        arm.append(oval((side*x,y,z),u,(side,0,0),a,b))
        if 2<=i<=17:line.append(oval((side*(x+b*.98),y+a*.42,z),u,(side,0,0),.0045,.004,8))
      shell('Arm',arm,'acetate',glasses,closed=False,cap=True,flip=not mirror)
      shell('Arm inlay',line,'champagne',glasses,closed=False,cap=True,flip=not mirror)
      cube('Touch strip',(side*.8875,.132,-.52),(.004,.026,.27),'obsidian',.001,glasses)
      cyl('Status light',(side*.886,.132,-.335),.0075,.006,'teal','x',glasses,14)
      # Nose pads on their own thin wires.
      hose('Pad wire',[at(.118,.030,-.026),(side*.108,.012,-.075),(side*.088,-.030,-.088)],.0052,'champagne',glasses)
      pad=[]
      for i in range(9):
        t=i/8;h=math.sin(math.pi*min(.97,max(.03,t)));y=.018-t*.118;x=.074+t*.030
        pad.append(oval((side*x,y,-.090+.012*t),(side*.35,0,.937),(side*.937,0,-.35),.026*h**.6,.0095*h**.6,10,.9))
      shell('Nose pad',pad,'silicone',glasses,closed=False,cap=True,flip=not mirror)
    # Keyhole bridge: two arches of the same acetate, metal between them.
    arch=spline([(-.125,.120,.030,.030),(-.060,.150,.027,.030),(0,.160,.025,.030),(.060,.150,.027,.030),(.125,.120,.030,.030)],15)
    def across(points,z=0,k=1):
      out=[]
      for i,(x,y,a,b) in enumerate(points):
        p,q=points[max(0,i-1)],points[min(len(points)-1,i+1)];dx,dy=q[0]-p[0],q[1]-p[1];l=math.hypot(dx,dy);out.append(oval((x,y,wrap(x)+z),(-dy/l,dx/l,0),(0,0,1),a*k,b*k))
      return out
    shell('Bridge',across(arch),'acetate',glasses,closed=False,cap=True)
    shell('Bridge inlay',across([(x,y+.004,.0085,.0065) for x,y,a,b in arch[2:-2]],.030),'champagne',glasses,closed=False,cap=True)
    # The stand: a small weighted foot, a slim column, a rest for the bridge and one rail for the arms.
    def real(x,y,z):return (x*S,G[1]+(y+1.05)*S,G[2]+(z-.62)*S)
    def slab(name,w,d,r,profile,material,z=0):
      top=stadium(w,d,r,profile[-1][0],profile[-1][1],z)
      shell(name,[stadium(w,d,r,i,y,z) for i,y in profile],material,closed=False,flip=True)
      n=len(top);mesh=bpy.data.meshes.new(name+' face');mesh.from_pydata([v3(p)[:] for p in top],[],[tuple(range(n))[::-1]]);mesh.update()
      o=bpy.data.objects.new(name+' face',mesh);bpy.context.collection.objects.link(o);finish(o,o.name,material)
    foot=.34
    slab('Stand foot',.56,.38,.12,[(.008,-1.540),(.008,-1.533)],'rubber',foot)
    slab('Stand tray',.58,.40,.13,[(.008,-1.533),(.002,-1.530),(0,-1.524),(0,-1.506),(.003,-1.500),(.009,-1.497),(.020,-1.4965)],'aluminum',foot)
    slab('Stand glass',.58,.40,.13,[(.022,-1.497),(.023,-1.4945),(.026,-1.494)],'obsidian',foot)
    hose('Stand column',[(0,-1.495,foot),(0,-1.30,foot),(0,-1.115,foot)],.0135,'aluminum',None)
    cyl('Column collar',(0,-1.490,foot),.026,.010,'aluminum','y',verts=28)
    rest=spline([(0,-1.120,foot,.013,.012),(0,-1.085,foot+.035,.012,.010),(0,-1.030,foot+.105,.011,.006),real(0,-.985,.612)+(.0125,.006),real(0,-.955,.606)+(.009,.004)],14)
    rows=[]
    for i,(x,y,z,a,b) in enumerate(rest):
      p,q=rest[max(0,i-1)],rest[min(13,i+1)];dy,dz=q[1]-p[1],q[2]-p[2];l=math.hypot(dy,dz);rows.append(oval((x,y,z),(1,0,0),(0,-dz/l,dy/l),a,b,14,.75))
    shell('Bridge rest',rows,'aluminum',closed=False,cap=True)
    ends=[real(x,-1.085,-.330) for x in (-.905,.905)]
    hose('Arm rail',[ends[0],(ends[0][0]*.93,ends[0][1]-.022,ends[0][2]),(-.16,-1.090,.235),(0,-1.115,foot),(.16,-1.090,.235),(ends[1][0]*.93,ends[1][1]-.022,ends[1][2]),ends[1]],.0075,'aluminum',None)
    for x,y,z in ends:cyl('Rail stop',(x,y,z),.011,.014,'rubber','y',verts=16)
    return dict(id='spatial',label='Storm Glasses',asset='/models/studio-glasses.glb',screen=dict(position=[0,-.13,-.2],rotation=[0,0,0],width=2.4,height=1.284,cssWidth=1122,cssHeight=600.27,radius=34),framing=dict(target=[0,-.4,.30],width=4.4,height=3.0,distance=7.6),keyboard=False,mouse=[1.9,-1.54,1.45],bounds=[1.2,2.9,1.2,2.6])

def bake_parts():
    """Joins the workstation's static pieces per part and finish. The page batches them the same way,
    so this only drops the JSON for several hundred nodes. Rotors and controls keep their own nodes."""
    bpy.context.view_layer.update(); depsgraph=bpy.context.evaluated_depsgraph_get(); groups={}; stale=set()
    for o in list(bpy.context.scene.objects):
        if o.type!='MESH' or ' blade ' in o.name or 'control' in o.keys(): continue
        root=o
        while root.parent: root=root.parent
        mesh=bpy.data.meshes.new_from_object(o.evaluated_get(depsgraph))
        # Only photographed parts keep texture coordinates; anywhere else they are dead weight.
        if not mesh.materials[0].name.startswith(('photo','glow')):
            while mesh.uv_layers: mesh.uv_layers.remove(mesh.uv_layers[0])
        mesh.transform(root.matrix_world.inverted()@o.matrix_world)
        groups.setdefault((root,mesh.materials[0].name),[]).append((o,mesh)); stale.add(o)
    for (root,finish_name),items in groups.items():
        parts=[]
        for o,mesh in items:
            part=bpy.data.objects.new(root.name+' '+finish_name,mesh); bpy.context.collection.objects.link(part); part.parent=root; parts.append(part)
        bpy.ops.object.select_all(action='DESELECT')
        for part in parts: part.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]
        if len(parts)>1: bpy.ops.object.join()
    for o in stale: bpy.data.objects.remove(o,do_unlink=True)
    # Empty groups with nothing left inside are only weight.
    pruning=True
    while pruning:
        idle=[o for o in bpy.context.scene.objects if o.type=='EMPTY' and not o.children and not o.keys()]
        for o in idle: bpy.data.objects.remove(o,do_unlink=True)
        pruning=bool(idle)

manifest=output/'hardware-manifest.json'
profiles=json.loads(manifest.read_text()) if opt.only else []
for factory,name in [(classic,'studio-mac'),(laptop,'studio-laptop'),(pc,'studio-pc'),(spatial,'studio-glasses')]:
    if opt.only and opt.only!=name: continue
    reset(); profile=factory()
    match=[i for i,old in enumerate(profiles) if old['id']==profile['id']]
    if match: profiles[match[0]]=profile
    else: profiles.append(profile)
    # Convert type and hoses to meshes; geometry/modifiers remain reproducible in this source.
    for o in list(bpy.context.scene.objects):
      if o.type in ('FONT','CURVE'):
        bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH')
    if name=='studio-pc': bake_parts()
    bpy.ops.object.select_all(action='SELECT')
    # The glasses have no textures, and bake_parts strips the workstation's spare UVs. Omitting them saves space
    # and lets Three batch custom geometry, primitives and converted lettering into one draw per static finish.
    bpy.ops.export_scene.gltf(filepath=str(output/(name+'.glb')),export_format='GLB',export_image_format='JPEG' if name=='studio-pc' else 'AUTO',export_jpeg_quality=88,
        use_selection=True,export_apply=True,export_extras=True,export_texcoords=name!='studio-glasses',
        export_cameras=False,export_lights=False)
    if opt.sources:
      Path(opt.sources).mkdir(parents=True,exist_ok=True);bpy.ops.wm.save_as_mainfile(filepath=str(Path(opt.sources)/(name+'.blend')))
    print('EXPORTED',name, (output/(name+'.glb')).stat().st_size, 'bytes',len(bpy.context.scene.objects),'objects')
manifest.write_text(json.dumps(profiles,indent=2)+'\n')
