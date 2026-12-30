// PAPEL: roda (vite-node) a regra real da microfauna: a fila de abalos esvaziada pela dona ou no fim do quadro.
import { Microfauna, DEFS_MICRO, type MundoMicro, type JogadorMicro, type ContextoMicro } from '@web/sim/microfauna';
import type { Abalo } from '@web/sim/abalo';
const m: MundoMicro = { prof: () => 0, bioma: () => 'planicie', junco: () => null, altura: () => 0 };
const j: JogadorMicro = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true } as JogadorMicro;
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };
const FIX = 1 / 60;
const novo = () => { const s = new Microfauna(42, DEFS_MICRO); for (let i = 0; i < 240; i++) s.passo(FIX, j, ctx, m, null); return s; };
const fugindo = (s: Microfauna) => [...s.bichos.values()].filter((b) => b.estado !== 'livre').length;
const foto = (s: Microfauna) => JSON.stringify([...s.bichos.values()]);
function cratera(regra: 'hoje' | 'fim_do_quadro'): string {
  const s = novo(), antes = fugindo(s); let abalos: Abalo[] = []; let reagiu = 0;
  for (let q = 0; q < 5; q++) {
    s.passo(FIX, j, ctx, m, null, { abalos });         // passoDaMicro
    if (regra === 'hoje') abalos = [];                 // main 1893 e a v2: a dona esvazia depois do cenário, o último leitor
    if (q === 1) abalos.push({ tipo: 'cratera', x: 1, z: 1 }); // main 4341 → 3003
    if (regra === 'fim_do_quadro') abalos = [];             // a v1: "o laço esvazia no fim do quadro"
    reagiu = Math.max(reagiu, fugindo(s) - antes);
  }
  return `${regra}: ${s.bichos.size} bichos, ${reagiu} reagem à cratera`;
}
console.log(cratera('hoje')); console.log(cratera('fim_do_quadro'));
{ const s = novo(); const a = foto(s); const b = [...s.bichos.values()].find((x) => x.esp === 'rato' || x.esp === 'passaro')!;
  const comeu = s.passo(0, { ...j, x: b.x, z: b.z }, ctx, m, { x: b.x, z: b.z }, { abalos: [{ tipo: 'bote', x: b.x, z: b.z }] });
  console.log('passo(0) com o pouso do quadro (por que a pausa, se voltar, não é dt 0): comeu', comeu.map((c) => c.esp), '| estado mudou:', a !== foto(s)); }
