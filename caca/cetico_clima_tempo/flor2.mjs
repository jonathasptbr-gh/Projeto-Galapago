// CLIMA-5: mesmo quadro (dt 0,01 ms) antes e depois da troca natural: só a flor muda. Procura uma vista com flor (semente por argumento).
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: +(process.argv[2] ?? 42), largura: 240, altura: 400 });
const r = await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, uf = g.grama.uniforms, D = 86400, out = [];
  const fotos = window.__fotos = [], cv = document.querySelector('canvas'), o = document.createElement('canvas'); o.width = 240; o.height = 400; const x = o.getContext('2d', { willReadFrequently: true });
  const foto = (s) => { g.tempo.segundos = s; c.quadro(.01); x.drawImage(cv, 0, 0, 240, 400); return [x.getImageData(0, 0, 240, 400).data, uf.uFlor.value]; };
  const dif = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
  const achar = (s, fim, passo) => { g.tempo.segundos = s; c.quadro(.01); const a = uf.uFlor.value; while (s < fim) { s += passo; g.tempo.segundos = s; c.quadro(.01); if (uf.uFlor.value !== a) { if (passo > 5) return achar(s - passo, s + 5, 4); return s; } } return null; };
  { // vai (posição) para o trecho mais florido da janela
    const P = []; g.scene.traverse((m) => { if (!m.isInstancedMesh || ![].concat(m.material).some((k) => k.name === 'flor')) return; m.updateWorldMatrix(true, false); const w = m.matrixWorld.elements, A = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) P.push([A[i * 16 + 12] + w[12], A[i * 16 + 14] + w[14]]); });
    const f = g.rig.focus; let me = 0, alvo; for (const p of P) { if (Math.hypot(p[0] - f.x, p[1] - f.z) > 45) continue; let n = 0; for (const q of P) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 5) n++; if (n > me) { me = n; alvo = p; } }
    out.push(`flores ${P.length}, no raio 5 u do alvo: ${me}`);
    if (alvo) { g.corpo.pos.x += (alvo[0] - f.x) * 32; g.corpo.pos.y += (alvo[1] - f.z) * 32; for (let k = 0; k < 120; k++) { c.quadro(16.7); if (k % 10 === 0) await new Promise((r) => setTimeout(r, 0)); } out.push(`foco a ${Math.hypot(g.rig.focus.x - alvo[0], g.rig.focus.z - alvo[1]).toFixed(1)} u do alvo`); } }
  for (const [nome, a, b] of [['verão', 28 * D - 600, 28 * D + 600], ['ano2 d1 manhã', 225 * D + 1000, 225 * D + 4200], ['ano2 d1 tarde', 225 * D + 12 * 3600, 225 * D + 15 * 3600], ['ano2 d2 manhã', 226 * D + 8 * 3600, 226 * D + 11 * 3600]]) {
    c.desenho = false; const s = achar(a, b, 200); if (!s) { out.push(nome + ' sem troca'); continue; }
    c.desenho = true; foto(s - 8); foto(s - 8); const [p0, f0] = foto(s - 8), [p1, f1] = foto(s - 4), [p2, f2] = foto(s), [p3, f3] = foto(s + 4);
    if (nome.includes('tarde')) { foto(s + 4); fotos.push(cv.toDataURL()); foto(s - 8); fotos.push(cv.toDataURL()); }
    out.push(`${nome} ${g.tempo.estado().hora.toFixed(2)}h uFlor ${f0} ${f1} ${f2} ${f3} | pixels que mudam (de 96000): controle ${dif(p0, p1)}, troca ${dif(p1, p2)}, controle ${dif(p2, p3)}`); }
  return out; });
const { writeFileSync } = await import('node:fs'); (await j.ev(() => window.__fotos)).forEach((u, i) => writeFileSync(new URL(`./flor_${i}.png`, import.meta.url), Buffer.from(u.split(',')[1], 'base64')));
console.log(r.join('\n'), '\nerros', j.erros.length); await j.fechar(); process.exit(0);
