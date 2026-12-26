# Arma los archivos que se publican a partir de app/index.html:
# parte el script en dos archivos y pone la configuración de conexión.
# Uso (desde la carpeta deploy):  python3 build.py <url de Supabase> <clave publicable> <carpeta de salida>
import sys, os, json, hashlib
url, anon, out = sys.argv[1], sys.argv[2], sys.argv[3]
aqui = os.path.dirname(os.path.abspath(__file__))
s = open(os.path.join(aqui, '..', 'app', 'index.html'), encoding='utf8').read()
a = s.index('<script>\n/* ====='); b = s.rindex('</script>')
js = s[a+len('<script>'):b]
corte = js.index('/* ---------- pasos: quién, PIN, datos, listo ---------- */')
js1, js2 = js[:corte], js[corte:]
cfg = '<script>window.CAJA_CONFIG=' + json.dumps({'url': url, 'anon': anon}) + '</script>'
html = s[:a] + cfg + '\n<script src="/app1.js"></script>\n<script src="/app2.js"></script>\n' + s[b+len('</script>'):]
html = html.replace('<meta name="claude:search"', '<meta name="robots" content="noindex,nofollow">\n<meta name="claude:search"')
vercel = json.dumps({"headers": [{"source": "/(.*)", "headers": [
  {"key": "Cache-Control", "value": "no-cache"},
  {"key": "X-Robots-Tag", "value": "noindex, nofollow"},
  {"key": "X-Frame-Options", "value": "DENY"},
  {"key": "Referrer-Policy", "value": "no-referrer"}]}]}, indent=1)
os.makedirs(out, exist_ok=True)
for name, txt in [('index.html', html), ('app1.js', js1), ('app2.js', js2), ('vercel.json', vercel)]:
    raw = txt.encode('utf8'); open(os.path.join(out, name), 'wb').write(raw)
    print(name, len(raw), 'bytes  sha1', hashlib.sha1(raw).hexdigest())
