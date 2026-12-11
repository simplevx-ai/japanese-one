"""한 파일 시험판 만들기: 클로드\\제작물\\웹앱\\하루일본어한문장\\ 에
JapaneseOne_v버전.html, 하루일본어한문장_v버전.html(같은 파일), 하루일본어한문장_소스_v버전.zip 을 만든다.
CSS·JS·아이콘을 html 한 파일 안에 넣는다(manifest 링크는 뺌). 사용: python tools/build_single.py"""
import base64, os, re, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.normpath(os.path.join(ROOT, '..', '..', '제작물', '웹앱', '하루일본어한문장'))


def read(p):
    with open(os.path.join(ROOT, p), encoding='utf-8') as f:
        return f.read()


ver = re.search(r"APP_VERSION = '([\d.]+)'", read('app.js')).group(1)
cache = re.search(r"CACHE = 'japanese-one-v([\d.]+)'", read('sw.js')).group(1)
if ver != cache:
    sys.exit(f'버전이 다름: app.js {ver} / sw.js {cache}')

html = read('index.html')
with open(os.path.join(ROOT, 'icons', 'icon-192.png'), 'rb') as f:
    icon = 'data:image/png;base64,' + base64.b64encode(f.read()).decode()
html = html.replace('  <link rel="manifest" href="manifest.webmanifest">\n', '  \n')
html = html.replace('href="icons/icon-192.png"', f'href="{icon}"').replace('src="icons/icon-192.png"', f'src="{icon}"')
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + read('style.css') + '</style>')
html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>' + read(m.group(1)) + '</script>', html)
assert 'src="' not in html.replace(f'src="{icon}"', '') and 'href="style.css"' not in html

os.makedirs(OUT, exist_ok=True)
for name in (f'JapaneseOne_v{ver}.html', f'하루일본어한문장_v{ver}.html'):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)

zp = os.path.join(OUT, f'하루일본어한문장_소스_v{ver}.zip')
with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in ('.git', '__pycache__', 'node_modules', '.impeccable')]
        for fn in sorted(files):
            p = os.path.join(d, fn)
            z.write(p, os.path.relpath(p, ROOT).replace(os.sep, '/'))
print(f'v{ver} -> {OUT}')
