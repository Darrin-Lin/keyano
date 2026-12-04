"""Generate JPG and two-page scanned-PDF fixtures from the captured Keylight SVG."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'build/pdf-fixture-deps'))
from PIL import Image
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
p=root/'tests/fixtures'
im=Image.open(p/'score.png').convert('RGB')
im.save(p/'score.jpg',quality=95)
c=canvas.Canvas(str(p/'score.pdf'),pagesize=A4)
for i in range(2):
 c.setFont('Helvetica',10)
 c.drawString(30,780,f'Keylight printed-score test - page {i+1}')
 c.drawImage(str(p/'score.png'),30,360,width=A4[0]-60,height=(A4[0]-60)*im.height/im.width)
 c.showPage()
c.save()
