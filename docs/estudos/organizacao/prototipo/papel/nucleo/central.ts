// O main MEIO migrado: corpo, fauna e agua já são sistemas; clima, câmera e janela ainda são `let` daqui.
import { criarAgua } from './agua.js'; import { criarCorpo } from './corpo.js'; import { criarFauna } from './fauna.js';
import { chamar, percorrer, type Medida } from './laco.js';
import type { Agua, AguaViva, Chao, Corpo, Fauna, Janela, Jogo, Linha, Quadro, QuadroDoLaco, Sistema } from './tipos.js';
type Monta = { [K in keyof Jogo]: Jogo[K] };
export function novaAgua(): AguaViva { return { agua: new Float32Array(64), nivel: 0, passo(dt) { for (let i = 0; i < 64; i++) this.agua[i] += (this.nivel - this.agua[i]) * dt; } }; }
export function montar(medida: Medida, relogio: () => number) {
  // --- ainda do central (o legado) ---
  let climaAgora = { chuva: 1e-7 }, yaw = 0, time = 0, vivaAgua = novaAgua();
  let janela: Janela = { origem: { x: 0, z: 0 }, mapa: { semente: 42 }, agua: vivaAgua };
  // --- a ponte: getter para o que não migrou, campo para o que migrou. Um objeto, sem alocar por leitura. ---
  const ja: { corpo?: Corpo; fauna?: Fauna; agua?: Agua } = {};
  const pronto = <T>(v: T | undefined, n: string): T => { if (!v) throw new Error(`${n} ainda não nasceu`); return v; };
  const chao: Chao = { altura: () => 0, fundura: (x, z) => janela.agua.agua[(x & 7) * 8 + (z & 7)] };
  const jogo: Monta = {
    get janela() { return janela; }, chao, get chuva() { return climaAgora.chuva; },
    get corpo() { return pronto(ja.corpo, 'corpo'); }, get fauna() { return pronto(ja.fauna, 'fauna'); }, get agua() { return pronto(ja.agua, 'agua'); },
  };
  const corpo = criarCorpo(jogo); ja.corpo = corpo.publico;
  const fauna = criarFauna(jogo); ja.fauna = fauna.publico;
  const agua = criarAgua(jogo, () => vivaAgua); ja.agua = agua.publico;
  const SISTEMAS: readonly Sistema<unknown>[] = [corpo, fauna, agua];
  const QUADRO: readonly Linha[] = [
    ['corpo', corpo.passo],
    ['vida', corpo.publicar, 'vida_eventos'], ['vida', fauna.passo, 'vida_micro'],
    ['agua', agua.passo, 'agua_passo'],
    ['camera', (q) => { yaw += q.real * 0.1; climaAgora = climaAgora.chuva > 5 ? { chuva: 0 } : climaAgora; }], // legado: linha que ainda é do central
  ];
  const passo = percorrer(QUADRO, medida, relogio), rebase = chamar(SISTEMAS, 'rebase'), troca = chamar(SISTEMAS, 'troca');
  chamar(SISTEMAS, 'aquecer')();
  const q: QuadroDoLaco = { real: 0, dt: 0, agora: 0, tempo: 0, jogo: 0, n: 0 };
  return {
    jogo,
    quadro(agora: number, real: number) { time += real; q.agora = agora; q.real = q.dt = real; q.tempo = time; q.n++; passo(q as Quadro); },
    trocar(dx: number, dz: number) { const de = janela; vivaAgua = novaAgua(); janela = { origem: { x: de.origem.x + dx, z: de.origem.z + dz }, mapa: de.mapa, agua: vivaAgua }; rebase(dx, dz); troca({ de, para: janela }); },
    legado: () => yaw,
  };
}
