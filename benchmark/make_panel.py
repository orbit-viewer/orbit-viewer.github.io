# Combines the six circular maps into one preview figure, 17.8 cm wide at 300 dpi.
# For the final figure, lay out the SVG exports in a vector editor: text stays sharp at any size.
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFont
Image.MAX_IMAGE_PIXELS = None
folder = sys.argv[1]
PANELS = [('A', 'HPV16', 'Human papillomavirus 16, 7.9 kb'), ('B', 'HBV', 'Hepatitis B virus, 3.2 kb'), ('C', 'SV40', 'Simian virus 40, 5.2 kb'),
          ('D', 'EBV', 'Epstein-Barr virus, 172 kb'), ('E', 'pBR322', 'Plasmid pBR322, 4.4 kb'), ('F', 'F_plasmid', 'F plasmid, 99 kb')]
W, H = 2100, 1500
cell_w = W // 3
font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 34)
bold = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 46, index=1)
sheet = Image.new('RGB', (W, H), 'white')
d = ImageDraw.Draw(sheet)
for i, (letter, name, caption) in enumerate(PANELS):
    im = Image.open(f'{folder}/{name}.png').convert('RGBA')
    bg = Image.new('RGBA', im.size, 'white'); bg.alpha_composite(im); im = bg.convert('RGB')
    im = im.crop(ImageChops.difference(im, Image.new('RGB', im.size, 'white')).getbbox())
    im.thumbnail((cell_w - 20, 640))
    x, y = (i % 3) * cell_w, (i // 3) * (H // 2)
    sheet.paste(im, (x + (cell_w - im.width) // 2, y + 70))
    d.text((x + 12, y + 8), letter, font=bold, fill='black')
    d.text((x + 70, y + 20), caption, font=font, fill='black')
sheet.save(f'{folder}/Figure_circular_maps.png', dpi=(300, 300))
print(sheet.size)
