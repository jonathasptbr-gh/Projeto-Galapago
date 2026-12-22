import { abrir } from '../jogo.mjs';
import { servir } from '../janela/servidor.mjs';
// Bancada do cético: tudo por dedo; quadros com 'real' ms de espera para o Worker acompanhar.
export async function comecar(o) {
  const j = await abrir({ base: await servir(), largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1' }, ...o });
  await j.ev(() => {
    const g = window.__GALAPAGO__, c = window.__caca, k = window.__k = { ev: [], q: 0 };
    const d0 = g.corpo.drenarEventos.bind(g.corpo);
    g.corpo.drenarEventos = () => { const e = d0(); for (const x of e) k.ev.push([k.q, x]); return e; };
    g.scene.traverse((o) => { if (o.material?.color?.getHex?.() === 0xff3b30 && o.renderOrder === 6) k.anel = o; });
    const V = g.rig.camera.position.clone();
    k.tela = (x, z, y = g.rig.focus.y - 0.5) => { const v = V.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) * 180, (1 - v.y) * 320]; };
    k.eu = () => ({ x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 });
    k.bicho = (id) => { const a = g.alvos.find((a) => a.id === id); return a && a.dados?.alvoVisivel?.() !== false ? { x: g.origem.x + a.pos.x / 32, z: g.origem.y + a.pos.y / 32 } : null; };
    k.st = () => ({ q: k.q, o: [g.origem.x, g.origem.y], eu: k.eu(), rota: g.corpo.emRota(), marca: g.corpo.marcaId, anel: k.anel?.visible ? { x: k.anel.position.x, z: k.anel.position.z, tela: k.tela(k.anel.position.x, k.anel.position.z).map(Math.round) } : null });
    k.andar = async (n, real = 3, para) => { const s = []; for (let i = 0; i < n; i++) { k.q++; c.quadro(1000 / 60); s.push(k.st()); if (real) await new Promise((r) => setTimeout(r, real)); if (para && para(s.at(-1))) break; } return s; };
    // vira a câmera para (x,z) ficar à frente (para cima na tela)
    k.virar = (x, z) => { const e = k.eu(), q = Math.atan2(z - e.z, x - e.x);
      for (let i = 0; i < 4; i++) { const f = () => Math.atan2(g.rig.focus.z - g.rig.camera.position.z, g.rig.focus.x - g.rig.camera.position.x);
        const w = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const antes = w(q - f()); g.rig.yaw += antes; g.rig.update?.(0.0001); c.quadro(1); if (Math.abs(w(q - f())) > Math.abs(antes)) { g.rig.yaw -= 2 * antes; c.quadro(1); } } return k.tela(x, z); };
    k.por = (x, z) => { g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; };
  });
  j.andar = (n, real) => j.ev(([n, r]) => window.__k.andar(n, r), [n, real ?? 3]);
  // arrasta de (x,y) por dy px para cima; não solta
  j.arrastar = async (x, y, dy, n = 6) => { await j.toque('touchStart', [[x, y, 1]]); for (let i = 1; i <= n; i++) { await j.toque('touchMove', [[x, y - dy * i / n, 1]]); await j.andar(1); } };
  j.soltar = () => j.toque('touchEnd', []);
  j.tocar = async (x, y) => { await j.toque('touchStart', [[x, y, 1]]); await j.andar(2); await j.soltar(); };
  return j;
}
