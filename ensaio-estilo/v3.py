def sub(f,a,b):
    t=open(f).read(); assert t.count(a)==1,(f,a,t.count(a)); open(f,'w').write(t.replace(a,b))
sub('dados/estilo.json','"sombra_raio": 4','"sombra_raio": 9')
sub('dados/estilo.json','"sombra_intensidade": 1,','"sombra_intensidade": 0.72,')
sub('web/src/qualidade.ts','sombraMapa: 4096','sombraMapa: 1024')
sub('web/src/mundo_chunks.ts','sun.shadow.mapSize.set(4096, 4096);','sun.shadow.mapSize.set(1024, 1024);')
