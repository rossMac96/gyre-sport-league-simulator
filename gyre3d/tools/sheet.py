"""Contact sheet: python3 sheet.py out.png cols w in..."""
import sys
from PIL import Image
o,c,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); I=[Image.open(p).convert("RGB") for p in sys.argv[4:]]; I=[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in I]; h=max(i.height for i in I)
s=Image.new("RGB",(c*w,h*((len(I)+c-1)//c))); [s.paste(i,((k%c)*w,(k//c)*h)) for k,i in enumerate(I)]; s.save(o)
