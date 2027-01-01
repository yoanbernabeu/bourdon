# The mark of a held sound, painted on the front before the photograph of the porthole. usage: mark.py <folder>
import sys; from PIL import Image, ImageDraw, ImageFilter, ImageChops
D=sys.argv[1]; S=2.5; x,y=(720+60)*S,(202.75-58)*S
for n,k in (('front',1),('lit',1)):
    i=Image.open(f'{D}/{n}.png').convert('RGB'); g=Image.new('RGB',i.size); d=ImageDraw.Draw(g)
    r=26*S; d.ellipse((x-r,y-r,x+r,y+r),fill=(95,56,16)); g=g.filter(ImageFilter.GaussianBlur(9*S)); d=ImageDraw.Draw(g)
    r=17*S; d.ellipse((x-r,y-r,x+r,y+r),outline=(255,214,140),width=int(2.2*S)); g=ImageChops.screen(g,g.filter(ImageFilter.GaussianBlur(3*S)))
    ImageChops.screen(i,g).save(f'{D}/{n}-held.png')
