# Rebuilds ../index.html from the sources in this folder.  Run:  python3 build.py
import json, os
here = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(here, f), encoding='utf-8').read()
wc, gw = r('world_common.js'), r('growth_worker.js')
pre = 'const WORKER_SRC = ' + json.dumps(wc + '\n' + gw).replace('</', '<\\/') + ';\n' + wc + '\n' + r('city.js') + '\n' + r('shaders.js')
out = r('shell.html').replace('/*SDF*/', '').replace('/*SHADERS*/', pre).replace('/*GAME*/', r('game.js'))
open(os.path.join(here, '..', 'index.html'), 'w', encoding='utf-8').write(out)
print('wrote index.html', len(out), 'bytes')
