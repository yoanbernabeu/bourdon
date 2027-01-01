# Cuts the photographs for the home page. usage: photos.py <folder> <project>
import sys; from PIL import Image
D,A=sys.argv[1],sys.argv[2]+'/src/assets/'; o=lambda n,s:(lambda i:i if i.size==s else i.resize(s,3))(Image.open(f'{D}/{n}.png').convert('RGB'))
h=o('hero',(2400,1350)); h.save(A+'photo-hero.webp',quality=80,method=6); h.resize((1400,788),3).save(A+'photo-hero-small.webp',quality=78,method=6)
t=h.crop((735,0,1635,1350)); t.save(A+'photo-hero-tall.webp',quality=78,method=6)
o('porthole',(1530,1020)).save(A+'photo-porthole.webp',quality=80,method=6)
o('hands',(1530,1020)).save(A+'photo-hands.webp',quality=80,method=6); o('meter',(1020,1190)).save(A+'photo-meter.webp',quality=80,method=6)
