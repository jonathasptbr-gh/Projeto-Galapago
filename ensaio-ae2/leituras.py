# Conta leituras de textura por pixel no fragmento que foi para a placa: resolve os #if com o cpp e segue as chamadas a
# partir do main (laço de limite fixo multiplica; os dois lados de um desvio contam, menos nos da sombra, que são excludentes).
# Uso: python3 -I leituras.py fonte.json  (o JSON de fotos.mjs: { hoje: { material: glsl }, plano: ... })
import json, re, subprocess, sys
from functools import lru_cache
def conta(src):
    src = re.sub(r'^\s*#(version|extension|pragma|line).*$', '', src, flags=re.M)
    s = subprocess.run(['cpp', '-P', '-undef', '-w', '-'], input=src, capture_output=True, text=True).stdout
    fn = {}
    for m in re.finditer(r'\b[A-Za-z_]\w*\s+([A-Za-z_]\w*)\s*\([^;{}()]*(?:\([^()]*\)[^;{}()]*)*\)\s*\{', s):
        if m[1] in ('if', 'for', 'while', 'switch') or m[0].split()[0] in ('else', 'return'): continue
        i, d = m.end(), 1
        while d and i < len(s): d += (s[i] == '{') - (s[i] == '}'); i += 1
        fn.setdefault(m[1], []).append(s[m.end():i - 1])
    @lru_cache(None)
    def c(nome, prof=0):
        if prof > 12: return 0
        return max(corpo(b, nome, prof) for b in fn[nome])
    def corpo(b, nome, prof):
        lacos = []
        for k in re.finditer(r'for\s*\(\s*int\s+\w+\s*=\s*(-?\d+)\s*;\s*\w+\s*(<=?|>=?)\s*(-?\d+)', b):
            f = b.find(')', k.end()); r = b[f + 1:].lstrip()[:4]
            if not r.startswith('{') and not r.startswith('for'): lacos.append((k.end(), b.find(';', f), abs(int(k[3]) - int(k[1])))); continue
            a = b.find('{', k.end()); i, d = a + 1, 1
            while d and i < len(b): d += (b[i] == '{') - (b[i] == '}'); i += 1
            n = abs(int(k[3]) - int(k[1])) + (1 if '=' in k[2] else 0)
            lacos.append((k.end(), i, max(n, 1)))
        t = 0
        for q in re.finditer(r'\b([A-Za-z_]\w*)\s*\(', b):
            peso = 1
            for a, z, n in lacos: peso *= n if a < q.start() < z else 1
            if re.match(r'(texture|textureLod|textureGrad|textureOffset|texelFetch|textureProj)$', q[1]): t += peso
            elif q[1] in fn and q[1] != nome: t += peso * c(q[1], prof + 1)
        if nome in ('getShadow', 'planoUma'): t = {10: 5, 2: 1}.get(t, t)   # os dois mapas repartem as mesmas amostras
        return t
    return c('main')
d = json.JSONDecoder().raw_decode(open(sys.argv[1]).read())[0]
for k in sorted(set(d['hoje']) | set(d['plano'])):
    v = [conta(d[x][k]) if k in d[x] else None for x in ('hoje', 'plano')]
    if v[0] or v[1]: print(f'{k:28s} {v[0]} -> {v[1]}')
print('passe final', conta(d['fin']['final']))
