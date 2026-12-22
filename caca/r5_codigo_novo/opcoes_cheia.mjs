// BEIRA DA CHEIA e SOMBRA DO JUNCO ligadas e desligadas no meio do jogo, com cheia, troca de janela, cratera e recarga.
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 300, altura: 420 });
const st = (n) => j.ev((n) => { const g = __GALAPAGO__, P = 32; let po = null, fx = [0, 0, 0]; g.scene.traverse((o) => { if (o.name === 'pocas_relevo') po = o; if (o.name === 'sombra-junco') { fx[0]++; if (o.visible) { fx[1]++; o.onBeforeRender(); fx[2] += o.geometry.drawRange.count; } } }); const c = po?.geometry.getAttribute('color'); let s = 0; if (c) for (let k = 0; k < c.count; k++) s += c.getW(k); return [n, document.getElementById('testeBeiraCheia').textContent, document.getElementById('testeJuncoCheia').textContent, 'sobe', g.agua?.sobeCheia?.toFixed(3), 'poças vis', po?.visible, 'tri', (po?.geometry.index?.count ?? 0) / 3, 'cobertura média', c ? (s / c.count).toFixed(2) : '-', 'faixas', fx.join('/'), 'pos', (g.corpo.pos.x / P + g.origem.x).toFixed(0), (g.corpo.pos.y / P + g.origem.y).toFixed(0)].join(' '); }, n).then((x) => console.log(x));
const foto = async (n) => { await j.ev(async () => { __caca.desenho = true; await __caca.passar(66, 33); }); await j.page.screenshot({ path: new URL('.', import.meta.url).pathname + n + '.png', timeout: 90000 }); await j.ev(() => { __caca.desenho = false; }); };
const cl = (id) => j.ev((id) => document.getElementById(id).click(), id);
await j.passar(300); console.log(await j.ev(() => [...document.querySelectorAll('button')].filter((b) => /TEMPESTADE|CHUVA|BEIRA DO LAGO/.test(b.textContent)).map((b) => b.id + ':' + b.textContent).join(' | ')));
await cl('testeLagoArvores'); await j.passar(1000); await st('seco');
await cl('testeBeiraCheia'); await cl('testeJuncoCheia'); await j.passar(1000); await st('seco, ligadas');
await j.ev(() => { const g = __GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 12, hora: 11 }); g.simularChuva(1, 100); g.clima.forcar('ensolarado'); }); await j.passar(1500, 33); await st('cheia'); await foto('on');
await cl('testeBeiraCheia'); await cl('testeJuncoCheia'); await j.passar(1500, 33); await st('desligadas na cheia'); await foto('off');
await cl('testeBeiraCheia'); await cl('testeJuncoCheia'); await j.passar(1500, 33); await st('religadas na cheia');
await j.ev(() => { const g = __GALAPAGO__; const p = g.corpo.pos; g.editarRelevo('cratera'); }); await j.passar(1500, 33); await st('cratera'); await foto('cratera');
await j.ev(() => { const g = __GALAPAGO__; g.corpo.pos = { x: g.corpo.pos.x + 20 * 32, y: g.corpo.pos.y }; }); await j.passar(1500, 33); await new Promise((r) => setTimeout(r, 2500)); await j.passar(2500, 33); await st('outra janela'); await foto('janela');
await j.recarregar(); await j.passar(1000); await st('recarga'); console.log(j.erros.slice(0, 6)); await j.fechar(); process.exit(0);
