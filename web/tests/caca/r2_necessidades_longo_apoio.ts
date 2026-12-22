// Harness: a sobrevivencia.ts de verdade em Node, com DOM de mentira, Tempo e Clima de verdade.
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import { Tempo, segundosDoJogoNovo } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
export class El {
  hidden = false; textContent = ''; className = ''; disabled = false; dataset: Record<string, string> = {}; filhos: El[] = []; ouv: Record<string, () => void> = {};
  style: any = new Proxy({ setProperty() {} } as any, { get: (t, k) => t[k] ?? '', set: (t, k, v) => { t[k] = v; return true; } });
  classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
  querySelector() { return new El(); }
  addEventListener(e: string, f: () => void) { this.ouv[e] = f; }
  append(...f: El[]) { this.filhos.push(...f); }
  insertAdjacentHTML() {}
  replaceChildren(...f: El[]) { this.filhos = f; }
  click() { this.ouv.click?.(); }
}
export const els = new Map<string, El>();
export const ls = new Map<string, string>([['galapago-sobrevivencia', '1']]);
export const loc = { href: 'http://x/?semente=42', search: '', replace(u: string) { loc.trocas.push(u); }, trocas: [] as string[] };
const g = globalThis as any;
g.document = { getElementById: (id: string) => { let e = els.get(id); if (!e) els.set(id, (e = new El())); return e; }, createElement: () => new El(), addEventListener() {}, body: new El() };
g.localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
g.location = loc;
const { criarSobrevivencia } = await import('../../src/sobrevivencia');
export interface Mundo { rota: { x: number; z: number } | null; pos: { x: number; z: number }; copa: number; agua: boolean; comida: { x: number; z: number; especie: string; inalcancavel?: boolean }[]; abrigo: { x: number; z: number } | null; vel: number; lugarC: number; sprint: boolean }
export function vida(o: { segundos?: number; mundo?: Partial<Mundo> } = {}) {
  const m: Mundo = { rota: null, pos: { x: 0, z: 0 }, copa: 0, agua: false, comida: [], abrigo: null, vel: 2, lugarC: 0, sprint: false, ...o.mundo };
  const tempo = new Tempo(calendario as never, { segundos: o.segundos ?? segundosDoJogoNovo(calendario as never) });
  const clima = new Clima(climaJson as never);
  let ca = clima.atualizar(tempo.estado());
  const s = criarSobrevivencia({
    sPorDia: calendario.escala.segundos_reais_por_dia, antesDoRecomeco() {},
    procurarComida: (alc, _alto, aceita, em) => {
      const p = em ?? m.pos; let b: any = null, bd = em ? 0.08 : alc;
      for (const c of m.comida) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d <= bd && (!aceita || aceita(c.especie))) { bd = d; b = c; } }
      return b && { ...b, comer() { m.comida.splice(m.comida.indexOf(b), 1); } };
    },
    comidaMarcada: () => null, posicao: () => m.pos, procurarAbrigo: () => m.abrigo,
    irPara: (x, z) => { m.rota = { x, z }; return true; }, cancelarRota() { m.rota = null; }, emRota: () => !!m.rota,
    naBeira: () => m.agua, noSeco: () => !m.agua, aoDesligar() {},
    ambiente: () => ({ arC: ca.temperatura, lugarC: m.lugarC, chuva: ca.chuva, copa: m.copa, aguaProf: 0, toca: false, luzSolar: tempo.estado().luzSolar }),
  });
  const passo = (dt = 1 / 20, agir = true): any => {
    const pausa = s.pausado();
    let anda = false;
    if (!pausa && m.rota) { const d = Math.hypot(m.rota.x - m.pos.x, m.rota.z - m.pos.z), k = m.vel * dt; anda = true; if (d <= k) { m.pos = { ...m.rota }; m.rota = null; } else m.pos = { x: m.pos.x + (m.rota.x - m.pos.x) / d * k, z: m.pos.z + (m.rota.z - m.pos.z) / d * k }; }
    s.quadro(dt, anda ? (m.sprint ? 'sprint' : 'andando') : 'parado');
    if (!pausa) { tempo.avancar(dt); ca = clima.atualizar(tempo.estado()); }
    if (agir && s.pausado()) { const e = s.estado() as any; if (e.relatorio) abertos.push(tempo.estado().hora); }
    if (agir && s.pausado()) els.get('relatorioOpcoes')!.filhos[0]?.click();
  };
  return { s, m, tempo, passo, clima: () => ca, est: () => s.estado() as any };
}
export const abertos: number[] = [];
export const DIA = 86400;
export const instante = (dia: number, hora: number) => dia * DIA + hora * 3600;
