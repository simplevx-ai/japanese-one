"""하루 일본어 한 문장 아이콘 — 진홍 그라데이션 + 흰 말풍선 안에 빨간 'あ'. 사용: python make_icon.py"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
JA = r'C:\Windows\Fonts\YuGothB.ttc'
C1, C2 = (127, 29, 29), (220, 38, 38)
RED = (185, 28, 28)

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def draw(S, maskable):
    g = Image.new('RGB', (64, 64))
    px = g.load()
    for y in range(64):
        for x in range(64):
            px[x, y] = lerp(C1, C2, (x + y) / 126)
    im = g.resize((S, S), Image.BICUBIC).convert('RGBA')
    d = ImageDraw.Draw(im)
    k = 0.72 if maskable else 1.0
    u = S * k / 100
    o = (S - S * k) / 2
    X = lambda v: o + v * u
    # 말풍선
    d.rounded_rectangle([X(16), X(16), X(84), X(72)], radius=14 * u, fill=(255, 255, 255))
    d.polygon([(X(30), X(70)), (X(46), X(70)), (X(28), X(86))], fill=(255, 255, 255))
    f = ImageFont.truetype(JA, int(40 * u))
    t = 'あ'
    l, tp, r, b = d.textbbox((0, 0), t, font=f)
    d.text((X(48) - (l + r) / 2, X(44) - (tp + b) / 2), t, font=f, fill=RED)
    # 오른쪽 위 작은 빨간 해(= 하루 한 문장)
    d.ellipse([X(70), X(22), X(78), X(30)], fill=RED)
    return im

for name, S, m in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True)]:
    draw(S, m).save(os.path.join(HERE, name))
print('ok')
