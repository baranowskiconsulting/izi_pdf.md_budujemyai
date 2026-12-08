"""Rysuje ikony aplikacji (PNG) z czcionki Roboto z app/vendor/fonts.
Uruchom: python narzedzia/ikony.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

GLOWNY = Path(__file__).resolve().parent.parent
FONT = GLOWNY / 'app' / 'vendor' / 'fonts' / 'Roboto-Medium.ttf'
CEL = GLOWNY / 'app' / 'ikony'
FIOLET = (91, 67, 214)
JASNY = (235, 231, 253)


def rysuj(rozmiar: int, maskowalna: bool) -> Image.Image:
    s = 4  # rysujemy większy obraz i zmniejszamy (gładkie krawędzie)
    R = rozmiar * s
    img = Image.new('RGBA', (R, R), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskowalna:
        d.rectangle([0, 0, R, R], fill=FIOLET)
        skala = 0.72  # bezpieczna strefa ikon maskowalnych (Android przycina do koła)
    else:
        d.rounded_rectangle([0, 0, R - 1, R - 1], radius=int(R * 0.22), fill=FIOLET)
        skala = 0.9
    srodek = R / 2
    # "izi"
    f1 = ImageFont.truetype(str(FONT), int(R * 0.34 * skala))
    d.text((srodek, srodek - R * 0.08 * skala), 'izi', font=f1, fill='white', anchor='ms')
    # "PDF ⇄ MD" w pigułce
    f2 = ImageFont.truetype(str(FONT), int(R * 0.13 * skala))
    tekst = 'PDF · MD'
    x0, y0, x1, y1 = d.textbbox((srodek, srodek + R * 0.17 * skala), tekst, font=f2, anchor='mm')
    pad_x, pad_y = R * 0.05 * skala, R * 0.035 * skala
    d.rounded_rectangle([x0 - pad_x, y0 - pad_y, x1 + pad_x, y1 + pad_y], radius=int((y1 - y0 + 2 * pad_y) / 2), fill=JASNY)
    d.text((srodek, srodek + R * 0.17 * skala), tekst, font=f2, fill=FIOLET, anchor='mm')
    return img.resize((rozmiar, rozmiar), Image.LANCZOS)


def main() -> None:
    CEL.mkdir(parents=True, exist_ok=True)
    for r in (192, 512):
        rysuj(r, False).save(CEL / f'ikona-{r}.png')
        rysuj(r, True).save(CEL / f'ikona-maskowalna-{r}.png')
    rysuj(180, True).convert('RGB').save(CEL / 'apple-touch-icon.png')
    rysuj(48, False).save(CEL / 'favicon-48.png')
    print('ikony w', CEL)


if __name__ == '__main__':
    main()
