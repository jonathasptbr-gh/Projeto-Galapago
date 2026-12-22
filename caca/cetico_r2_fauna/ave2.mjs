// CETICO r2_fauna-7: ela ANDA (rota comum) em direcao a passaros da beira; onde pousam; altura desenhada x lamina; controle: passaros sem agua a 12 m.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 7) }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = [], prof = g.profundidadeAgua, mF = g.scene.getObjectByName('microfauna-formas');
  F.clic('testeAguaPeixes'); for (let k = 0; k < 20; k++) c.quadro(33); await new Promise((r) => setTimeout(r));
  const feitos = new Set(), T = { beira: [0, 0], seco: [0, 0] };
  for (let v = 0; v < 10 && !(F.foto && F.parar); v++) { const p = F.pos(); const b = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.estado === 'livre' && !b.trajeto && b.poleiroY === null && !feitos.has(b.id)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (!b) break; feitos.add(b.id);
    let beira = false, dir = v * 1.3; for (let r = 3; r <= 12; r += 3) for (let k = 0; k < 12; k++) if (prof(b.x + Math.cos(k * .524) * r, b.z + Math.sin(k * .524) * r) > .05 && !beira) { beira = true; dir = k * .524 + Math.PI; }
    let s = null; for (let k = 0; k < 12 && !s; k++) { const a = dir + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .3, x = b.x + Math.cos(a) * 4, z = b.z + Math.sin(a) * 4; if (prof(x, z) < .02 && g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie')) s = { x, z }; } if (!s) continue;
    F.ir(s.x, s.z); c.quadro(33); const al = { x: (b.x - g.origem.x) * 32, y: (b.z - g.origem.y) * 32 }; g.corpo.comandar({ acao: 'mover', alvo: al, pontos: [al] }, g.mundo, g.alvos);
    let k = 0; for (; k < 90 && !b.trajeto; k++) c.quadro(33); if (!b.trajeto) continue; for (k = 0; k < 150 && b.trajeto; k++) c.quadro(33); g.corpo.cancelarRota(); const K = beira ? T.beira : T.seco; K[0]++;
    const pr = prof(b.x, b.z); if (pr > .05) { K[1]++; let bica = 0; for (let q = 0; q < 90; q++) { c.quadro(33); if (b.acao === 'bica') bica++; } const a = mF.instanceMatrix.array; let y = null, d0 = .2; for (let i = 0; i < mF.count; i++) { const d = Math.hypot(a[i * 16 + 12] - b.x, a[i * 16 + 14] - b.z); if (d < d0) { d0 = d; y = a[i * 16 + 13]; } } const i = g.agua.indice({ x: Math.floor(b.x - g.origem.x), y: Math.floor(b.z - g.origem.y) }); if (!F.foto) { F.foto = 1; F.b = b; window.__fx = [b.x, b.z]; } out.push(`PT ${b.x.toFixed(3)} ${b.z.toFixed(3)} pousou em ${pr.toFixed(2)} m de agua (3 s depois prof ${prof(b.x, b.z).toFixed(2)}, bicando ${(bica / .9).toFixed(0)}%, desenhado a ${y === null ? '?' : (y - g.agua.chao[i] - g.agua.agua[i]).toFixed(2)} m da lamina, fundo a ${y === null ? '?' : (y - g.agua.chao[i]).toFixed(2)})`); }
    await new Promise((r) => setTimeout(r)); }
  out.push(JSON.stringify(T) + ' [pousos, na agua]'); return out; });
console.log(r.join('\n'), j.erros); await j.fechar(); process.exit(0);
