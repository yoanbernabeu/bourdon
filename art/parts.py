# Models the parts of the instrument and photographs them from above, all under the same lamp.
import bpy, bmesh, math, sys, os
from mathutils import Vector
OUT, FONT, what = sys.argv[sys.argv.index('--')+1:][:3]
T = 2*math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 128; sc.cycles.use_denoising = True
sc.render.film_transparent = True; sc.view_settings.view_transform = 'AgX' ; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.cycles.device='CPU'; sc.render.threads_mode='FIXED'; sc.render.threads=3
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.55,.6,.7,1); w.node_tree.nodes['Background'].inputs[1].default_value = .22
def lamp(loc, size, power, color=(1,.9,.76)):
    l = bpy.data.lights.new('l','AREA'); l.shape='RECTANGLE'; l.size, l.size_y = size; l.energy = power; l.color = color
    o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0,0,0))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
lamp((-2.5,6,7),(5,2.2),620); lamp((5,-3,5),(1.2,4),70,(.7,.82,1)); lamp((-7,-1,4),(1,5),150)
def cam(width, x, y):
    c = bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale = width; o = bpy.data.objects.new('c',c); o.location=(0,0,20); sc.collection.objects.link(o); sc.camera=o
    sc.render.resolution_x, sc.render.resolution_y = x, y; sc.render.resolution_percentage = 100
def mat(color, rough=.4, metal=0, **k):
    m = bpy.data.materials.new('m'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color,1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    for n,v in k.items(): b.inputs[n.replace('_',' ')].default_value = v
    return m
def grain(m, scale, strength, dist=.02, rough=None):
    """Fine wear: an uneven surface, and some patches duller than others."""
    t = m.node_tree; b = t.nodes['Principled BSDF']; n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 6
    co = t.nodes.new('ShaderNodeTexCoord'); t.links.new(co.outputs['Object'], n.inputs['Vector'])
    u = t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = strength; u.inputs['Distance'].default_value = dist
    t.links.new(n.outputs['Fac'], u.inputs['Height']); t.links.new(u.outputs['Normal'], b.inputs['Normal'])
    if rough:
        r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.35; r.inputs['From Max'].default_value=.65; r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = rough
        n2 = t.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = scale/8; n2.inputs['Detail'].default_value = 8; t.links.new(co.outputs['Object'], n2.inputs['Vector'])
        t.links.new(n2.outputs['Fac'], r.inputs['Value']); t.links.new(r.outputs['Result'], b.inputs['Roughness'])
    return m
def glow(m, edge, heart, size, power, at=(0,0,0)):
    """A small bulb behind coloured plastic: hot in the middle, deep at the edges."""
    t=m.node_tree; q=t.nodes['Principled BSDF']; g=t.nodes.new('ShaderNodeNewGeometry'); v=t.nodes.new('ShaderNodeVectorMath'); v.operation='DISTANCE'; v.inputs[1].default_value=at
    sc_=t.nodes.new('ShaderNodeVectorMath'); sc_.operation='MULTIPLY'; sc_.inputs[1].default_value=(1/size[0],1/size[1],0); t.links.new(g.outputs['Position'],sc_.inputs[0]); t.links.new(sc_.outputs[0],v.inputs[0])
    c=t.nodes.new('ShaderNodeValToRGB'); c.color_ramp.interpolation='EASE'; c.color_ramp.elements[0].color=(*heart,1); c.color_ramp.elements[1].color=(*edge,1); t.links.new(v.outputs['Value'],c.inputs[0]); t.links.new(c.outputs[0],q.inputs['Emission Color']); q.inputs['Emission Strength'].default_value=power
def lathe(profile, m, flutes=None, seg=360, parent=None):
    """profile: (radius, height, fluted?)"""
    bm = bmesh.new(); rings=[]
    for r,z,f in profile:
        ring=[]
        for i in range(seg):
            a=T*i/seg; q=r
            if f and flutes: q = r - f*(max(0,math.cos(a*flutes))**1.6)
            ring.append(bm.verts.new((q*math.cos(a),q*math.sin(a),z)))
        rings.append(ring)
    for a,b in zip(rings,rings[1:]):
        for i in range(seg): bm.faces.new((a[i],a[(i+1)%seg],b[(i+1)%seg],b[i]))
    bm.faces.new(rings[-1]); me=bpy.data.meshes.new('x'); bm.to_mesh(me); 
    for p in me.polygons: p.use_smooth=True
    o=bpy.data.objects.new('x',me); sc.collection.objects.link(o); me.materials.append(m); o.parent=parent; 
    md=o.modifiers.new('e','EDGE_SPLIT'); md.split_angle=math.radians(35); return o
def box(size, loc, m, bevel=.05, seg=5, parent=None, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o=bpy.context.object; o.scale=size; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel: b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=seg; b.limit_method='ANGLE'
    for p in o.data.polygons: p.use_smooth=True
    o.data.materials.append(m); o.parent=parent; return o
def cut(o, tool): 
    b=o.modifiers.new('c','BOOLEAN'); b.object=tool; b.operation='DIFFERENCE'; b.solver='EXACT'; tool.hide_render=True; tool.display_type='WIRE'
def shot(name): sc.render.filepath=f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
def spun(color=(.80,.77,.72), rough=.3):
    """Turned metal: the grooves go round, so the light opens in fans."""
    m=mat(color,rough,1); t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Anisotropic'].default_value=.88
    g=t.nodes.new('ShaderNodeTangent'); g.direction_type='RADIAL'; g.axis='Z'; t.links.new(g.outputs[0], b.inputs['Tangent'])
    wv=t.nodes.new('ShaderNodeTexWave'); wv.wave_type='RINGS'; wv.rings_direction='Z'; wv.inputs['Scale'].default_value=16; wv.inputs['Distortion'].default_value=.4
    co=t.nodes.new('ShaderNodeTexCoord'); t.links.new(co.outputs['Object'], wv.inputs['Vector']); u=t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=.10; u.inputs['Distance'].default_value=.01
    t.links.new(wv.outputs['Fac'],u.inputs['Height']); t.links.new(u.outputs['Normal'],b.inputs['Normal']); return m
def worn(m, under, size=.07, amount=.5, scale=9):
    """Years of fingers: the edges are rubbed down to what is under, unevenly."""
    t=m.node_tree; b=t.nodes['Principled BSDF']; N=t.nodes.new; L=t.links.new
    g=N('ShaderNodeNewGeometry'); v=N('ShaderNodeBevel'); v.samples=8; v.inputs['Radius'].default_value=size
    d=N('ShaderNodeVectorMath'); d.operation='DOT_PRODUCT'; L(g.outputs['Normal'],d.inputs[0]); L(v.outputs[0],d.inputs[1])
    n=N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=9; n.inputs['Roughness'].default_value=.68; co=N('ShaderNodeTexCoord'); L(co.outputs['Object'],n.inputs['Vector'])
    e=N('ShaderNodeMath'); e.operation='SUBTRACT'; e.inputs[0].default_value=1; L(d.outputs['Value'],e.inputs[1])
    k=N('ShaderNodeMath'); k.operation='MULTIPLY'; k.inputs[1].default_value=7; L(e.outputs[0],k.inputs[0])
    a=N('ShaderNodeMath'); a.operation='ADD'; L(k.outputs[0],a.inputs[0]); L(n.outputs['Fac'],a.inputs[1])
    c=N('ShaderNodeMapRange'); c.inputs['From Min'].default_value=1.18-amount; c.inputs['From Max'].default_value=1.42-amount; L(a.outputs[0],c.inputs['Value'])
    x=N('ShaderNodeMix'); x.data_type='RGBA'; L(c.outputs[0],x.inputs[0]); x.inputs[6].default_value=b.inputs['Base Color'].default_value; x.inputs[7].default_value=(*under,1); L(x.outputs[2],b.inputs['Base Color'])
    return m
bake = lambda c=(.016,.014,.013), amount=.42, size=.24: worn(grain(mat(c,.33,Coat_Weight=.25,Coat_Roughness=.16),34,.14,.02,(.26,.56)),(.20,.145,.095),size,amount)
brass = lambda: worn(grain(mat((.30,.19,.085),.36,1),30,.2,.02,(.24,.62)),(.80,.56,.25),.03,.52,5)   # dull, bright where it is touched

if what=='knob':
    e=bpy.data.objects.new('e',None); sc.collection.objects.link(e)
    lathe([(.985,0,0),(1,.03,0),(1,.09,0),(.97,.13,0),(.80,.24,0),(.76,.27,0)], bake(), parent=e)
    lathe([(.76,.2,.0),(.76,.3,.075),(.745,.78,.075),(.725,.84,.06),(.66,.875,0),(.60,.88,0),(.595,.86,0)], bake(), flutes=20, seg=720, parent=e)
    lathe([(.595,.84,0),(.595,.895,0),(.57,.915,0),(.02,.905,0)], spun(), parent=e)
    ink=grain(mat((.80,.72,.55),.6),20,.2); q=box((.085,.33,.02),(0,.80,.9),ink,.012,2,e); q.visible_shadow=False
    sc.cycles.samples=72; cam(2.04,144,144)
    for i in range(91): e.rotation_euler=(0,0,math.radians(135-3*i)); shot(f'knob/{i:02d}') if not os.path.exists(f'{OUT}/knob/{i:02d}.png') and i%3==int(os.environ.get('PART','0')) else None
elif what=='shadow':
    lathe([(1,0,0),(1,.1,0),(.78,.27,0),(.74,.88,0)], bake()); bpy.ops.mesh.primitive_plane_add(size=12); bpy.context.object.is_shadow_catcher=True
    bpy.context.object.data.materials.append(mat((.03,.03,.028),.6)); 
    for o in sc.objects:
        if o.type=='MESH' and not o.is_shadow_catcher: o.visible_camera=False
    cam(4,320,320); shot('knob-shadow')
elif what=='fader':
    m=bake((.02,.018,.017),.40,.045); body=box((1.42,2.05,.62),(0,0,.31),m,.10,6)
    for i in range(15):
        y=(i-7)*.128
        if abs(i-7)<2: continue
        cut(body, box((1.6,.05,.2),(0,y,.64),m,0))
    dish=box((1.6,.36,.3),(0,0,.69),m,.12,6); cut(body,dish)
    box((1.36,.075,.03),(0,0,.548),mat((.9,.83,.68),.5),.008,2); cam(1.5,168,240); sc.camera.data.ortho_scale=2.11; shot('fader')
elif what=='rocker':
    tints={'lacquer':(.62,.055,.02),'sun':(.78,.32,.03),'sky':(.07,.36,.44)}
    fr=bake(); 
    outer=box((3.96,2.06,.34),(0,0,.17),fr,.09,5); cut(outer, box((3.36,1.5,1),(0,0,.3),fr,.05,3)); box((3.7,1.8,.05),(0,0,-.05),mat((.004,.004,.004),.9),0)
    for n,c in tints.items():
        for on in (0,1):
            m=mat(c,.3,Coat_Weight=.45,Coat_Roughness=.12,Subsurface_Weight=.25,Subsurface_Radius=(.4,.15,.08))
            grain(m,9,.08,.03,(.22,.5)); worn(m,tuple(min(1,x*1.2+.10) for x in c),.22,.42,6)
            if on: glow(m,*{'lacquer':((.55,.02,.004),(1,.20,.05)),'sun':((.62,.20,.01),(1,.62,.16)),'sky':((.02,.25,.33),(.22,.78,.86))}[n],(1.9,1.15),.95,(.25,0,0))
            s=1 if on else -1
            a=box((1.68,1.42,.5),(-.79,0,.27),m,.07,5,None,(0,math.radians(13*s-9),0)); b=box((1.68,1.42,.5),(.79,0,.27),m,.07,5,None,(0,math.radians(13*s+9),0))
            cam(4.0,320,168); shot(f'rocker-{n}{"-on" if on else ""}')
            for o in (a,b): bpy.data.objects.remove(o)
elif what=='key':
    fr=bake((.006,.006,.006)); f=box((3.98,2.98,.2),(0,0,.1),fr,.12,5); cut(f,box((3.72,2.72,1),(0,0,.3),fr,.12,4))
    for n,c,on in (('key',(.035,.031,.027),0),):
        m=worn(grain(mat(c,.4,Coat_Weight=.4,Coat_Roughness=.15),30,.1,.02,(.32,.56)),(.20,.15,.10),.34,.44)
        if on: glow(m,(.62,.22,.015),(1,.52,.10),(2.6,1.9),.62)
        k=box((3.62,2.62,.62),(0,0,.3),m,.17,7); cam(4.0,240,180); shot(n); bpy.data.objects.remove(k)
elif what=='screw':
    steel=grain(mat((.50,.47,.42),.35,1),26,.25,.03,(.25,.6))
    for i,a in enumerate((12,58,101,-33)):
        o=lathe([(1,0,0),(1,.08,0),(.95,.16,0),(.84,.21,0),(.5,.235,0),(.02,.24,0)],steel); s=box((2.4,.2,.3),(0,0,.28),steel,0); s.rotation_euler=(0,0,math.radians(a)); cut(o,s); lathe([(.98,-.02,0),(.98,.1,0),(.02,.1,0)],mat((.01,.008,.006),.9))
        cam(2.1,72,72); shot(f'screw-{i}')
        for o in list(sc.objects):
            if o.type=='MESH': bpy.data.objects.remove(o)
elif what=='lamp':
    chrome=grain(mat((.72,.69,.63),.16,1),20,.08,.02,(.12,.35))
    lathe([(1,0,0),(1,.12,0),(.93,.22,0),(.80,.26,0),(.70,.2,0),(.68,.05,0)],chrome)
    for n,c in (('red',(.75,.03,.015)),('amber',(.95,.42,.05))):
        for on in (0,1):
            m=mat(c if on else tuple(x*.35 for x in c),.05,Coat_Weight=1,Coat_Roughness=.03)
            if on: glow(m,(.7,.02,.005) if n=='red' else (.75,.24,.01),(1,.30,.12) if n=='red' else (1,.72,.25),(.75,.75),1.1)
            o=lathe([(.68,.05,0),(.68,.2,0)]+[(.68*math.cos(t*math.pi/24),.2+.42*math.sin(t*math.pi/24),.03) for t in range(1,12)],m,flutes=12); 
            cam(2.06,96,96); shot(f'lamp-{n}{"-on" if on else ""}'); bpy.data.objects.remove(o)
elif what=='name':
    f=bpy.data.fonts.load(FONT); c=bpy.data.curves.new('t','FONT'); c.body='Bourdon'; c.font=f; c.size=1; c.extrude=.055; c.bevel_depth=.007; c.bevel_resolution=3; c.align_x='CENTER'; c.space_character=1.05
    o=bpy.data.objects.new('t',c); sc.collection.objects.link(o); o.location=(0,-.24,.06); c.materials.append(brass()); bpy.context.view_layer.update(); print('NAME', o.dimensions[:])
    bpy.ops.mesh.primitive_plane_add(size=30); p=bpy.context.object; p.is_shadow_catcher=True
    cam(o.dimensions[0]+.3,1040,200); shot('name')
elif what=='vu':
    m=bake(); W,H=4.0,2.8
    f=box((W-.04,H-.04,.7),(0,0,.35),m,.16,8); cut(f,box((3.42,1.86,3),(0,.27,.3),m,.10,5))
    bead=box((3.56,2.0,.09),(0,.27,.70),brass(),.03,3); cut(bead,box((3.42,1.86,3),(0,.27,.3),m,.1,5))
    bpy.ops.mesh.primitive_plane_add(size=1,location=(0,.27,.12)); p=bpy.context.object; p.scale=(3.5,1.94,1); x=bpy.data.materials.new('face'); x.use_nodes=True; t=x.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.7
    im=t.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(f'{OUT}/face.png'); t.links.new(im.outputs[0],b.inputs['Base Color']); p.data.materials.append(x)
    for sx in (-1.62,1.62):
        s=lathe([(.10,0,0),(.10,.04,0),(.06,.07,0),(.01,.075,0)],brass()); s.location=(sx,-1.09,.7); q=box((.2,.022,.1),(sx,-1.09,.775),m,0); q.rotation_euler=(0,0,sx*.6)
    cam(4.0,560,392); shot('vu'); t.links.new(im.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.42; shot('vu-on')
