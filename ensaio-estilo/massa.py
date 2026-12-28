import sys
def sub(f,a,b):
    t=open(f).read(); assert t.count(a)==1,(f,a,t.count(a)); open(f,'w').write(t.replace(a,b))
f='web/src/flora_t3_bin.ts'
sub(f,'malha(nome) {\n      const m = lugares.get(nome);\n      if (!m) return null;\n      return {','malha(nome) {\n      const m = lugares.get(nome);\n      if (!m) return null;\n      return emMassa({')
sub(f,'tri: m.vertices / 3,\n      };','tri: m.vertices / 3,\n      });')
open(f,'a').write(('''
function emMassa(m: MalhaT3): MalhaT3 {
  const nv = m.c.length, c = [0, 0, 0];
  let alto = -1e9, baixo = 1e9;
  for (let i = 0; i < nv; i++) { for (let e = 0; e < 3; e++) c[e] += m.v[i * 3 + e] / nv; alto = Math.max(alto, m.v[i * 3 + 1]); baixo = Math.min(baixo, m.v[i * 3 + 1]); }
  for (let i = 0; i < nv; i++) {
    const d = [m.v[i * 3] - c[0], m.v[i * 3 + 1] - c[1] + (alto - baixo) * 0.15, m.v[i * 3 + 2] - c[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    for (let e = 0; e < 3; e++) m.n[i * 3 + e] = d[e] / l;
    const h = (m.v[i * 3 + 1] - baixo) / Math.max(alto - baixo, 1e-6);
    const k = h > 0.68 ? TOPO : h > 0.38 ? 0.92 : 0.55;
    const x = parseInt(m.c[i].slice(1), 16);
    m.c[i] = '#' + [16, 8, 0].map((s) => Math.min(255, Math.round(((x >> s) & 255) * k)).toString(16).padStart(2, '0')).join('');
  }
  return m;
}
''').replace('TOPO',sys.argv[1]))
g='web/src/copa_t3_view.ts'
sub(g,'if (t3Tex.g * (1.0 + t3Lod * 0.35) < 0.5) discard;','if (t3Tex.g * (1.0 + t3Lod * 0.35) < 0.22) discard;')
sub(g,'diffuseColor.rgb *= t3Tex.r * ${GANHO} * uTomT3;','diffuseColor.rgb *= mix(t3Tex.r * ${GANHO}, 0.95, 0.88) * uTomT3;')
