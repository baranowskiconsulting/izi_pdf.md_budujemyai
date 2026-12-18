"""Rysuje obrazek do udostępnień (Open Graph) 1200x630: app/og.png.
Uruchom: python narzedzia/og.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

GLOWNY = Path(__file__).resolve().parent.parent
FONTY = GLOWNY / 'app' / 'vendor' / 'fonts'
FIOLET = (91, 67, 214)
CIEMNY = (58, 40, 150)
JASNY = (235, 231, 253)


def czcionka(nazwa: str, rozmiar: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTY / nazwa), rozmiar)


def main() -> None:
    S = 2  # rysujemy w podwójnej rozdzielczości i zmniejszamy
    W, H = 1200 * S, 630 * S
    img = Image.new('RGB', (W, H), FIOLET)
    d = ImageDraw.Draw(img)
    # delikatny pionowy gradient
    for y in range(H):
        t = y / H
        kolor = tuple(int(FIOLET[i] * (1 - t) + CIEMNY[i] * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=kolor)

    ikona = Image.open(GLOWNY / 'app' / 'ikony' / 'ikona-512.png').convert('RGBA').resize((150 * S, 150 * S), Image.LANCZOS)
    img.paste(ikona, (80 * S, 80 * S), ikona)
    d.text((250 * S, 118 * S), 'izi_pdf/.md', font=czcionka('Roboto-Medium.ttf', 56 * S), fill='white')
    d.text((252 * S, 186 * S), 'BudujemyAI', font=czcionka('Roboto-Regular.ttf', 28 * S), fill=JASNY)

    d.text((80 * S, 300 * S), 'PDF na Markdown', font=czcionka('Roboto-Medium.ttf', 76 * S), fill='white')
    d.text((80 * S, 390 * S), 'i Markdown na PDF', font=czcionka('Roboto-Medium.ttf', 76 * S), fill='white')

    pod = 'Za darmo  ·  bez konta  ·  pliki zostają u Ciebie'
    f = czcionka('Roboto-Regular.ttf', 32 * S)
    x0, y0, x1, y1 = d.textbbox((80 * S, 520 * S), pod, font=f)
    d.rounded_rectangle([x0 - 18 * S, y0 - 12 * S, x1 + 18 * S, y1 + 14 * S], radius=26 * S, fill=JASNY)
    d.text((80 * S, 520 * S), pod, font=f, fill=FIOLET)

    adres = 'pdf.md.budujemyai.pl'
    fa = czcionka('Roboto-Medium.ttf', 28 * S)
    szer = d.textlength(adres, font=fa)
    d.text((W - 80 * S - szer, 80 * S + 8 * S), adres, font=fa, fill=JASNY)

    img.resize((1200, 630), Image.LANCZOS).save(GLOWNY / 'app' / 'og.png', optimize=True)
    print('app/og.png')


if __name__ == '__main__':
    main()
