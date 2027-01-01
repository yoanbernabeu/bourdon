# What the years did: rubbed paint around the controls, chips on the plates, scratches, print that comes off, tape.
import numpy as np, sys, math
from PIL import Image, ImageDraw, ImageFilter
A=sys.argv[1]+'/src/assets/'; rng=np.random.default_rng(11)
def noise(h,w,lo,hi,seed):
    fy=np.fft.fftfreq(h)*h; fx=np.fft.fftfreq(w)*w*(h/w); R=np.hypot(*np.meshgrid(fx,fy)); g=np.random.default_rng(seed)
    x=np.fft.ifft2(np.fft.fft2(g.standard_normal((h,w)))*np.exp(-(R/hi)**2)*(1-np.exp(-(R/lo)**2))).real; return x/x.std()
step=lambda x,a,b: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def out(name,rgb,a,q=80): Image.fromarray(np.clip(np.dstack([rgb,a*255]),0,255).astype(np.uint8),'RGBA').save(A+name,quality=q,method=6)
METAL=np.array([176,168,150.]); PRIMER=np.array([122,92,62.])
def bare(h,w,seed): m=noise(h,w,8,60,seed); return METAL*(1+.10*m)[...,None]
# around a knob: 4 of them, 220 px for 100
for k in range(4):
    N=220; y,x=np.mgrid[0:N,0:N]-N/2+.5; r=np.hypot(x,y)/N*100; a=np.arctan2(y,x); n=noise(N,N,2,14,20+k); f=noise(N,N,14,60,40+k)
    side=.55+.45*np.cos(a-[2.4,.5,2.9,1.0][k])                       # the thumb always comes from the same side
    halo=step(46-r+3*n,0,20)*.13*(.5+side); 
    bite=step(side*1.15+.42*n+.32*f-np.abs(r-28)/9,1.25,1.5)*(r>22)*step(44-r,0,5)
    ring=(np.abs(np.sin(r*2.3+.6*n))>.992)*(r>25)*(r<37)*step(f+side,.6,1.4)*.22
    al=np.maximum(np.maximum(halo,ring),bite*.45*(1-.8*step(y/N*100,24,36))); rgb=bare(N,N,60+k)*(bite>.12)[...,None]+np.array([150,142,124])*(bite<=.12)[...,None]
    out(f'wear-knob-{k}.webp',rgb,al)
# along a fader
h,w=360,132; y,x=np.mgrid[0:h,0:w]; n=noise(h,w,3,30,5); f=noise(h,w,20,120,6); d=np.abs(x-w/2)/w
rub=step(.40-d+.05*n,0,.26)*step(np.minimum(y,h-y)/h+.03*n,.02,.2)*.15; bite=step(1.0*n+.6*f-9*np.abs(d-.17),1.6,1.95)*.42
out('wear-fader.webp',np.where((bite>.1)[...,None],bare(h,w,7),np.array([150,142,124])),np.maximum(rub,bite))
# chips on the edge of a plate: a frame of nine slices
N=600; y,x=np.mgrid[0:N,0:N]; e=np.minimum(np.minimum(x,N-1-x),np.minimum(y,N-1-y)); c=np.minimum(np.hypot(x,y),np.minimum(np.hypot(N-x,y),np.minimum(np.hypot(x,N-y),np.hypot(N-x,N-y))))
n=noise(N,N,6,34,8); f=noise(N,N,34,150,9); depth=-.6+6*np.clip(n-1.0,0,3)*(f>-.2)+4*np.clip(f-.7,0,2)+13*np.exp(-c/19)*(.7+.45*n)
chip=step(depth-e,0,1.2); prim=step(depth+3-e,0,1.2)*(n>.6); rgb=np.where((chip>.4)[...,None],bare(N,N,10),PRIMER*.62); out('wear-plate.webp',rgb,np.maximum(chip*.72,prim*.6))
# the whole panel: scratches, a stain, the part where hands rest
W,H=2400,1000; im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im)
for _ in range(120):
    x,y=rng.uniform(0,W),rng.uniform(0,H); a=rng.normal(.35,.5)+(math.pi/2 if rng.random()<.25 else 0); l=min(rng.exponential(70)+8,330); b=rng.normal(0,.12); p=[(x+t*l*math.cos(a+b*t),y+t*l*math.sin(a+b*t)) for t in np.linspace(0,1,12)]; d.line(p,fill=int(rng.uniform(25,95)),width=1 if rng.random()<.85 else 2)
for _ in range(60):
    x,y,s=rng.uniform(0,W),rng.uniform(0,H),rng.exponential(1.6)+.8; d.polygon([(x+s*rng.uniform(.5,1.5)*math.cos(t),y+s*rng.uniform(.5,1.5)*math.sin(t)) for t in np.linspace(0,6.28,8)[:-1]],fill=int(rng.uniform(90,170)))
sc=np.asarray(im.filter(ImageFilter.GaussianBlur(.6)))/255.; y,x=np.mgrid[0:H,0:W]; n=noise(H,W,1.5,7,12); f=noise(H,W,6,40,13)
hand=step(y/H+.05*n,.80,1.02)*.10+np.clip(n,0,2)*.018+np.clip(f,0,2)*.012
out('wear-panel.webp',np.broadcast_to(np.array([188,176,150.]),(H,W,3)),np.maximum(sc*.55,hand),72)
# print that flakes
s=np.asarray(Image.open('sky-new.webp').convert('RGB')).astype(float); h,w=s.shape[:2]; n=noise(h,w,12,90,14); f=noise(h,w,120,420,15); g=noise(h,w,1,6,16)
gone=step(.7*f+.75*n+.75*g,1.25,1.75)*.92; dull=.90+.07*n.clip(-1.5,1.5); Image.fromarray(np.clip(s*(dull*(1-gone))[...,None],0,255).astype(np.uint8)).save(A+'sky.webp',quality=82,method=6)
# masking tape
h,w=72,420; y,x=np.mgrid[0:h,0:w]; n=noise(h,w,2,12,17); f=noise(h,w,30,70,18); cre=np.abs(noise(h,w,1,9,19)); tear=lambda s,amp: amp*noise(h,w,10,36,s)[:, :1]
al=step(x-(5+tear(20,2.6)),0,1.5)*step(w-(6+tear(21,2.6))-x,0,1.5)*step(np.minimum(y,h-1-y),0,1.5)*.96
lit=1+.035*n+.03*f+.05*np.sin(x*.9+n)*.4-.10*(cre<.035); out('tape.webp',np.array([214,196,152.])*lit[...,None]*(1-.10*(np.minimum(y,h-y)<6))[...,None],al,84)
