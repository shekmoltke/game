# -*- coding: utf-8 -*-
"""把 2D 源码分片合并进 shell.html，产出可离线双击运行的单文件 Demo。"""
import base64
import io
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '05-2D可玩Demo.html'))
CHECK = os.path.join(HERE, '_bundle_check.js')
PARTS = ['p1-config.js', 'p1b-audio.js', 'p2-engine.js', 'p2c-obstacles.js',
         'p2b-render.js', 'p2d-art.js', 'p3-flow.js']
MARK = '/*__GAME2D__*/'
POSTER_MARK = '__POSTER_B64__'
POSTER_IMG = os.path.join(HERE, 'menu-poster.webp')
BGM_MARKS = [('__BGM1_B64__', os.path.join(HERE, 'bgm-menu-1.mp3')),
             ('__BGM3_B64__', os.path.join(HERE, 'bgm-battle-1.mp3')),
             ('__BGM4_B64__', os.path.join(HERE, 'bgm-battle-2.mp3')),
             ('__BGM5_B64__', os.path.join(HERE, 'bgm-battle-3.mp3')),
             ('__BGM6_B64__', os.path.join(HERE, 'bgm-boss-1.mp3'))]
# 10 关开场插画：intro-N.webp → __INTRO_N_B64__
INTRO_MARKS = [('__INTRO_%d_B64__' % i, os.path.join(HERE, 'intro-%d.webp' % i))
               for i in range(1, 11)]


def read(path):
    with io.open(path, 'r', encoding='utf-8') as f:
        return f.read()


body = []
for name in PARTS:
    body.append('/* ===== %s ===== */' % name)
    body.append(read(os.path.join(HERE, name)))

code = "(function(){\n'use strict';\n" + '\n'.join(body) + "\n})();\n"
# 防止源码里出现 </script 提前闭合内联脚本
code = code.replace('</script', '<\\/script')

tpl = read(os.path.join(HERE, 'shell.html'))
assert tpl.count(MARK) == 1, 'placeholder count = %d' % tpl.count(MARK)
html = tpl.replace(MARK, code)

# 把主菜单海报图片内嵌为 data URI（单文件零依赖）
if tpl.count(POSTER_MARK):
    with open(POSTER_IMG, 'rb') as pf:
        poster_b64 = base64.b64encode(pf.read()).decode('ascii')
    html = html.replace(POSTER_MARK, 'data:image/webp;base64,' + poster_b64)

# 非战斗界面环境音乐（两首交替）：内嵌 mp3
for mark, path in BGM_MARKS:
    if html.count(mark) and os.path.exists(path):
        with open(path, 'rb') as af:
            b64 = base64.b64encode(af.read()).decode('ascii')
        html = html.replace(mark, 'data:audio/mpeg;base64,' + b64)
    elif html.count(mark):
        html = html.replace(mark, '')   # 缺文件时留空，不阻塞构建

# 10 关开场插画：内嵌 webp（图片序号 == 关卡号）
intro_count = 0
for mark, path in INTRO_MARKS:
    if html.count(mark) and os.path.exists(path):
        with open(path, 'rb') as imf:
            ib64 = base64.b64encode(imf.read()).decode('ascii')
        html = html.replace(mark, 'data:image/webp;base64,' + ib64)
        intro_count += 1
    elif html.count(mark):
        html = html.replace(mark, '')

with io.open(OUT, 'w', encoding='utf-8') as f:
    f.write(html)
with io.open(CHECK, 'w', encoding='utf-8') as f:
    f.write(code)

print('output      :', OUT)
print('size        : %.1f KB' % (os.path.getsize(OUT) / 1024.0))
print('placeholder :', html.count(MARK))
print('script tags :', html.count('<script'), html.count('</script>'))
print('has hook    :', 'SkyWing2D' in html)
print('has levels  :', html.count("name:'") >= 10)
print('has audio   :', 'AUDIO' in html and 'scheduleStep' in html)
print('has obstacles:', 'spawnObstacles' in html and 'resolveObstacleCollision' in html)
print('has poster   :', POSTER_MARK not in html and 'data:image/webp;base64,' in html)
print('has menu bgm :', 'data:audio/mpeg;base64,' in html, html.count('data:audio/mpeg;base64,'))
print('has intro art:', intro_count, 'webp embedded')
