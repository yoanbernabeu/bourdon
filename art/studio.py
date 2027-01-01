# The whole instrument on a table, photographed. The façade comes from the app; whatever stands out of it is modelled.
import sys, json
args = sys.argv[sys.argv.index('--')+1:]; HERE, SHOT, PCT, SAMPLES = args[0], args[3], int(args[4]), int(args[5])
src = open(HERE+'/parts.py').read(); exec(src[:src.index("if what=='knob':")])
import numpy as np
for o in list(sc.objects): bpy.data.objects.remove(o)
sc.render.threads_mode='AUTO'; sc.render.film_transparent=False; sc.cycles.samples=SAMPLES
R=json.load(open(HERE+'/rects.json')); X=lambda px:(px-720)/100; Y=lambda py:(450-py)/100
root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
img=bpy.data.images.load(HERE+('/front-held.png' if SHOT=='porthole' else '/front.png')); lit=bpy.data.images.load(HERE+('/lit-held.png' if SHOT=='porthole' else '/lit.png'))
def facade(rough=.5, bump=.0, glow=1.9):
    m=bpy.data.materials.new('f'); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; N=t.nodes.new; L=t.links.new
    co=N('ShaderNodeTexCoord'); co.object=root; mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/14.4,1/9,1); mp.inputs['Location'].default_value=(.5,.5,0); L(co.outputs['Object'],mp.inputs[0])
    a=N('ShaderNodeTexImage'); a.image=img; e=N('ShaderNodeTexImage'); e.image=lit; L(mp.outputs[0],a.inputs[0]); L(mp.outputs[0],e.inputs[0]); L(a.outputs[0],b.inputs['Base Color']); L(e.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=glow
    b.inputs['Roughness'].default_value=rough; u=N('ShaderNodeBump'); u.inputs['Strength'].default_value=.35; u.inputs['Distance'].default_value=.012; L(a.outputs[0],u.inputs['Height']); L(u.outputs[0],b.inputs['Normal']); return m
def wood(scale=.12, dark=1.0, rough=.36, rot=0):
    m=bpy.data.materials.new('w'); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; N=t.nodes.new; L=t.links.new
    co=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(scale,scale*8,scale*8); mp.inputs['Rotation'].default_value=(0,0,rot); a=N('ShaderNodeTexImage'); a.image=bpy.data.images.load(HERE+'/walnut-bar.png',check_existing=True); a.projection='BOX'; a.projection_blend=.1; a.extension='MIRROR'
    L(co.outputs['Object'],mp.inputs[0]); L(mp.outputs[0],a.inputs[0]); h=N('ShaderNodeHueSaturation'); h.inputs['Value'].default_value=dark; L(a.outputs[0],h.inputs['Color']); L(h.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=.25; b.inputs['Coat Roughness'].default_value=.18
    u=N('ShaderNodeBump'); u.inputs['Strength'].default_value=.12; u.inputs['Distance'].default_value=.02; L(a.outputs[0],u.inputs['Height']); L(u.outputs[0],b.inputs['Normal']); return m
F=facade(); Fgloss=facade(.3); W=wood(rot=math.pi/2)
def raised(r, z, m, bevel=.03, base=0): return box((r['w']/100,r['h']/100,z),(X(r['x']+r['w']/2),Y(r['y']+r['h']/2),base+z/2),m,bevel,3,root)
box((13.7,9,.1),(0,0,-.05),F,0,1,root)
for r in R['plates']: raised(r,.07,F,.015)
raised(R['bar'],.10,F,.02)
barred=lambda r: .10 if r['y']>R['bar']['y']-4 and r['y']<R['bar']['y']+R['bar']['h'] else (.07 if r['y']<R['bar']['y'] else 0)
for r in R['keys']: raised(r,.11,Fgloss,.03,barred(r))
for r in R['white']: raised(r,.13,Fgloss,.03,.05)
for r in R['black']: raised(r,.24,Fgloss,.04,.07)
raised(R['vu'],.2,Fgloss,.05)
for r in R['cheeks']:
    s=-1 if r['x']<700 else 1; o=box((.62,9.5,2.5),(s*7.16,.0,-.62),W,.09,5,root)
box((13.9,9.1,1.7),(0,0,-.98),mat((.03,.028,.025),.6),.03,3,root)
# knobs
e=bpy.data.objects.new('k',None); B=bake((.016,.014,.013),.42,.06)
parts=[lathe([(.985,0,0),(1,.03,0),(1,.09,0),(.97,.13,0),(.80,.24,0),(.76,.27,0)],B),lathe([(.76,.2,0),(.76,.3,.075),(.745,.78,.075),(.725,.84,.06),(.66,.875,0),(.60,.88,0),(.595,.86,0)],B,flutes=20,seg=360),lathe([(.595,.84,0),(.595,.895,0),(.57,.915,0),(.02,.905,0)],spun((.72,.68,.62),.32))]
ink=mat((.86,.79,.64),.55); parts+=[box((.085,.10,.02),(0,.665,.884),ink,.006,2),box((.085,.2,.02),(0,.87,.215),ink,.006,2,None,(-.55,0,0))]
for r in R['knobs']:
    k=bpy.data.objects.new('k',None); sc.collection.objects.link(k); k.parent=root; k.location=(X(r['x']+r['w']/2),Y(r['y']+r['h']/2),barred(r)); s=r['w']/200; k.scale=(s,s,s*1.15); k.rotation_euler=(0,0,math.radians(135-270*r['v']))
    for p in parts: c=p.copy(); sc.collection.objects.link(c); c.parent=k
for p in parts: bpy.data.objects.remove(p)
# faders
m=bake((.02,.018,.017),.40,.03)
for r in R['faders']:
    x,y=X(r['x']+r['w']/2),Y(r['y']+r['h']/2); w,h=r['w']/100,r['h']/100
    box((.07,.2,.2),(x,y,.08),mat((.05,.05,.05),.3,1),0,1,root); box((w,h,.12),(x,y,.2),m,.03,4,root)
    for i in range(9):
        if i!=4: box((w*.96,h*.055,.05),(x,y+(i-4)*h*.105,.27),m,.008,2,root)
    box((w*.96,h*.045,.03),(x,y,.262),ink,.004,2,root)
# rockers
tints={'lacquer':((.62,.055,.02),(.55,.02,.004),(1,.20,.05)),'sun':((.78,.32,.03),(.62,.20,.01),(1,.62,.16)),'sky':((.07,.36,.44),(.02,.25,.33),(.22,.78,.86))}; fr=bake((.016,.014,.013),.42,.04)
for r in R['rockers']:
    x,y=X(r['x']+r['w']/2),Y(r['y']+r['h']/2); w,h=r['w']/100,r['h']/100; z=barred(r); c,ed_,he=tints[r['tint']]
    q=mat(tuple(v*(1 if r['on'] else .55) for v in c),.28,Coat_Weight=.5,Coat_Roughness=.1)
    if r['on']: b_=q.node_tree.nodes['Principled BSDF']; b_.inputs['Emission Color'].default_value=(*he,1); b_.inputs['Emission Color'].default_value=(*ed_,1); b_.inputs['Emission Strength'].default_value=2.2
    for sx,sy,cx,cy in ((w,.06*h/.2,0,.45*h),(w,.06*h/.2,0,-.45*h),(.045*w/.4,h,-.47*w,0),(.045*w/.4,h,.47*w,0)): box((sx,sy,.1),(x+cx,y+cy,z+.05),fr,.012,2,root)
    s=1 if r['on'] else -1
    for d in (-1,1): box((w*.44,h*.74,.12),(x+d*w*.215,y,z+.07),q,.015,3,root,(0,math.radians(13*s+9*d),0))
# porthole ring
r=R['bezel']; cx,cy,q=X(r['x']+r['w']/2),Y(r['y']+r['h']/2),r['w']/200
ring=lathe([(1,0,0),(1,.10,0),(.985,.13,0),(.86,.15,0),(.85,.17,0),(.83,.18,0),(.80,.165,0),(.775,.10,0),(.755,.02,0),(.75,.0,0)],worn(grain(mat((.17,.125,.075),.4,1),7,.25,.02,(.28,.6)),(.55,.42,.25),.03,.5,4),seg=512); 
bm=bmesh.new(); bm.from_mesh(ring.data); bmesh.ops.delete(bm,geom=[max(bm.faces,key=lambda f:len(f.verts))],context='FACES_ONLY'); bm.to_mesh(ring.data); ring.parent=root; ring.location=(cx,cy,0); ring.scale=(q,q,q)
steel=worn(grain(mat((.30,.25,.18),.35,1),9,.2),(.6,.52,.38),.02,.5)
for i in range(8):
    a=T*i/8; s=lathe([(1,0,0),(1,.3,0),(.8,.5,0),(.3,.6,0),(.02,.61,0)],steel,seg=48); s.parent=root; s.location=(cx+q*.92*math.cos(a),cy+q*.92*math.sin(a),q*.135); s.scale=(.085,)*3; g=box((.15,.022,.03),(s.location.x,s.location.y,q*.135+.047),mat((.01,.01,.01),.9),0,1,root); g.rotation_euler=(0,0,a*2.3+.4)
glass=lathe([(.76,.05,0),(.6,.085,0),(.3,.11,0),(.02,.12,0)],mat((1,1,1),.02,0,Transmission_Weight=1,IOR=1.12,Alpha=.35),seg=128); glass.parent=root; glass.location=(cx,cy,0); glass.scale=(q,)*3; glass.visible_shadow=False
# the room
root.rotation_euler=(math.radians(66),0,0); bpy.context.view_layer.update(); low=min((root.matrix_world@Vector((0,-4.75,z))).z for z in (.6,-1.87)); root.location.z=-low
table=box((60,40,1),(0,10,-.5),wood(.045,.42,.42),.05,2); 
wall=mat((.022,.017,.014),.9); box((90,.2,40),(0,24,15),wall,0,1)
def light(loc,to,size,power,color):
    l=bpy.data.lights.new('l','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=size; l.energy=power; l.color=color; o=bpy.data.objects.new('l',l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
light((-9,-9,15),(0,1,4),(7,4),5200,(1,.86,.68)); light((13,5,11),(2,1,4),(1.5,9),150,(.80,.88,1)); light((-16,2,7),(-5,1,4),(1,7),900,(1,.62,.34)); light((0,-16,4),(0,0,4),(16,3),620,(1,.88,.74))
light((3,17,3),(3,24,8),(4,3),1500,(1,.46,.2))
sc.world.node_tree.nodes['Background'].inputs[1].default_value=.02
def camera(loc,to,lens,f,focus,x,y,shift=(0,0)):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.dof.use_dof=True; c.dof.aperture_fstop=f; o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.dof.focus_distance=(root.matrix_world@Vector(focus)-Vector(loc)).length; c.shift_x,c.shift_y=shift; sc.camera=o
    sc.render.resolution_x,sc.render.resolution_y=x,y; sc.render.resolution_percentage=PCT
P=lambda *v: tuple(root.matrix_world@Vector(v))
bpy.context.view_layer.update()
if SHOT=='hero': camera((-9.5,-22.5,9.2),(-3.45,0,4.0),40,.35,(cx-1,cy-1,.2),2400,1350)
if SHOT=='hands': k=R['knobs'][0]; camera(P(-7.3,-5.4,4.0),P(-4.2,-2.0,0),44,.42,(-4.7,-2.0,.2),1800,1200)
if SHOT=='meter': camera(P(4.0,-4.3,4.4),P(5.75,-1.55,0),50,.35,(6.0,-1.0,.2),1200,1400)
if SHOT=='porthole': camera(P(2.9,-1.9,4.3),P(-.35,2.35,0),44,.5,(cx+.5,cy+.3,.05),1530,1020)
sc.render.filepath=f'{args[1]}/{SHOT}.png'; bpy.ops.render.render(write_still=True)
