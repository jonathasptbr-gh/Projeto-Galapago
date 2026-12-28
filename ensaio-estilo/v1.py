import json,re,sys
def sub(f,a,b):
    t=open(f).read(); assert t.count(a)==1,(f,a,t.count(a)); open(f,'w').write(t.replace(a,b))
e='dados/estilo.json'
for a,b in [('"contraste": 1.15','"contraste": 1.08'),('"saturacao": 1.25','"saturacao": 1.14'),
 ('"tinta_sombra": "#2a6650"','"tinta_sombra": "#24486e"'),('"forca_sombra": 0.45','"forca_sombra": 0.6'),
 ('"grama_base": 0.28','"grama_base": 0.56'),('"grama_ponta": 0.8','"grama_ponta": 0.72'),('"grama_variacao": 0.4','"grama_variacao": 0.05'),
 ('"grao": 0.35','"grao": 0.1'),('"grama_base_cor": "#2f6b5c"','"grama_base_cor": "#6f9460"'),('"mancha": 0.5,','"mancha": 0.8,'),
 ('"claro": "#fff3df"','"claro": "#ffffff"'),('"escuro": "#3a2418"','"escuro": "#22100a"')]:
    sub(e,a,b)
f='dados/folhagem.json'
for a,b in [('[0.52, 0.82, 0.34], "cor_b": [0.66, 0.88, 0.40], "mistura": 0.30','[0.20, 0.55, 0.42], "cor_b": [0.30, 0.64, 0.40], "mistura": 0.65'),
 ('[0.42, 0.72, 0.32], "cor_b": [0.50, 0.78, 0.36], "mistura": 0.10','[0.16, 0.48, 0.40], "cor_b": [0.26, 0.56, 0.38], "mistura": 0.65')]:
    sub(f,a,b)
sub('web/src/criatura_estilo.ts','diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);`','diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);\n        totalEmissiveRadiance += diffuseColor.rgb * 0.22;`')
sub('web/src/grama_view.ts','diffuseColor.rgb *= corGrama;`;','diffuseColor.rgb *= corGrama;\n      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.27, 0.075), 0.55);`;')
sub('web/src/grama_view.ts','diffuseColor.rgb *= corCartao;`;','diffuseColor.rgb *= corCartao;\n      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.25, 0.07), 0.55);`;')
