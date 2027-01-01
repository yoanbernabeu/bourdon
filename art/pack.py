# Puts the parts in the app: one strip for the 91 positions of the knob, richer light in what is lit.
import sys; from PIL import Image, ImageEnhance
A=sys.argv[1]+'/src/assets/'; o=lambda n:Image.open(f'out/{n}.png').convert('RGBA')
K=112; st=Image.new('RGBA',(91*K,K))
for i in range(91): st.paste(o(f'knob/{i:02d}').resize((K,K),3),(i*K,0))
a=st.getchannel('A'); st=ImageEnhance.Brightness(st.convert('RGB')).enhance(1.28); st.putalpha(a)
st.save(A+'knob.webp',quality=82,method=6)
def put(n,q=88,sat=1,size=None,bright=1):
    i=o(n); a=i.getchannel('A'); c=ImageEnhance.Brightness(ImageEnhance.Color(i.convert('RGB')).enhance(sat)).enhance(bright); c.putalpha(a)
    if size: c=c.resize(size,3)
    c.save(A+n+'.webp',quality=q,method=6)
put('knob-shadow',size=(200,200)); put('fader',bright=1.5); put('name',bright=1.45,size=(780,150)); put('vu'); put('vu-on',sat=1.25)
for t in ('lacquer','sun','sky'): put('rocker-'+t); put(f'rocker-{t}-on',sat=1.45)
put('key')
for i in range(4): put(f'screw-{i}',size=(36,36))
for t in ('red','amber'): put('lamp-'+t,size=(64,64)); put(f'lamp-{t}-on',sat=1.5,size=(64,64))
Image.open('out/panel.png').save(A+'panel.webp',quality=74,method=6)
