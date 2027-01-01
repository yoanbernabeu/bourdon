# Puts the photographs of the places where the site takes them. usage: pack.py <finished> <drafts> <src/assets>
import os, sys; from PIL import Image
done, draft, out = sys.argv[1:4]
for i in range(8):
    f=f'{done}/place-{i}.png'; ok=os.path.exists(f); im=Image.open(f if ok else f'{draft}/place-{i}.png').convert('RGB')
    im.resize((1800,1200),Image.LANCZOS).save(f'{out}/place-{i}.webp',quality=80,method=6); im.resize((800,533),Image.LANCZOS).save(f'{out}/place-{i}-small.webp',quality=78,method=6); print(i,'final' if ok else 'draft',os.path.getsize(f'{out}/place-{i}.webp')//1024,'KB')
