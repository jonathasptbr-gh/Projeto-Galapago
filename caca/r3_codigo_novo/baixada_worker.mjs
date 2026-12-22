// LAGOA SEM ÁGUA NO AR ligada: a janela que o jogo monta (Worker) depois do teleporte, para conferir com Node.
import { jogo } from '../r2_fauna/apoio.mjs';
import { writeFileSync } from 'node:fs';
const s = Number(process.argv[2] ?? 12), on = process.argv[3] ?? '1';
const j = await jogo({ semente: s, pref: { 'galapago-teste-baixada-encaixada-b60': on, 'galapago-sobrevivencia': '0' }, largura: 160, altura: 240 });
const dump = () => j.ev(() => { const m = __GALAPAGO__.janela; const r = m.relevo; const o = {}; for (const [k, v] of Object.entries(r)) o[k] = ArrayBuffer.isView(v) || Array.isArray(v) ? Array.from(v).slice(0, 200000) : v; return { origem: m.origem, relevo: o, celulas: m.celulas.map((l) => (typeof l === 'string' ? l : l.join(''))), botao: document.getElementById('testeBaixada').textContent }; });
const a = await dump();
console.log(a.botao, a.origem, Object.keys(a.relevo));
const rot = await j.ev(() => { F.clic('testeLagoaNoAr'); return document.getElementById('testeLagoaNoAr').textContent; });
console.log(rot, await j.ev(() => F.pos()));
for (let k = 0; k < 40; k++) await j.passar(500, 50);
const b = await dump(); console.log(b.origem);
writeFileSync(new URL(`./baixada_${s}_${on}.json`, import.meta.url), JSON.stringify([a, b]));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
