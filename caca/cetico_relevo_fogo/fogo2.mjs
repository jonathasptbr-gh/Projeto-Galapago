// FOGO-2: tiro no pé de árvores (caminho do jogo: umidade e clima valem), clima natural forçado pelo botão (rampa), e a chuva que CHEGA com o fogo aceso. Neve no chão de verdade.
import { abrir, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), pref: { 'galapago-hab-fogo': '1' } }); await instalar(j);
const casos = [['limpo', 1, 0, 2000], ['chuva', 1, 0, 60000], ['tempestade', 1, 0, 20000], ['chuva', 3, -5, 3000], ['chuva', 3, -5, 60000]];
let usado = [];
for (const [e, est, frio, espera] of casos) {
  await j.ev(([e, est, frio]) => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: est, diaDaEstacao: 10, hora: 12 }); g.clima.forcar(e, frio); }, [e, est, frio]); await j.jogar(espera, 100);
  const al = await j.ev((u) => { const g = window.__GALAPAGO__, f = g.fogo, o = []; for (const a of g.vegetacao.arvores) { const x = Math.floor(a.x)-g.origem.x, y = Math.floor(a.z)-g.origem.y, i = y*f.largura+x; if (x < 10 || y < 10 || x > 70 || y > 70 || f.umidadeBase[i] > 0.4 || f.carga.arvore[i] < 1 || f.queimado[i] > 0 || u.some((q) => Math.hypot(q[0]-a.x, q[1]-a.z) < 9) || o.some((q) => Math.hypot(q[0]-a.x, q[1]-a.z) < 9)) continue; o.push([a.x, a.z]); if (o.length === 4) break; } return o; }, usado); usado.push(...al);
  await j.ev((al) => al.forEach(([x, z]) => K.tiro({ x, z })), al); await j.passar(200, 50);
  const ler = () => j.ev((al) => { const g = window.__GALAPAGO__, f = g.fogo; return al.map(([x, z]) => { const i = (Math.floor(z)-f.origem[1])*f.largura+Math.floor(x)-f.origem[0]; return [f.calor[i], +(f.resta.arvore[i]/f.carga.arvore[i]).toFixed(2)]; }); }, al);
  const ini = await ler(), fim = al.map(() => null); let r; for (let t = 1; t <= 32; t++) { await j.jogar(1000, 50); r = await ler(); r.forEach((v, k) => { if (v[0] <= 0 && fim[k] === null) fim[k] = [t, v[1]]; }); if (fim.every(Boolean)) break; }
  const c = await j.ev((al) => { const g = window.__GALAPAGO__, q = g.clima.atualizar(g.tempo.estado()), f = g.fogo; let n = 0; for (const [x, z] of al) for (let d = -4; d <= 4; d++) for (let h = -4; h <= 4; h++) if (f.queimado[(Math.floor(z)+d-f.origem[1])*f.largura+Math.floor(x)+h-f.origem[0]] > 0) n++; return { chuva: +q.chuva.toFixed(2), neve: +q.neve.toFixed(2), neveChao: +g.superficie.amostrar(g.corpo.pos.x/32, g.corpo.pos.y/32).neve.toFixed(2), celulas: n }; }, al);
  console.log(e, 'est', est, 'espera', espera / 1000, 's', c, 'acesas', ini.filter((v) => v[0] > 0).length + '/' + al.length, '[s ao apagar, copa que resta]', JSON.stringify(fim));
}
console.log(j.erros); await j.fechar(); process.exit(0);
