"""Render the dipping scene with Blender. Needs Python 3.13 and `pip install bpy==5.3.1`.

    mkdir -p out/full out/fr
    python scripts/dip_scene.py tongs  out/full .9 40
    python scripts/dip_scene.py finish out/full .9 48
    python scripts/dip_scene.py plate  out/full .9 48
    python scripts/dip_scene.py frames out/fr .8 28 $(seq -s, 0 45) .125 .285 .715 .48 .765
    python scripts/dip_pack.py out photos/dip plates frames

`info` instead prints where things sit in the picture, which is what SET in app.js holds.
"""
import bpy,sys,math,json,os
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as wcv
mode=sys.argv[1];OUT=sys.argv[2];K=float(sys.argv[3]);SPP=int(sys.argv[4]);extra=sys.argv[5:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene;sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=SPP;cy.use_denoising=True;cy.use_adaptive_sampling=True;cy.adaptive_threshold=.02;cy.max_bounces=6
sc.render.resolution_x=1800;sc.render.resolution_y=1500;sc.render.resolution_percentage=int(100*K);sc.view_settings.view_transform='Standard'
sc.render.image_settings.file_format='PNG';sc.render.threads_mode='FIXED';sc.render.threads=int(os.environ.get('TH','4'))
def mat(name,col,rough=.5,**k):
  m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=rough
  for n,v in k.items():b.inputs[n.replace('_',' ')].default_value=v
  return m,b
def noise(m,b,scale,bump,lo=None,hi=None,detail=8,dist=.02,stretch=None):
  t=m.node_tree;n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=detail
  c=t.nodes.new('ShaderNodeTexCoord');mp=t.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=stretch or (1,1,1);t.links.new(c.outputs['Object'],mp.inputs[0]);t.links.new(mp.outputs[0],n.inputs['Vector'])
  if bump:
    u=t.nodes.new('ShaderNodeBump');u.inputs['Strength'].default_value=bump;u.inputs['Distance'].default_value=dist;t.links.new(n.outputs[0],u.inputs['Height']);t.links.new(u.outputs[0],b.inputs['Normal'])
  if lo:
    r=t.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.3;r.color_ramp.elements[1].position=.72;r.color_ramp.elements[0].color=(*lo,1);r.color_ramp.elements[1].color=(*hi,1);t.links.new(n.outputs[0],r.inputs[0]);t.links.new(r.outputs[0],b.inputs['Base Color'])
def mesh(name,v,f,m,smooth=True):
  me=bpy.data.meshes.new(name);me.from_pydata(v,[],f);me.materials.append(m)
  if smooth:me.shade_smooth()
  o=bpy.data.objects.new(name,me);sc.collection.objects.link(o);return o
def lathe(name,prof,m,n=160):
  v=[(r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n),z) for r,z in prof for i in range(n)];f=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(prof)-1) for i in range(n)];return mesh(name,v,f,m)
# world: z up, camera looks along +y. Liquid surface at z=0, tile plane y=0. Frame height 10 units.
R=2.38;FL=-2.95
wood,b=mat('table',(.3,.2,.12),.5);noise(wood,b,1.3,.16,(.33,.30,.262),(.45,.415,.37),14,.03)
o=mesh('table',[(-30,-14,FL),(30,-14,FL),(30,6.5,FL),(-30,6.5,FL),(-30,6.5,FL-3),(30,6.5,FL-3)],[(0,1,2,3),(3,2,5,4)],wood,False)
wall,b=mat('wall',(.6,.57,.52),.9);noise(wall,b,.55,.5,(.63,.60,.555),(.69,.665,.625),9,.12)
mesh('wall',[(-40,12,-20),(40,12,-20),(40,12,40),(-40,12,40)],[(0,1,2,3)],wall,False)
if mode!='finish':
  pl,b=mat('bucket',(.78,.76,.71),.38,Subsurface_Weight=.0);noise(pl,b,3,.06,(.72,.695,.64),(.80,.78,.73),6,.02)
  p=[(0,FL),(R*.82,FL),(R*.845,FL+.05),(R*.86,FL+.15)]
  top=.40
  for z,dr in [(-.55,0),(-.50,.05),(-.40,.06),(-.35,.01),(-.12,.01),(-.07,.06),(-.03,.06),(.02,.02),(.14,.02),(.18,.13),(.25,.16),(.33,.16),(top,.12),(top+.03,.06),(top,-.0),(.28,-.03)]: p.append((R*(1+(z)*.045)+dr,z))
  p+=[(R-.03,-.2),(R-.06,-1.2),(0,-1.2)]
  lathe('bucket',p,pl)
def ease(x):x=min(1,max(0,x));return x*x*(3-2*x)
def lift(t): return 1-ease((t-.6)/1.4)+ease((t-3.0)/1.7)   # 1 up, 0 fully under
HI=.55;DEEP=2.42                                               # tile's tip above and below the surface
tip=lambda t:HI*lift(t)-DEEP*(1-lift(t))
def waves(x,y,t):
  h=0
  # distance to the slab's waterline
  dx=max(abs(x)-1.25,0);dy=max(abs(y)-.16,0);d=math.hypot(dx,dy);e=max(0,1-(math.hypot(x,y)/R)**6)
  # moments when the tile moves through the surface
  for t0,a,w in [(.95,.030,.9),(1.3,.026,.8),(1.7,.018,.9),(3.15,.022,.9),(3.6,.024,.8),(4.05,.026,.8),(4.35,.034,.7)]:
    s=t-t0
    if s<=0:continue
    q=d-1.35*s;h+=a*math.exp(-1.15*s)*min(1,s*6)*math.cos(q*7.2/w)*math.exp(-(q/.75)**2)
  for t0,px,a in [(5.02,-.45,.05),(5.42,.5,.045),(5.95,.1,.045)]:
    s=t-t0
    if s<=0:continue
    r=math.hypot(x-px,y);q=r-1.5*s;h+=a*math.exp(-1.7*s)*math.cos(q*11)*math.exp(-(q/.35)**2)
  # glaze clings to the tile where it meets it
  T=tip(t);touch=min(1,max(0,-T/.1));h+=touch*(.05 if t<2.6 else .11)*math.exp(-d/.12)
  return h*e
gl,b=mat('glaze',(1,1,1),.16,Coat_Weight=.6,Coat_Roughness=.05);GB=b
def liquid(t,old=[None]):
  if old[0]:bpy.data.objects.remove(old[0])
  nr,na=150,260;rr=R-.012;v=[(0,0,waves(0,0,t))]
  for i in range(1,nr+1):
    r=rr*i/nr
    for j in range(na):
      a=2*math.pi*j/na;x,y=r*math.cos(a),r*math.sin(a);v.append((x,y,waves(x,y,t)+(.035*math.exp(-(rr-r)/.05))))
  f=[(0,1+j,1+(j+1)%na) for j in range(na)]+[(1+(i-1)*na+j,1+i*na+j,1+i*na+(j+1)%na,1+(i-1)*na+(j+1)%na) for i in range(1,nr) for j in range(na)]
  old[0]=mesh('liquid',v,f,gl)
clay,_=mat('slab',(.24,.17,.13),.4)
def slab(z,upright=False,old=[None]):
  if old[0]:bpy.data.objects.remove(old[0])
  n=[(0,1.12),(.8,1.14),(1.5,1.10),(1.9,1.08),(2.4,1.12),(3.0,1.32),(3.6,1.55),(3.98,1.62)]
  if upright:n=[(3.98-h,w) for h,w in n][::-1]
  v=[];f=[]
  for h,w in n:v+=[(-w,-.13,z+h),(w,-.13,z+h),(w,.13,z+h),(-w,.13,z+h)]
  for i in range(len(n)-1):f+=[(i*4+a,i*4+(a+1)%4,i*4+4+(a+1)%4,i*4+4+a) for a in range(4)]
  f+=[(3,2,1,0),tuple(len(v)-4+k for k in range(4))];o=mesh('slab',v,f,clay,False);o.visible_camera=False;old[0]=o;return o
def area(loc,rot,size,power,col=(1,1,1),sy=None):
  l=bpy.data.lights.new('a','AREA');l.energy=power;l.color=col;l.size=size
  if sy:l.shape='RECTANGLE';l.size_y=sy
  o=bpy.data.objects.new('a',l);o.location=loc;o.rotation_euler=(Vector((0,0,0))-Vector(loc)).to_track_quat('-Z','Y').to_euler();sc.collection.objects.link(o);return o
area((-9,-3.5,8.5),0,5,1650,(1,.955,.89),6.5)     # window, left
area((9,-6,5),0,8,420,(.9,.95,1))                  # soft fill
area((2.5,8,9),0,4,520,(1,.97,.93))                # behind, for shine on the glaze
w=bpy.data.worlds.new('w');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.86,.95,1);w.node_tree.nodes['Background'].inputs[1].default_value=.22;sc.world=w
cam=bpy.data.cameras.new('c');cam.type='PERSP';cam.lens=85;cam.sensor_width=36;C=bpy.data.objects.new('c',cam);sc.collection.objects.link(C);sc.camera=C
el=math.radians(24);aim=Vector((0,0,1.55));dist=12*85/36
C.location=aim+Vector((0,-dist*math.cos(el),dist*math.sin(el)));C.rotation_euler=(aim-C.location).to_track_quat('-Z','Y').to_euler()
cam.dof.use_dof=True;cam.dof.focus_distance=dist;cam.dof.aperture_fstop=1.1
bpy.context.view_layer.update()
P=lambda x,y,z:[round(q,4) for q in (lambda c:(c.x,1-c.y))(wcv(sc,C,Vector((x,y,z))))]
if mode=='info':
  json.dump(dict(left=P(-R,0,0),right=P(R,0,0),front=P(0,-R,0),back=P(0,R,0),center=P(0,0,0),water=P(0,-.13,0),unit=P(0,0,1),floor=P(0,-.13,FL),rimTop=P(0,R,.65),rimLow=P(0,-R-.2,.3),rimL=P(-R-.2,0,.6)),open(OUT,'w'));print(open(OUT).read());sys.exit()
def colour(c): GB.inputs['Base Color'].default_value=(c,c,c,1)
def shot(f): sc.render.filepath=f;bpy.ops.render.render(write_still=True)
if mode=='plate':      # the whole scene, calm
  liquid(0);slab(tip(0));colour(0);shot(OUT+'/plate-a.png');colour(.62);shot(OUT+'/plate-b.png')
if mode=='finish':
  slab(FL+.012,True);shot(OUT+'/finish.png')
if mode=='frames':
  x0,x1,y0,y1=map(float,extra[2:6]);sc.render.use_border=True;sc.render.use_crop_to_border=True
  sc.render.border_min_x=x0;sc.render.border_max_x=x1;sc.render.border_min_y=1-y1;sc.render.border_max_y=1-y0
  for i in map(int,extra[0].split(',')):
    t=.85+i*float(extra[1]);liquid(t);slab(tip(t))
    for n,c in(('a',0),('b',.62)):colour(c);shot(f'{OUT}/f{i:02d}-{n}.png')
if mode=='tongs':
  for o in list(sc.objects):
    if o.name in('table','wall','bucket'):o.visible_camera=False
  sc.render.film_transparent=True;st,b=mat('steel',(.62,.61,.59),.27,Metallic=1.0);noise(st,b,30,.05)
  Z=-2.8;z=tip(0)+3.98+Z
  def rod(pts,r):
    c=bpy.data.curves.new('r','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=6;c.resolution_u=24;s=c.splines.new('BEZIER');s.bezier_points.add(len(pts)-1)
    for q,p in zip(s.bezier_points,pts):q.co=p;q.handle_left_type=q.handle_right_type='AUTO'
    c.materials.append(st);c.use_fill_caps=True;o=bpy.data.objects.new('r',c);sc.collection.objects.link(o)
  rod([(-.12,-.17,z-.42),(-.10,-.42,z-.18),(-.02,-.62,z+.55),(.10,-.12,z+1.75),(1.0,.35,z+9)],.1)
  rod([(.10,.17,z-.42),(.10,.42,z-.18),(.03,.62,z+.55),(.02,.12,z+1.75),(-1.0,-.35,z+9)],.1)
  for x in(-.36,.12):rod([(-.12,-.40,z-.2),((x-.12)/2-.02,-.36,z-.26),(x,-.17,z-.44)],.075)
  bpy.ops.mesh.primitive_cylinder_add(radius=.15,depth=.36,location=(.06,0,z+1.75),rotation=(math.pi/2,0,0));bpy.context.object.data.materials.append(st)
  s=slab(tip(0)+Z);s.visible_camera=True;s.is_holdout=True;shot(OUT+'/tongs.png')
