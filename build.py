#!/usr/bin/env python3
"""Kaynak dosyalarini tek bir dist/index.html dosyasinda birlestirir.
Kullanim: python3 build.py
"""
import os
root = os.path.dirname(os.path.abspath(__file__))
def read(p): return open(os.path.join(root, p), encoding='utf-8').read()
def sub(s, a, b):
    assert s.count(a) == 1, a[:70]
    return s.replace(a, b)

rem = read('src/reminders.js').replace("const { localStamp } = require('./store');", "")
rem = sub(rem, "module.exports = { collectReminders, dueAgents };", "")
order = ['store', None, 'bridge', 'ai', 'mascot', 'devchat', 'boards', 'canvas', 'agents', 'emoji', 'ui']
parts = [rem if n is None else read(f'src/{n}.js') for n in order]
js = '\n'.join(parts)
assert '</script' not in js
html = f'''<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Task Tracker</title>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["notifications", "menu-bar"]}}</script>
<style>
{read('src/style.css')}</style>
</head>
<body>
<nav id="nav"></nav>
<div id="frame"><aside id="side"></aside><main id="main"></main></div>
<div id="toasts"></div>
<script>
(() => {{
'use strict';
{js}
}})();
</script>
</body>
</html>
'''
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
open(os.path.join(root, 'dist', 'index.html'), 'w', encoding='utf-8').write(html)
print('OK dist/index.html', len(html), 'bayt')
