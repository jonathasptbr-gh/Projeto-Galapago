// Cético SOMBRA-1: qualidade padrão, só traço por dedo; ida, meia-volta da câmera, volta. args: semente [separa = controle]
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const t0 = Date.now(), sem = +(process.argv[2] ?? 7), separa = process.argv[3] === 'separa';
const j = await abrir({ base: await servir(), semente: sem, largura: 360, altura: 640, pref: { 'galapago-camera-auto': '0' } });
await j.ev((separa) => {
  const g = __GALAPAGO__, gr = g.scene.getObjectByName('chunks'), L = g.scene.layers.constructor;
  window.saiu = new Set(); // chunks que deixaram a cena alguma vez
  gr.addEventListener('childremoved', (e) => saiu.add(e.child));
  const arr = () => g.scene.traverse((o) => { if (o.userData.gemeaPrepasse && o.parent && o.layers === o.parent.layers) { const n = new L(); n.mask = o.layers.mask; o.layers = n; } });
  if (separa) { arr(); gr.addEventListener('childadded', arr); }
  window.censo = () => {
    const r = { origem: g.janela.origem.join(), nuncaSaiu: [0, 0], voltou: [0, 0], troncosRuins: 0, caidas: [0, 0], arvoresPeladas: 0, maisPerto_m: null }, f = g.rig.focus; let m = 1e9;
    for (const c of gr.children) c.traverse((o) => { if (!o.isInstancedMesh || !o.name.startsWith('flora:')) return;
      const t = o.userData.tipo, ruim = !o.layers.test(g.rig.camera.layers);
      if (t === 'copa_caida') { r.caidas[0]++; if (ruim) r.caidas[1]++; }
      else if (t === 'copa') { const k = saiu.has(c) ? r.voltou : r.nuncaSaiu; k[0]++; if (ruim) { k[1]++; r.arvoresPeladas += o.count; const e = o.instanceMatrix.array, w = o.matrixWorld.elements; for (let i = 0; i < o.instanceMatrix.count; i++) { const d = Math.hypot(e[i*16+12] + w[12] - f.x, e[i*16+14] + w[14] - f.z); if (d < m) m = d; } } }
      else if (ruim) r.troncosRuins++; });
    if (m < 1e9) r.maisPerto_m = +m.toFixed(1); return r; };
}, separa);
const l = async (t) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', t, JSON.stringify(await j.ev(() => censo())));
const pos = () => j.ev(() => { const g = __GALAPAGO__; return [g.janela.origem[0] + g.corpo.pos.x / 32, g.janela.origem[1] + g.corpo.pos.y / 32].map((v) => +v.toFixed(1)).join(); });
console.log(separa ? 'CONTROLE' : 'JOGO', 'semente', sem, 'qualidade', await j.ev(() => __GALAPAGO__.otim?.recorteFloraTela + ' ' + (localStorage.getItem('galapago-qualidade') ?? 'padrão'))); await l('início ' + await pos());
let o = await j.ev(() => __GALAPAGO__.janela.origem.join()), tr = 0;
for (const fase of ['ida', 'volta']) {
  const trocas0 = tr; const lim = Date.now() + 62000;
  for (let k = 0; k < 26 && Date.now() < lim && tr - trocas0 < (fase === 'ida' ? 2 : 3); k++) {
    const x = 180 + [0, 60, -60][k % 3];
    await j.toque('touchStart', [[180, 430, 1]]);
    for (let i = 1; i <= 10; i++) { await j.toque('touchMove', [[180 + (x - 180) * i / 10, 430 - i * 34, 1]]); await j.passar(17, 17); }
    await j.toque('touchEnd', []);
    for (let i = 0; i < 4; i++) { await j.passar(600, 33); await new Promise((r) => setTimeout(r, 80)); }
    const n = await j.ev(() => __GALAPAGO__.janela.origem.join());
    if (n !== o) { o = n; tr++; await j.passar(2000, 33); await l(`${fase} troca ${tr} em ${await pos()}`); }
  }
  console.log(fase, 'terminou em', await pos());
  if (fase === 'ida') await j.ev(() => { __GALAPAGO__.rig.yaw += Math.PI; });
}
await l('fim'); console.log(j.erros); await j.fechar(); process.exit(0);
