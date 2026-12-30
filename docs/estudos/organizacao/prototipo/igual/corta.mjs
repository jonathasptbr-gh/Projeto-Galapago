// Passo 1 de verdade: o quadroDoLoop do main.ts vira lista de momentos SEM mover estado (tudo ainda do main).
import { readFileSync, writeFileSync } from 'node:fs';
const [de, para] = process.argv.slice(2);
let s = readFileSync(de, 'utf8');
const ini = s.indexOf('function quadroDoLoop(now: number): void {');
const A = '  desempenho.marca(F.entrada);\n  acc += dtSim;';
const Z = '  const fpsReal = metrica.fps;\n  const duracaoJanelaMs';
const iA = s.indexOf(A, ini), iZ = s.indexOf(Z, iA);
let meio = s.slice(iA + '  desempenho.marca(F.entrada);\n'.length, iZ);
// Os dois que ficam no laço: render e o fechamento.
const iR = meio.indexOf('  pipeline.render(scene, rig.camera);\n  desempenho.marca(F.render);');
const fim = meio.slice(iR); meio = meio.slice(0, iR);
// As marcas de dentro do `if (tempo && clima && ceu)` (ceu, superficie) ficam no pedaço: 1 momento com marca própria.
const linhas = meio.split('\n'); const momentos = []; let buf = [];
for (const l of linhas) {
  const m = /^  desempenho\.marca\(F\.(\w+)\);$/.exec(l);
  if (m) { momentos.push([m[1], buf.join('\n')]); buf = []; } else buf.push(l);
}
if (buf.join('').trim()) throw new Error('sobra: ' + buf.join('\n').slice(0, 200));
// Locais do laço que cruzam momentos.
const cruzam = { custouDescarte: 'number', custouRefeitos: 'number', eventosCorpo: 'string[]', batidaArvore: "Corpo['esbarraoEm'] | null", etQuadro: "ReturnType<Tempo['estado']> | null" };
let corpo = momentos.map(([f, b]) => {
  for (const v of Object.keys(cruzam)) b = b.replace(new RegExp(`^  (const|let) ${v}\\b[^=\\n]*=`, 'm'), `  ${v} =`);
  return `    ['${f}', () => {\n  if (!mundo || !corpo || !world) return;\n${b.replace(/\bdtSim\b/g, 'q.sim').replace(/\bdtJogo\b(?!:)/g, 'q.jogo').replace(/\bdtReal\b/g, 'q.real').replace(/\bdt\b(?!:)/g, 'q.dt').replace(/\bpausa\b(?!:)/g, 'q.pausa')}\n    }],`;
}).join('\n');
// abreviações de propriedade que a troca de nome quebrou
corpo = corpo.replace(/\{ q\.dt, q\.pausa,/g, '{ dt: q.dt, pausa: q.pausa,');
const decl = Object.entries(cruzam).map(([v, t]) => `  let ${v}: ${t} = ${t === 'number' ? 0 : t === 'string[]' ? '[]' : 'null'};`).join('\n');
const fab = `interface Quadro { real: number; dt: number; sim: number; jogo: number; pausa: boolean }
const q: Quadro = { real: 0, dt: 0, sim: 0, jogo: 0, pausa: false };
/** O quadro de hoje, na ordem de hoje, um momento por linha; o estado ainda é do central. */
function quadroDeHoje(): readonly (readonly [NomeFase, () => void])[] {
${decl}
  return [
${corpo}
  ];
}
const QUADRO = quadroDeHoje();
const FASE_DA_LINHA = QUADRO.map(([f]) => F[f]), PASSO_DA_LINHA = QUADRO.map(([, p]) => p);

`;
const novo = `  desempenho.marca(F.entrada);
  q.real = dtReal; q.dt = dt; q.sim = dtSim; q.jogo = dtJogo; q.pausa = pausa;
  for (let i = 0; i < PASSO_DA_LINHA.length; i++) {
    PASSO_DA_LINHA[i]();
    desempenho.marca(FASE_DA_LINHA[i]);
  }
${fim}`;
const doc = s.lastIndexOf('/** Um quadro inteiro do jogo', ini);
s = s.slice(0, doc) + fab + s.slice(doc, iA) + novo + s.slice(iZ);
s = s.replace(/import \{([^}]*\bF\b[^}]*)\} from '\.\/registro_desempenho';/, (m) => m.includes('NomeFase') ? m : m.replace(/,?\s*\} from/, ', type NomeFase } from'));
writeFileSync(para, s); console.log(momentos.length, 'momentos:', momentos.map(([f, b]) => `${f}(${b.split('\n').length})`).join(' '));
