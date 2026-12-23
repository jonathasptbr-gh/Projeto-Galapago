// Acordada pelo golpe quase sem sono: foge por um traço e toca na tela (tiro pro destino do caminho); desmaia no meio da carga. O que sobra ao acordar?
import { abrir, save, n } from './apoio.mjs';
const sem = +(process.argv[2] ?? 7), fase = +(process.argv[3] ?? 2300);
const j = await abrir(sem, save(sem, { sono: .03 }, { dormindo: true }));
await j.passar(300);
const est = (r) => j.ev((r) => { const s = S(), c = __GALAPAGO__.corpo, e = EV.splice(0).filter((x) => /tiro|levou|rota|rosnado/.test(x)); return { r, t: +(__caca.t / 1000).toFixed(1), dorm: s.dormindo, apag: s.apagada, sono: s.sono, fome: s.fome, vida: s.vida, rota: c.emRota(), carga: c.carregando(), tiros: c.efeitos.length, av: aviso(), e: e.join(',') }; }, r);
console.log(await est('inicio'));
// golpe pelo botão de teste (FERIR): o mesmo acordarComDor
console.log('botões', await j.ev(() => [...document.querySelectorAll('button')].filter((b) => /FERIR|GOLPE/.test(b.textContent)).map((b) => b.id + ':' + b.textContent)));
await j.ev(() => { [...document.querySelectorAll('button')].find((b) => /FERIR/.test(b.textContent)).click(); });
console.log(await est('golpe'));
await j.traco(20, -260, 12, [150, 400]); console.log(await est('traço'));
await j.passar(fase - 700); await j.tap(40, 560); 
for (let k = 0; k < 8; k++) { await j.passar(200); console.log(await est('tap+' + (k * .2 + .2).toFixed(1))); }
await j.passar(20000, 33); console.log(await est('20 s apagada'));
await j.ev(() => { [...document.querySelectorAll('button')].find((b) => /FERIR/.test(b.textContent)).click(); });
for (let k = 0; k < 4; k++) { await j.passar(300); console.log(await est('acordou+' + (k * .3 + .3).toFixed(1))); }
console.log(j.erros); await j.fechar(); process.exit(0);
