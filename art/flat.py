# The painted panel, and the dial of the needle meter.
import numpy as np, sys, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT,FONT=sys.argv[1:3]; rng=np.random.default_rng(7); N=1024
f=np.fft.fftfreq(N)*N; R=np.hypot(*np.meshgrid(f,f))
def noise(lo,hi):   # tiles, by construction
    s=np.fft.fft2(rng.standard_normal((N,N)))*np.exp(-(R/hi)**2)*(1-np.exp(-(R/lo)**2)); x=np.fft.ifft2(s).real; return x/x.std()
ham=np.tanh(1.1*noise(40,75)); fine=noise(150,330); h=ham*1.0+.16*fine
gx,gy=np.roll(h,-1,1)-np.roll(h,1,1),np.roll(h,-1,0)-np.roll(h,1,0)
z=1/np.sqrt(1+(1.1*gx)**2+(1.1*gy)**2); lit=np.clip(( -.35*(-1.1*gx)*-1 + .62*(1.1*gy) + .70)*z,0,2); spec=np.clip(lit,0,2)**14*.05
base=np.array([43,41,36.]); wash=1+.05*noise(1,5)
img=base*(0.50+.70*lit)[...,None]*wash[...,None]+255*np.minimum(spec,.12)[...,None]*np.array([1,.93,.8])
img=Image.fromarray(np.clip(img,0,255).astype(np.uint8)); big=Image.new('L',(N,N),0); d=ImageDraw.Draw(big)
for _ in range(26):   # hairline scratches and nicks
    x,y,a,l=rng.uniform(60,N-60),rng.uniform(60,N-60),rng.uniform(0,6.3),rng.exponential(22)+4; l=min(l,55); d.line((x,y,x+l*math.cos(a),y+l*math.sin(a)),fill=int(rng.uniform(14,42)),width=1)
for _ in range(14):
    x,y,r=rng.uniform(20,N-20),rng.uniform(20,N-20),rng.uniform(.6,1.7); d.ellipse((x-r,y-r,x+r,y+r),fill=int(rng.uniform(40,95)))
img=Image.composite(Image.new('RGB',(N,N),(176,164,140)),img,big.filter(ImageFilter.GaussianBlur(.5))); img.save(f'{OUT}/panel.png')
# dial: pivot below the window; the needle goes from -42 to +42 degrees
W,H=1400,776; K=2; yy,xx=np.mgrid[0:H*K,0:W*K]; g=np.exp(-(((xx/K-W/2)/900)**2+((yy/K-H*1.0)/720)**2))
face=np.stack([238*(.74+.30*g),217*(.70+.32*g),168*(.62+.36*g)],-1); st=np.random.default_rng(3).normal(0,2.2,(H*K,W*K,1)); im=Image.fromarray(np.clip(face+st,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
cx,cy,rad=W/2*K,1000*K,740*K; big=ImageFont.truetype(FONT,int(104*K)); huge=ImageFont.truetype(FONT,int(92*K)); ink=(38,28,20); red=(178,40,20)
P=lambda a,r:(cx+r*math.sin(math.radians(a)),cy-r*math.cos(math.radians(a)))
deg=lambda db:-42+84*(10**(db/20)/10**(3/20))**.9
def arc(a,b,r,w,c):
    p=[P(a+(b-a)*i/80,r) for i in range(81)]; d.line(p,fill=c,width=int(w*K),joint='curve')
arc(deg(-30)-0,deg(0),rad,9,ink); arc(deg(0),42,rad,26,red)
for db in (-20,-10,-7,-5,-3,-2,-1,0,1,2,3):
    a=deg(db); c=red if db>=0 else ink; d.line([P(a,rad-4*K),P(a,rad+34*K)],fill=c,width=int(10*K)); 
    if db in (-20,-10,-5,0,3):
        t=Image.new('RGBA',(260*K,160*K),(0,0,0,0)); ImageDraw.Draw(t).text((130*K,80*K),str(abs(db)),font=big,fill=c+(255,),anchor='mm'); t=t.rotate(-a,resample=3,expand=True); q=P(a,rad+92*K); im.paste(t,(int(q[0]-t.width/2),int(q[1]-t.height/2)),t)
for p in range(0,101,10): a=deg(20*math.log10(max(p,1)/100)); d.line([P(a,rad-24*K),P(a,rad-5*K)],fill=ink,width=int(5*K))
d.text((cx,560*K),'VU',font=huge,fill=ink,anchor='mm'); im.resize((W,H),3).save(f'{OUT}/face.png')
