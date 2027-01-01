# What shines on the front: lamps, readouts, the porthole. usage: lit.py <folder of a scene>
import sys, json; import numpy as np; from PIL import Image, ImageEnhance
D=sys.argv[1]; a=np.asarray(Image.open(D+'/front.png').convert('RGB')).astype(float)/255; hi=a.max(2); lo=a.min(2); sat=(hi-lo)/np.maximum(hi,1e-3)
step=lambda x,l,h: np.clip((x-l)/(h-l),0,1)
m=step(hi,.62,.9)*step(sat,.5,.75)
r=json.load(open(D+'/rects.json'))['bezel']; y,x=np.mgrid[:a.shape[0],:a.shape[1]]/2.5; d=np.hypot(x-r['x']-r['w']/2,y-r['y']-r['h']/2)/(r['w']/2); inside=d<.74
m=np.where(inside,step(hi,.16,.5),m); wood=(y>405)&(y<453)&(sat<.72); m=np.where(wood,0,m)
keys=json.load(open(D+'/rects.json'))['white']; kx0=min(k['x'] for k in keys)-4; kx1=max(k['x']+k['w'] for k in keys)+4; ky0=min(k['y'] for k in keys)-4; ky1=max(k['y']+k['h'] for k in keys)+4; m=np.where((x>kx0)&(x<kx1)&(y>ky0)&(y<ky1),0,m)
ImageEnhance.Color(Image.fromarray((np.clip(a*m[...,None],0,1)*255).astype(np.uint8))).enhance(1.5).save(D+'/lit.png')
