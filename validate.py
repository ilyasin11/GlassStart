import json, re, sys, os

root = r'C:\Users\ilyas\GlassStart'
ok = True

for rel in ['extension/manifest.json', 'theme/manifest.json']:
    try:
        data = json.loads(open(os.path.join(root, rel), encoding='utf-8').read())
        print(rel + ': OK, MV' + str(data['manifest_version']) + ', ' + data['name'] + ' ' + data['version'])
    except Exception as e:
        print(rel + ': ERROR ' + str(e)); ok=False

html = open(os.path.join(root, 'extension', 'newtab.html'), encoding='utf-8').read()
scripts = re.findall(r'<script\b[^>]*>', html, re.I)
print('Script tags:', scripts)
for tag in scripts:
    if 'src=' not in tag:
        print('ERROR: inline script found'); ok=False
if re.search(r'\son[a-z]+\s*=', html, re.I): print('ERROR: inline handler'); ok=False
if re.search(r'javascript:', html, re.I): print('ERROR: javascript: URL'); ok=False

# Check imports
for f in os.listdir(os.path.join(root, 'extension', 'js')):
    if f.endswith('.js'):
        t = open(os.path.join(root, 'extension', 'js', f), encoding='utf-8').read()
        for m in re.finditer(r"from\s+['\"](\.[^'\"]+)['\"]", t):
            target = os.path.join(root, 'extension', 'js', m.group(1))
            if not os.path.exists(target) and not os.path.exists(target + '.js'):
                print('WARN ' + f + ': missing import ' + m.group(1))

man = json.loads(open(os.path.join(root, 'extension', 'manifest.json'), encoding='utf-8').read())
hosts = man.get('host_permissions', [])
print('host_permissions:', hosts)
required = ['api.open-meteo.com','geocoding-api.open-meteo.com','api.openai.com','api.perplexity.ai','localhost','127.0.0.1']
for h in required:
    if not any(h in hp for hp in hosts):
        print('WARN: ' + h + ' not in host_permissions')

print('VALIDATION:', 'OK' if ok else 'FAIL')
sys.exit(0 if ok else 1)