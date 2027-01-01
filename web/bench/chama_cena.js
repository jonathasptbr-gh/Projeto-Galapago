// Ensaio da chama com volume: acende um foco e adianta a simulação. O chama_fotos.mjs põe CENA, SEG e HORA antes deste texto; à mão,
// no corpo do POST /js: const CENA='arvore'|'capim'|'incendio', SEG=34, HORA=11;  (bancada aberta com ONDE=160,-112, semente 42)
// Árvore: 34 s, toda acesa. Capim: 42 s. Incêndio em anel: 75 s. Deixa o foco da foto em window.__foco.
document.getElementById("testeIncendio").click();
{ const f=G.fogo; f.pararTudo?.(); for (const i of [...f.quentes()]) { f.calor[i]=0; } }
G.tempo.pularPara({estacao:1,diaDaEstacao:14,hora:HORA});
await B.anda(3,0.05,false);
const f=G.fogo, L=f.largura, am={vento:{x:0,y:0},chuva:0,neve:0,secura:1,crescimento:0};
let alvo=null;
if (CENA==="arvore") { let m=1e9; for (let z=2;z<78;z++) for (let x=2;x<78;x++) { const i=z*L+x; if (f.carga.arvore[i]>0) { const d=Math.hypot(x-40,z-47); if (d<m) { m=d; alvo={x,y:z}; } } } }
else alvo={x:58,y:46};
if (CENA!=='arvore') { G.corpo.pos.x=52*32; G.corpo.pos.y=47.5*32; }
const pegou=f.acender(alvo,am,G.agua);
await B.anda(Math.round(SEG/0.1),0.1,false);
G.tempo.pularPara({estacao:1,diaDaEstacao:14,hora:HORA}); await B.anda(6,0.03,false);
const wx=f.origem[0]+alvo.x+0.5, wz=f.origem[1]+alvo.y+0.5;
const q=[...G.fogo.quentes()].filter(i=>G.fogo.calor[i]>0); let sx=0,sz=0; for (const i of q) { sx+=i%L; sz+=Math.floor(i/L); }
if (CENA==='incendio') { } window.__foco=[CENA==='arvore'?wx:CENA==='capim'?wx+0.8:wx+2,G.mundo.alturaEm?G.rig.focus.y:0,wz];
return {pegou,alvo,wx,wz,n:q.length,meio:[G.fogo.origem[0]+sx/q.length+0.5,G.fogo.origem[1]+sz/q.length+0.5],y:G.rig.focus.y,origem:G.fogo.origem};
