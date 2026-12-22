// Fogo no herbívoro (natural do jogo: um tiro): ele foge 4 s e some; e a manada e os filhotes? O que está na tela no quadro em que somem, e quando voltam.
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(1000);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = [];
  // as malhas: a manada são 3 cápsulas com o mesmo material 0x806a4e; os corpos em Group com CapsuleGeometry
  const acha = () => { const m = { manada: [], cria: [], corpo: {} }; for (const o of g.scene.children) { if (o.isMesh && o.material?.color?.getHex?.() === 0x806a4e) m.manada.push(o); if (o.isMesh && o.material?.color?.getHex?.() === 0xb49a78) m.cria.push(o); if (o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x8b7355) m.corpo.herbivoro = o; if (o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x4a3a30) m.corpo.carnivoro = o; } return m; };
  for (const [esp, bt] of [['herbivoro', 'chamarHerbivoro'], ['carnivoro', 'chamarCarnivoro']]) {
    F.clic(bt); c.quadro(33); c.quadro(33);
    const b = F.c[esp], M = acha(); if (!b) { out.push(esp + ': não nasceu'); continue; }
    if (esp === 'herbivoro') b.cria = true;
    b.ignoraT = 99; for (let k = 0; k < 10; k++) c.quadro(33);
    // o tiro de fogo: marca e atira de verdade
    const naTela = (o) => o.visible && F.tela(o.position.x, o.position.y, o.position.z);
    const conta = () => ({ bicho: +naTela(M.corpo[esp]), manada: esp === 'herbivoro' ? M.manada.filter(naTela).length : 0, filhotes: esp === 'herbivoro' ? M.cria.filter(naTela).length : 0 });
    const botao = document.getElementById('habFogo'); 
    g.corpo.marcar(esp === 'carnivoro' ? 'reativo:1' : 'reativo:2'); g.corpo.tiroComElemento = true;
    g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
    let t = 0, fugiu = null, antes = conta();
    for (let k = 0; k < 30 * 12; k++) { c.quadro(33.3); t += 0.0333; if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0));
      if (b.estado === 'fugir' && fugiu === null) { fugiu = { t, x: b.x, z: b.z }; b.ignoraT = 99; }
      if (b.estado === 'ausente') { const p = F.pos(); out.push(`${esp}: começou a fugir a ${fugiu ? Math.hypot(fugiu.x - p.x, fugiu.z - p.z).toFixed(1) : '?'} m dela; no quadro em que some está a ${Math.hypot(b.x - p.x, b.z - p.z).toFixed(1)} m; na tela no quadro anterior ${JSON.stringify(antes)}, neste ${JSON.stringify(conta())}`); break; }
      antes = conta(); }
    if (b.estado !== 'ausente') { out.push(esp + ' não sumiu: ' + b.estado + ' vida ' + b.vida); continue; }
    // a volta: 60 s depois, com ela parada ali
    b.t = 57; for (let k = 0; k < 30 * 4; k++) { const a = conta(); c.quadro(33.3); if (b.estado !== 'ausente') { const p = F.pos(); c.quadro(33.3); out.push(`${esp}: voltou a ${Math.hypot(b.x - p.x, b.z - p.z).toFixed(1)} m dela; na tela antes ${JSON.stringify(a)}, no quadro da volta ${JSON.stringify(conta())}`); break; } }
  }
  return out;
});
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
