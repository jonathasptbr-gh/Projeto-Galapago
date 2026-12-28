import sys
tom, est = sys.argv[1], sys.argv[2]   # est: verde | outono
def sub(f,a,b):
    t=open(f).read(); assert t.count(a)==1,(f,a,t.count(a)); open(f,'w').write(t.replace(a,b))
T = {
 'frio':   dict(copa=('[0.20, 0.55, 0.42]','[0.30, 0.64, 0.40]',.65), outono=('[0.86, 0.56, 0.24]','[0.62, 0.22, 0.24]',.75),
                grama={'verde':'0.17, 0.27, 0.075','outono':'0.24, 0.21, 0.085'}, achata=.55, topo=1.3, sombra='#24486e', fs=.6, luz='#ffe0a0', fl=.12, base='#6f9460'),
 'vivo':   dict(copa=('[0.24, 0.54, 0.22]','[0.40, 0.66, 0.22]',.55), outono=('[0.96, 0.66, 0.16]','[0.80, 0.28, 0.14]',.72),
                grama={'verde':'0.18, 0.30, 0.05','outono':'0.33, 0.25, 0.05'}, achata=.35, topo=1.12, sombra='#1f4f62', fs=.55, luz='#ffe0a0', fl=.12, base='#557f48'),
 'quente': dict(copa=('[0.46, 0.56, 0.16]','[0.62, 0.64, 0.18]',.6), outono=('[1.00, 0.56, 0.10]','[0.86, 0.22, 0.12]',.8),
                grama={'verde':'0.27, 0.30, 0.055','outono':'0.42, 0.23, 0.045'}, achata=.45, topo=1.12, sombra='#4a3a72', fs=.6, luz='#ffbe6a', fl=.24, base='#8a8a48'),
}[tom]
e='dados/estilo.json'
for a,b in [('"contraste": 1.15','"contraste": 1.08'),('"saturacao": 1.25','"saturacao": 1.14'),
 ('"tinta_sombra": "#2a6650"','"tinta_sombra": "%s"'%T['sombra']),('"forca_sombra": 0.45','"forca_sombra": %s'%T['fs']),
 ('"tinta_luz": "#ffe0a0"','"tinta_luz": "%s"'%T['luz']),('"forca_luz": 0.12','"forca_luz": %s'%T['fl']),
 ('"grama_base": 0.28','"grama_base": 0.56'),('"grama_ponta": 0.8','"grama_ponta": 0.72'),('"grama_variacao": 0.4','"grama_variacao": %s'%(0.05 if tom=='frio' else 0.18)),
 ('"grao": 0.35','"grao": 0.1'),('"grama_base_cor": "#2f6b5c"','"grama_base_cor": "%s"'%T['base']),('"mancha": 0.5,','"mancha": 0.8,'),
 ('"claro": "#fff3df"','"claro": "#ffffff"'),('"escuro": "#3a2418"','"escuro": "#22100a"'),
 ('"sombra_raio": 4','"sombra_raio": 9'),('"sombra_intensidade": 1,','"sombra_intensidade": 0.72,')]:
    sub(e,a,b)
f='dados/folhagem.json'; a,b,m=T['copa']
for old in ['[0.52, 0.82, 0.34], "cor_b": [0.66, 0.88, 0.40], "mistura": 0.30','[0.42, 0.72, 0.32], "cor_b": [0.50, 0.78, 0.36], "mistura": 0.10']:
    sub(f,old,'%s, "cor_b": %s, "mistura": %s'%(a,b,m))
a,b,m=T['outono']; sub(f,'[0.94, 0.70, 0.24], "cor_b": [0.82, 0.34, 0.20], "mistura": 0.62','%s, "cor_b": %s, "mistura": %s'%(a,b,m))
g=T['grama'][est]; k=T['achata']
for v in ['corGrama','corCartao']:
    sub('web/src/grama_view.ts','diffuseColor.rgb *= %s;`;'%v,'diffuseColor.rgb *= %s;\n      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(%s), %s);`;'%(v,g,k))
sub('web/src/criatura_estilo.ts','diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);`','diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);\n        totalEmissiveRadiance += diffuseColor.rgb * 0.22;`')
sub('web/src/qualidade.ts','sombraMapa: 4096','sombraMapa: 1024')
sub('web/src/mundo_chunks.ts','sun.shadow.mapSize.set(4096, 4096);','sun.shadow.mapSize.set(1024, 1024);')
