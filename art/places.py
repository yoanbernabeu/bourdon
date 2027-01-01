# The instrument in the eight places its scenes speak of. usage: blender -b -P places.py -- <folder of the scene> <output folder> - <scene 0..7> <percent> <samples>
import sys, math, random
ARGS = sys.argv[sys.argv.index('--')+1:]; K = int(ARGS[3]); HERE_ = ARGS[0]; STUDIO = __file__.rsplit('/',1)[0]+'/studio.py'
s_ = open(STUDIO).read(); exec(s_[:s_.index("table=box((60,40,1)")])
exec(s_[s_.index("def light("):s_.index("light((-9,-9,15)")])
exec(s_[s_.index("def camera("):s_.index("if SHOT=='hero': camera")])
SMALL={}
def small(kind, m, seg):
    """One mesh shared by hundreds of drops, stars and beads."""
    k=(kind,m.name,seg)
    if k not in SMALL:
        bm=bmesh.new()
        if kind=='rod': bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=1,radius2=1,depth=1)
        else: bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=max(4,seg//2),radius=1)
        me=bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free(); me.materials.append(m)
        for p in me.polygons: p.use_smooth=True
        SMALL[k]=me
    o=bpy.data.objects.new('s',SMALL[k]); sc.collection.objects.link(o); return o
random.seed(7+K); rnd=random.uniform; sc.cycles.max_bounces=6; sc.cycles.volume_bounces=0; sc.cycles.volume_step_rate=2; sc.cycles.sample_clamp_indirect=4
B_=lambda m: m.node_tree.nodes['Principled BSDF']
def shine(color, power):
    m=mat((0,0,0),.5); B_(m).inputs['Emission Color'].default_value=(*color,1); B_(m).inputs['Emission Strength'].default_value=power; return m
def rod(a, b, r, m, seg=24):
    a,b=Vector(a),Vector(b)
    if seg<=12: o=small('rod',m,seg); o.location=(a+b)/2; o.scale=(r,r,(b-a).length); o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler(); return o
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=(b-a).length, location=(a+b)/2, vertices=seg); o=bpy.context.object; o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler(); o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def ball(c, r, m, scale=(1,1,1), seg=48):
    if seg<=12: o=small('ball',m,seg); o.location=c; o.scale=tuple(r*q for q in scale); return o
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=c, segments=seg, ring_count=seg//2); o=bpy.context.object; o.scale=scale; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def bow(points, r, m):
    c=bpy.data.curves.new('c','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=4; s=c.splines.new('POLY'); s.points.add(len(points)-1)
    for p,q in zip(s.points,points): p.co=(*q,1)
    o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); c.materials.append(m); return o
def turned(profile, m, at, scale=1, rot=(0,0,0), seg=96): o=lathe([(r,z,0) for r,z in profile],m,seg=seg); o.location=at; o.scale=(scale,)*3; o.rotation_euler=rot; return o
def fog(density, color=(1,1,1), size=(90,110,46), at=(0,30,22), ahead=.45):
    m=bpy.data.materials.new('fog'); m.use_nodes=True; t=m.node_tree; t.nodes.remove(t.nodes['Principled BSDF']); v=t.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value=density; v.inputs['Color'].default_value=(*color,1); v.inputs['Anisotropy'].default_value=ahead; t.links.new(v.outputs[0],t.nodes['Material Output'].inputs['Volume']); box(size,at,m,0,1)
def beam(loc, to, power, color, angle, soft=.02, blend=.3):
    l=bpy.data.lights.new('s','SPOT'); l.energy=power; l.color=color; l.spot_size=math.radians(angle); l.spot_blend=blend; l.shadow_soft_size=soft; o=bpy.data.objects.new('s',l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def spark(loc, power, color, size=.15): l=bpy.data.lights.new('p','POINT'); l.energy=power; l.color=color; l.shadow_soft_size=size; o=bpy.data.objects.new('p',l); sc.collection.objects.link(o); o.location=loc; return o
def sky(color, power): n=sc.world.node_tree.nodes['Background']; n.inputs[0].default_value=(*color,1); n.inputs[1].default_value=power
def patterned(kind, a, b_, scale, rough=.6, bump=0, stretch=(1,1,1), mix=(.4,.6), **k):
    """Two colours shared out by a texture, which also lifts the surface."""
    m=mat(a,rough,**k); t=m.node_tree; N=t.nodes.new; L=t.links.new; co=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch; L(co.outputs['Object'],mp.inputs[0])
    n=N({'noise':'ShaderNodeTexNoise','voronoi':'ShaderNodeTexVoronoi','brick':'ShaderNodeTexBrick','wave':'ShaderNodeTexWave','checker':'ShaderNodeTexChecker'}[kind]); n.inputs['Scale'].default_value=scale; L(mp.outputs[0],n.inputs['Vector'])
    if kind=='noise': n.inputs['Detail'].default_value=9
    if kind=='brick': n.inputs['Color1'].default_value=(.35,.35,.35,1); n.inputs['Color2'].default_value=(1,1,1,1); n.inputs['Mortar'].default_value=(0,0,0,1); n.inputs['Mortar Size'].default_value=.012
    r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position,r.color_ramp.elements[1].position=mix; r.color_ramp.elements[0].color=(*a,1); r.color_ramp.elements[1].color=(*b_,1); L(n.outputs[0],r.inputs[0]); L(r.outputs[0],B_(m).inputs['Base Color'])
    if bump: u=N('ShaderNodeBump'); u.inputs['Strength'].default_value=min(1,bump); u.inputs['Distance'].default_value=.12*bump; L(n.outputs[0],u.inputs['Height']); L(u.outputs[0],B_(m).inputs['Normal'])
    return m
def ground(m, hills=0, size=130, scale=.12, cuts=160, at=(0,30,0), flat=9):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=cuts,y_subdivisions=cuts,size=size,location=at); o=bpy.context.object; o.data.materials.append(m)
    if hills:
        from mathutils import noise
        for p in o.data.vertices: w=o.matrix_world@p.co; d=math.hypot(w.x*.8,w.y+1); p.co.z=hills*(noise.fractal(Vector((w.x*scale,w.y*scale,K)),1,2,4)+.25)*min(1,max(0,(d-flat)/14))
        bpy.ops.object.shade_smooth()
    return o
def fire(at, r=.09, h=.42, power=60):
    ball((at[0],at[1],at[2]+h*.6),r,shine((1,.50,.12),26),(1,1,h/r/1.6),16); spark((at[0],at[1],at[2]+h*.7),power,(1,.52,.2))
bronze=lambda: worn(grain(mat((.42,.24,.09),.32,1),5,.3,.03,(.2,.5)),(.9,.66,.34),.03,.5,4)
view=dict(loc=(-8.5,-24.5,8.0),to=(-.6,1.5,4.9),lens=36,f=.8)

if K==0:   # a nave
    stone=patterned('noise',(.20,.165,.13),(.36,.31,.25),.6,.85,.5); ground(patterned('checker',(.035,.032,.03),(.20,.175,.145),.22,.24,0),0)
    def pillar(x,y):
        rod((x,y,0),(x,y,30),1.05,stone,40)
        for a in range(8): rod((x+1.15*math.cos(T*a/8),y+1.15*math.sin(T*a/8),0),(x+1.15*math.cos(T*a/8),y+1.15*math.sin(T*a/8),30),.27,stone)
        for z,w in ((.5,3.5),(1.25,3.1),(15.6,3.1),(16.1,3.5)): box((w,w,.5),(x,y,z),stone,.16,3)
    def arch(p,q,z,rise,r):
        p,q=Vector(p),Vector(q); half=[]
        for i in range(25): a=i/24; half.append((a*.5, math.sin(math.acos(1-a*.86))*rise/math.sin(math.acos(.14))))
        pts=[p.lerp(q,u)+Vector((0,0,z+h)) for u,h in half]+[p.lerp(q,1-u)+Vector((0,0,z+h)) for u,h in reversed(half)]; bow(pts,r,stone)
    ys=[7,19,31,43,55]
    for y in ys:
        for x in (-11.5,11.5): pillar(x,y)
        arch((-11.5,y,0),(11.5,y,0),22,13,.55)
    for a,b2 in zip(ys,ys[1:]):
        for x in (-11.5,11.5): arch((x,a,0),(x,b2,0),16,7,.5)
    box((1,110,40),(-21,30,20),stone,0,1); box((1,110,40),(21,30,20),stone,0,1); box((44,1,44),(0,66,22),stone,0,1)
    lead=mat((.01,.01,.01),.6); tones=[(1,.32,.06),(.08,.22,1),(1,.66,.18),(.8,.05,.05),(.06,.45,.45),(.35,.10,.7)]; glass=[shine(c,5) for c in tones]
    for n,x in enumerate((-6.2,.4,7)):
        top=38 if n==1 else 33
        for j in range(50):
            z=14+j*.5; half=2.6 if z<top-5 else 2.6*math.sqrt(max(0,1-((z-top+5)/5.2)**2))
            for q in range(12):
                u=-2.6+.433*q+.217
                if abs(u)<half: box((.39,.1,.45),(x+u,65.3,z),glass[(q*q+j*3+n+(j//5)*2+(3 if (q-5.5)**2+((j%12)-6)**2<16 else 0))%6],0,1)
    fog(.0045); 
    for i,(y,p) in enumerate(((1,3.0),(12,2.4),(25,2.2),(38,2))): beam((19,y+9,31),(-5+i*.8,y-1,0),p*60000,(1,.80,.55),7,.25)
    light((-6,-15,14),(0,0,4),(8,5),3000,(1,.82,.6)); light((0,30,26),(-4,40,0),(14,14),6000,(1,.78,.55)); light((-15,4,9),(-4,1,5),(2,8),700,(.55,.68,1)); sky((.3,.4,.6),.03); view.update(loc=(-6.6,-26,6.0),to=(-1.6,1.5,6.9),lens=31)
if K==1:   # a music room at the end of the day
    ground(patterned('noise',(.16,.075,.035),(.26,.13,.06),1.2,.42,.2,(1,.12,1)),0); plaster=patterned('noise',(.50,.24,.09),(.64,.34,.14),.5,.92,.35); box((80,.6,40),(0,15,20),plaster,0,1)
    for i,(w,c) in enumerate(((27,(.20,.018,.016)),(25.4,(.55,.30,.08)),(24.8,(.05,.03,.09)),(21.5,(.50,.27,.08)),(21,(.24,.022,.018)))): box((w,w*.66,.05),(0,1.5,.03+i*.012),patterned('wave',c,tuple(v*.62 for v in c),7,.95,.3),.02,1)
    for i in range(40):
        for d in (-1,1): a=-10.1+i*20.2/39; ball((a,1.5+d*7.5,.1),.19,mat((.62,.36,.10) if i%2 else (.05,.16,.17),.9),(1,1,.1),12)
    wood_=mat((.34,.10,.03),.22,0,Coat_Weight=.6); pale=mat((.74,.56,.32),.35); dark=mat((.05,.02,.01),.3)   # the tanpura
    g=(13.4,5.2,2.4); lean=Vector((-.10,.30,1)).normalized(); up=lambda t,o=0: Vector(g)+lean*t+Vector((0,-1,.16)).normalized()*o
    ball(g,2.45,wood_,(1,.92,1.04)); rod(up(1.7),up(15),.52,wood_); rod(up(1.0,.33),up(14.9,.33),.42,pale); ball(up(0,1.1),1.95,pale,(1,.62,1.05)); rod(up(-.2,2.15)+Vector((-.6,0,0)),up(-.2,2.15)+Vector((.6,0,0)),.13,dark)
    for i in range(4): x=Vector((-.24+.16*i,0,0)); bow([up(-1.5,1.9)+x,up(-.2,2.33)+x*1.6,up(13.2,.84)+x],.017,mat((.95,.8,.5),.2,1)); rod(up(13.4+.45*i)+Vector((-1.05 if i%2 else .1,0,0)),up(13.4+.45*i)+Vector((-.1 if i%2 else 1.05,0,0)),.13,dark)
    br=bronze(); turned([(.02,0),(.7,.0),(.95,.2),(1.2,.9),(1.24,1.0),(1.16,1.0),(1.08,.85),(.02,.2)],br,(-10.6,-1.2,.1),1.15); rod((-9.1,-2.3,.22),(-7.6,-3.5,.22),.12,wood_)
    for x,y in ((-12.5,3.4),(-11.3,5.1),(10.6,-2.2)): turned([(.02,0),(.35,0),(.5,.1),(.55,.3),(.5,.32),(.02,.22)],br,(x,y,.06)); fire((x,y,.25),.07,.36,90)
    for k in range(-9,10):   # the lattice the sun comes through
        for d in (-1,1): o=box((.22,.1,22),(-24+.0,0,0),dark,0,1); o.location=(-27,-12+k*1.5*.7,15+k*1.5*.7*0); o.rotation_euler=(math.radians(45*d),0,0); o.location.y+=6
    beam((-50,-24,34),(4,15,7),900000,(1,.56,.24),22,.06,.9); light((-6,-16,13),(0,0,4),(7,5),1900,(1,.78,.5)); light((6,-10,13),(13,5,8),(4,4),900,(1,.74,.45)); fog(.005,(1,.9,.75)); sky((1,.6,.35),.05); view.update(loc=(-6.5,-25,8.6),to=(2.9,2,5.9),lens=31)
if K==2:   # a circle of candles at night
    ground(patterned('noise',(.018,.013,.01),(.07,.05,.035),.9,.9,1),.5,flat=12); br=bronze(); dark=mat((.05,.025,.012),.5)
    gong=turned([(.02,.42),(.9,.40),(1.15,.22),(1.3,.16),(4.1,.0),(4.5,-.06),(4.62,-.3),(4.5,-.42)],br,(5.4,9,9.4),1.12,(math.radians(84),0,math.radians(-8)),160)
    rod((-.6,9.6,0),(-.2,9.6,16.4),.32,dark); rod((11.4,9.6,0),(11,9.6,16.4),.32,dark); rod((-1.4,9.6,15.7),(12.2,9.6,15.7),.36,dark)
    for x in (3.2,7.5): rod((x,9.3,13.6),(x+.1,9.6,15.5),.05,mat((.3,.2,.1),.9))
    wax=mat((.80,.62,.40),.5,0,Subsurface_Weight=.5,Subsurface_Scale=.3)
    for i in range(30):
        a=T*i/30+rnd(-.05,.05); x,y=12.4*math.cos(a)+rnd(-.5,.5),1.5+10.5*math.sin(a)+rnd(-.5,.5)
        if y<-7.6: continue
        h=rnd(.5,2.2); r=rnd(.24,.42); turned([(r*1.3,0),(r*1.05,.1),(r,.2),(r*.97,h),(r*.7,h-.08),(.02,h-.12)],wax,(x,y,.02),1,seg=32); fire((x,y,h-.05),.085,.42,120)
    rock=patterned('noise',(.05,.05,.055),(.14,.135,.13),1.5,.9,1)
    for x,y,h,w in ((-16,20,13,4),(-8,26,16,5),(17,22,14,4.4),(25,17,10,4),(-25,15,11,4.4),(4,30,15,4)): o=box((w,w*.55,h),(x,y,h/2-.4),rock,.9,4); o.rotation_euler=(rnd(-.08,.08),rnd(-.12,.12),rnd(-.5,.5))
    light((14,34,22),(0,8,4),(12,6),5200,(.34,.5,1)); light((-7,-14,9),(0,0,4),(5,4),1500,(1,.66,.36)); light((9,0,2.5),(6,9,10),(3,3),900,(1,.6,.28)); fog(.005,(.9,.85,.8),ahead=.3); sky((.08,.12,.3),.10); view.update(loc=(-7.5,-25.5,8.6),to=(.6,1.5,5.6),lens=34)
if K==3:   # the sea floor
    ground(patterned('wave',(.13,.17,.17),(.24,.28,.25),.5,.9,.7,(1,1.7,1)),2.6,flat=8.5)
    veil=mat((0,0,0),1); t=veil.node_tree; N=t.nodes.new; L=t.links.new; co=N('ShaderNodeTexCoord'); w=N('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=.16; ad=N('ShaderNodeVectorMath'); ad.operation='MULTIPLY_ADD'; ad.inputs[1].default_value=(3.2,3.2,0); L(co.outputs['Object'],w.inputs['Vector']); L(w.outputs['Color'],ad.inputs[0]); L(co.outputs['Object'],ad.inputs[2]); vo=N('ShaderNodeTexVoronoi'); vo.feature='DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value=.34; L(ad.outputs[0],vo.inputs['Vector']); r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.03; r.color_ramp.elements[1].position=.16; r.color_ramp.elements[0].color=(0,0,0,1); r.color_ramp.elements[1].color=(1,1,1,1); L(vo.outputs[0],r.inputs[0]); inv=N('ShaderNodeMath'); inv.operation='MAXIMUM'; inv.inputs[1].default_value=.0; L(r.outputs[0],inv.inputs[0]); L(inv.outputs[0],B_(veil).inputs['Alpha']); o=box((90,90,.02),(0,14,34),veil,0,1)
    l=bpy.data.lights.new('sun','SUN'); l.energy=17; l.color=(.42,.80,1); l.angle=.004; o=bpy.data.objects.new('sun',l); sc.collection.objects.link(o); o.rotation_euler=(math.radians(-14),math.radians(10),0)
    fog(.017,(.04,.40,.72),(130,120,33.6),(0,34,16.9),.5); reef=patterned('noise',(.03,.055,.055),(.12,.16,.13),1.2,.95,1)
    for i in range(15):
        a=rnd(0,1); x=rnd(-30,30); y=rnd(9,40); q=rnd(1.2,4.2); 
        if abs(x)<9 and y<14: continue
        ball((x,y,q*.15),q,reef,(rnd(.8,1.5),rnd(.7,1.1),rnd(.5,1.1)),24)
    weed=mat((.03,.15,.07),.6)
    for cx,cy in ((-14,7),(-15.5,9),(13.5,8),(16,6),(15,11),(-11.5,13),(20,12)):
        for k in range(6): x,y,h,p=cx+rnd(-1,1),cy+rnd(-1,1),rnd(5,13),rnd(0,6); bow([(x+.11*j*math.sin(p+j*.45)*1.1+.05*j,y+.06*j*math.cos(p+j*.4),h*j/16) for j in range(17)],rnd(.05,.11),weed)
    air=mat((.8,.95,1),.02,0,Transmission_Weight=1,IOR=1.1); 
    for i in range(70): z=rnd(3,21); ball((7.8+math.sin(z*.9)*.7+rnd(-.5,.5)*z*.1,1+rnd(-.8,.8),z),rnd(.05,.2),air,seg=16)
    light((-6,-16,11),(0,0,4),(7,5),2600,(.72,.92,1)); spark((0,-3.2,4.5),160,(1,.6,.25),1); sky((.004,.05,.12),.2); view.update(loc=(-8,-24,7.2),to=(0,1.5,5.8),lens=33)
if K==4:   # the engine room
    ground(patterned('noise',(.022,.022,.022),(.075,.07,.062),.35,.20,.12),0); wall_=patterned('brick',(.035,.032,.03),(.10,.085,.07),.42,.8,.4,(1,1,1),(.2,.9)); w_=box((90,.6,40),(0,17,20),wall_,0,1)
    iron=worn(grain(mat((.09,.085,.08),.45,.8),3,.4,.03,(.3,.7)),(.30,.14,.06),.05,.4,3); red=worn(grain(mat((.36,.05,.025),.4,.3),3,.3,.03,(.3,.6)),(.1,.06,.04),.05,.5,3)
    for z,r_,m_ in ((21,.95,iron),(18.6,.55,red),(1.3,.6,iron)): rod((-45,14.8,z),(45,14.8,z),r_,m_,40); [rod((x,14.8,z),(x+.5,14.8,z),r_*1.35,m_,40) for x in range(-40,44,9)]
    for x,r_ in ((-19,.9),(-16.6,.5),(18.5,1.1),(21.5,.6)): rod((x,14,0),(x,14,30),r_,iron if r_>.55 else red,40); [rod((x,14,z),(x,14,z+.45),r_*1.35,iron,40) for z in (4,12,20)]
    fx,fz=7.5,11; 
    for a in range(7): o=box((1.9,.12,4.6),(0,0,0),iron,.04,2); an=T*a/7+.3; o.location=(fx+2.7*math.sin(an),15.3,fz+2.7*math.cos(an)); o.rotation_euler=(math.radians(0),an,0); o.rotation_euler.rotate_axis('Z',math.radians(34))
    bow([(fx+5.3*math.cos(T*i/64),15,fz+5.3*math.sin(T*i/64)) for i in range(65)],.42,iron); ball((fx,15,fz),.9,iron); w_.hide_render=True
    for cx,cz,sx,sz in ((-22,20,48.2,40),(29,20,32.4,40),(fx,2.85,10.6,5.7),(fx,28.2,10.6,23.6)): box((sx,.6,sz),(cx,17,cz),wall_,0,1)
    beam((fx+2.5,33,fz+5),(1.5,0,3),120000,(1,.52,.2),34,.25); light((fx,30,fz),(fx,15,fz),(12,12),1500,(1,.45,.14))
    for i in range(11): box((.28,3.2,6.4),(-13.6+i*.5,10,3.9),iron,.05,2)   # the transformer
    box((6.4,3.8,.6),(-11.1,10,7.4),iron,.08,2); box((6.4,3.8,.7),(-11.1,10,.45),iron,.08,2)
    for x in (-13,-11.1,-9.2): turned([(.5,0),(.5,.2),(.28,.3),(.55,.5),(.28,.7),(.5,.9),(.26,1.1),(.42,1.3),(.2,1.5),(.02,1.5)],mat((.30,.10,.05),.15),(x,10,7.7),1,seg=40); bow([(x,10,9.2),(x-.4,11.5,13),(x-1,14,18)],.07,iron)
    for x in (-17,2.2): rod((x,13.6,15.4),(x,13.6,16.4),.16,iron); ball((x,13.4,15),.42,shine((1,.10,.03),22),(1,1,1.2)); spark((x,12.9,15),900,(1,.12,.04),.4)
    light((-8,-15,13),(0,0,4),(5,5),3100,(.72,.86,1)); light((-14,-4,20),(-10,14,6),(6,6),1800,(1,.62,.35)); fog(.0045,(1,.95,.9)); sky((.2,.3,.4),.03); view.update(loc=(-8.5,-25,6.4),to=(.2,1.5,6.0),lens=33)
if K==5:   # another shore
    ground(patterned('noise',(.32,.20,.14),(.50,.34,.24),.5,.95,.35,(1,2.2,1)),4.2,230,.045,200,(0,80,0),11); sky((.10,.06,.16),.12)
    t=sc.world.node_tree; N=t.nodes.new; L=t.links.new; co=N('ShaderNodeTexCoord'); sp=N('ShaderNodeSeparateXYZ'); L(co.outputs['Generated'],sp.inputs[0]); r=N('ShaderNodeValToRGB'); e=r.color_ramp.elements; e[0].position=0; e[0].color=(.85,.30,.12,1); e[1].position=.55; e[1].color=(.004,.008,.03,1); q=e.new(.10); q.color=(.42,.12,.16,1); q=e.new(.26); q.color=(.045,.05,.16,1); L(sp.outputs['Z'],r.inputs[0]); L(r.outputs[0],t.nodes['Background'].inputs[0]); t.nodes['Background'].inputs[1].default_value=.55
    star=shine((.9,.95,1),5); 
    for i in range(420): a=rnd(-1.0,1.0); el=rnd(.10,.75); d=210; ball((d*math.sin(a),d*math.cos(a)*math.cos(el),d*math.sin(el)),rnd(.04,.13)*(2.2 if i%29==0 else 1),star,seg=8)
    ball((44,200,30),21,shine((1,.36,.10),1.5),seg=96); o=ball((-34,190,60),8.5,shine((.50,.24,.16),.9),seg=64)
    bow([(-34+17*math.cos(T*i/96),190+9*math.sin(T*i/96),60+4.2*math.sin(T*i/96+.5)) for i in range(97)],.28,shine((.85,.62,.45),1.1))
    for k,(c,p) in enumerate((((.05,.85,.55),1.0),((.10,.45,.95),.8),((.55,.15,.75),.6))):   # the wind itself
        m=shine(c,p); tt=m.node_tree; gr=tt.nodes.new('ShaderNodeTexCoord'); se=tt.nodes.new('ShaderNodeSeparateXYZ'); rr=tt.nodes.new('ShaderNodeValToRGB'); rr.color_ramp.elements[0].color=(0,0,0,1); rr.color_ramp.elements[1].color=(0,0,0,1); z=rr.color_ramp.elements.new(.22); z.color=(.30,.30,.30,1); tt.links.new(gr.outputs['UV'],se.inputs[0]); tt.links.new(se.outputs['Y'],rr.inputs[0]); wa=tt.nodes.new('ShaderNodeTexNoise'); wa.inputs['Scale'].default_value=26; mp=tt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,.03,1); tt.links.new(gr.outputs['UV'],mp.inputs[0]); tt.links.new(mp.outputs[0],wa.inputs['Vector']); mu=tt.nodes.new('ShaderNodeMath'); mu.operation='MULTIPLY'; tt.links.new(rr.outputs[0],mu.inputs[0]); tt.links.new(wa.outputs[0],mu.inputs[1]); tt.links.new(mu.outputs[0],B_(m).inputs['Alpha'])
        bm=bmesh.new(); uv=bm.loops.layers.uv.new(); cols=[]
        for i in range(121): u=i/120; x=-190+420*u; y=150+k*10+13*math.sin(u*7+k*2)+5*math.sin(u*19+k); cols.append((bm.verts.new((x,y,26+k*9+6*math.sin(u*5+k))),bm.verts.new((x+9,y,92+k*12)),u))
        for a,b2 in zip(cols,cols[1:]):
            f=bm.faces.new((a[0],b2[0],b2[1],a[1])); 
            for lo,(uu,vv) in zip(f.loops,((a[2],0),(b2[2],0),(b2[2],1),(a[2],1))): lo[uv].uv=(uu,vv)
        me=bpy.data.meshes.new('a'); bm.to_mesh(me); me.materials.append(m); o=bpy.data.objects.new('a',me); sc.collection.objects.link(o)
    rock=patterned('noise',(.10,.06,.05),(.24,.15,.11),1,.95,1)
    for i in range(26): x=rnd(-30,30); y=rnd(5,60); q=rnd(.25,1.7); (abs(x)>10 or y>14) and ball((x,y,q*.1),q,rock,(1.3,1,rnd(.5,.9)),16)
    light((26,40,16),(0,2,3),(7,7),21000,(1,.56,.28)); light((-9,-15,13),(0,0,4),(7,5),2300,(.80,.84,1)); light((-18,8,9),(-5,1,4),(3,8),700,(.3,.9,.8)); view.update(loc=(-7.5,-25,6.2),to=(.6,1.5,6.4),lens=32,f=1.4)
if K==6:   # an old yard, in the rain
    wet=patterned('noise',(.014,.015,.017),(.035,.037,.04),.28,.05,0); t=wet.node_tree; n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=.16; r=t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.46; r.color_ramp.elements[1].position=.6; r.color_ramp.elements[0].color=(.02,)*3+(1,); r.color_ramp.elements[1].color=(.42,)*3+(1,); co=t.nodes.new('ShaderNodeTexCoord'); t.links.new(co.outputs['Object'],n.inputs['Vector']); t.links.new(n.outputs[0],r.inputs[0]); t.links.new(r.outputs[0],B_(wet).inputs['Roughness']); ground(wet,0)
    rust=worn(grain(mat((.12,.115,.11),.42,.8),2,.3,.03,(.25,.6)),(.34,.13,.045),.06,.6,3)
    for i in range(96): x=-36+i*.76; rod((x,15+.2*(i%2),0),(x,15+.2*(i%2),19+.5*math.sin(i*.31)+(1.2 if (i//13)%2 else 0)),.42,rust,16)
    br=bronze(); frame=mat((.05,.045,.04),.5,.6); bell=[(.02,1.55),(.35,1.52),(.62,1.3),(.74,.9),(.85,.4),(1.12,.05),(1.2,0),(1.1,.02),(.72,.45),(.02,1.2)]
    rod((-20,7,0),(-20,7,15.5),.26,frame); rod((20,7,0),(20,7,15.5),.26,frame); rod((-21,7,14.9),(21,7,14.9),.28,frame)
    for x,z,q,ti in ((-14.5,9.2,1.9,.1),(-10.2,11.5,1.15,-.14),(10.4,10.6,1.35,.12),(15,8.4,2.2,-.06)): turned(bell,br,(x,7,z),q,(0,ti,0)); rod((x+1.5*q*math.sin(ti),7,z+1.5*q),(x+1.5*q*math.sin(ti),7,14.9),.05,frame)
    for x,z,w_,h_,ti in ((-5.6,11.0,2.6,4.6,.05),(5.9,11.4,2.2,3.8,-.07)): o=box((w_,.05,h_),(x,7,z),rust,0,1); o.rotation_euler=(0,ti,.3); rod((x,7,z+h_/2),(x,7,14.9),.03,frame)
    drop=mat((.9,.95,1),.05,0,Transmission_Weight=1,IOR=1.33); B_(drop).inputs['Emission Color'].default_value=(.6,.75,1,1); B_(drop).inputs['Emission Strength'].default_value=.10
    for i in range(900): x,y,z=rnd(-24,24),rnd(-13,14),rnd(0,20); l_=rnd(.5,1.5); rod((x,y,z),(x-.10*l_,y,z+l_),rnd(.007,.016),drop,5)
    ring=mat((.05,.055,.06),.03,0,Specular_IOR_Level=1)
    for i in range(70): x,y,q=rnd(-16,14),rnd(-13,9),rnd(.12,.6); bow([(x+q*math.cos(T*j/28),y+q*math.sin(T*j/28),.01) for j in range(29)],.014,ring)
    beam((15,13,23),(-2,0,0),70000,(1,.60,.25),64,.3); light((-20,13,18),(0,4,3),(6,6),5200,(.35,.56,1)); light((-7,-15,13),(0,0,4),(6,5),2300,(.78,.88,1)); fog(.004,(.85,.92,1)); sky((.15,.22,.35),.10); view.update(loc=(-8,-25,6.6),to=(0,1.5,5.8),lens=33)
if K==7:   # the last compartment
    W2=wood(.06,.75,.28); box((70,15,1.2),(0,0,-.6),W2,.12,3); panel=wood(.05,.55,.35); brass=worn(grain(mat((.5,.32,.12),.3,1),6,.2),(.95,.75,.4),.02,.5)
    y=8.2; x0,x1,z0,z1=-11.5,11.5,2.6,15.8
    for cx,cz,sx,sz in ((x0-15,10,30,26),(x1+15,10,30,26),(0,z0-3,23,6),(0,z1+5,23,10)): box((sx,.8,sz),(cx,y,cz),panel,.0,1)
    rim=[]; rr=1.6
    for a0,cx,cz in ((0,x1-rr,z1-rr),(1,x0+rr,z1-rr),(2,x0+rr,z0+rr),(3,x1-rr,z0+rr)): rim+=[(cx+rr*math.cos(T*(a0/4+i/48)),y-.45,cz+rr*math.sin(T*(a0/4+i/48))) for i in range(13)]
    bow(rim+rim[:1],.26,brass); gl=mat((1,1,1),.0,0,Transmission_Weight=1,IOR=1.02); box((23,.05,13.2),(0,y,9.2),gl,0,1)
    cols=[((1,.55,.16),14),((1,.78,.45),12),((.35,.6,1),9),((1,.16,.06),12),((.9,.95,1),10),((.1,.8,.55),7)]
    for i in range(190): d=rnd(18,90); c,p=cols[int(rnd(0,6))] ; z=rnd(1.5,5.5) if i%3 else rnd(5,12); l_=rnd(4,16)*d/45; box((l_,.03,rnd(.012,.05)*d/30),(rnd(-1.1,1.1)*d*.8,d,2+(z-2)*d/26),shine(c,p*rnd(.12,.6)),0,1)
    box((400,1,60),(0,110,26),shine((.012,.022,.06),1),0,1); box((400,80,.2),(0,60,-2),mat((.01,.012,.016),.35),0,1)
    for k in range(7): box((rnd(20,60),1,rnd(5,15)),(rnd(-80,80),100-k,rnd(4,9)),mat((.006,.008,.014),1),0,1)
    cloth=mat((.30,.03,.025),.95,0,Sheen_Weight=.5)
    for s in (-1,1):
        for i in range(9): rod((s*(12.0-i*.42),y-.9+.18*(i%2),1.0),(s*(12.2-i*.36),y-.9+.18*(i%2),17.2),.30,cloth,20)
        box((.9,.5,.3),(s*10.4,y-1.1,8),brass,.1,2)
    rod((-15,y-1,17.2),(15,y-1,17.2),.16,brass)
    turned([(1.0,0),(1.0,.14),(.5,.3),(.16,.5),(.13,2.6),(.02,2.65)],brass,(11.2,1.2,0)); turned([(1.75,0),(1.15,1.7),(1.1,1.7),(1.68,0)],mat((.9,.62,.30),.8,0,Transmission_Weight=.35),(11.2,1.2,2.5)).data.materials[0]; ball((11.2,1.2,3.3),.34,shine((1,.66,.3),16)); spark((11.2,1.2,3.3),900,(1,.62,.28),.35)
    turned([(.02,.06),(.42,.06),(.5,.16),(.56,1.0),(.6,1.02),(.5,1.02),(.45,.2),(.02,.2)],mat((.9,.95,1),.02,0,Transmission_Weight=1,IOR=1.45),(-10.4,-2.2,0),1.15)
    light((-7,-14,12),(0,0,4),(6,4),2300,(1,.76,.48)); light((-9,20,10),(0,2,5),(10,4),350,(.5,.7,1)); sky((.3,.35,.5),.02); view.update(loc=(-6.5,-24.5,8.2),to=(.3,1.5,5.4),lens=34)

camera(view['loc'],view['to'],view['lens'],view['f'],(-1,0,.2),1440,960)
for o in bpy.data.objects:
    if o.type=='LIGHT': o.visible_camera=False; o.visible_transmission=False
sc.render.filepath=f'{ARGS[1]}/place-{K}.png'; bpy.ops.render.render(write_still=True)
