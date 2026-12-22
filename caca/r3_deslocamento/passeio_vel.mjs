// Velocidade do passeio sozinho x a da marcha pedida, na bola de pelo e com a sede zerada (SOBREVIVÊNCIA). ESPERADO: o passeio ("devagar") cai junto com a fase e a fraqueza.
import { abrir } from '../r2_sequencias/base.mjs';
for (const sob of ['0', '1']) { const j = await abrir({ semente: 42, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': sob } });
  await j.passar(500);
  const r = await j.ev(async (sob) => { const g = __GALAPAGO__, c = g.corpo, out = []; const X = () => [g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32];
    const med = async (n) => { const v = []; for (let k = 0; k < n; k++) { const [x, y] = X(); __caca.quadro(1000 / 60); const [a, b] = X(); v.push(Math.hypot(a - x, b - y) * 60); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } v.sort((a, b) => a - b); return +v.at(-3).toFixed(2); };
    const caso = async (nome) => { c.cancelarRota(); c._autoEspera = 0; const terr = []; const v = await med(900); c.cancelarRota(); const p = { ...c.pos }; c.tracar(Array.from({ length: 5 }, (_, i) => ({ x: p.x + i * 9, y: p.y })), g.mundo, true, []); const trote0 = c.trote; const w = await med(60); out.push({ caso: nome, fatorVelocidade: +c.fatorVelocidade.toFixed(2), 'passeio m/s': v, 'traço curto (caminhada) m/s': w, trote: trote0, 'trote m/s': +(c.velocidade * c.fatorVelocidade / 32).toFixed(2), chao: +c._fatorTerreno().toFixed(2) }); };
    await caso(sob === '1' ? 'bola de pelo' : 'sem sobrevivência'); const bt = [...document.querySelectorAll('button')].map((b) => b.id + ':' + b.textContent).filter((t) => /ZERAR|FASE/i.test(t));
    if (sob === '1') { const z = [...document.querySelectorAll('button')].filter((b) => /ZERAR/.test(b.textContent)); for (const b of z) { b.click(); } await caso('após ZERAR TRECHO'); }
    return { out, bt }; }, sob);
  console.table(r.out); console.log(r.bt.join(' | '), j.erros); await j.fechar(); }
process.exit(0);
