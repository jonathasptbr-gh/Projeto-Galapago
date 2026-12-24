/**
 * AU1 — o som do jogo: lê o estado (o `main` entrega um retrato curto por
 * quadro), decide com `sim/som.ts` e manda o `MotorSom` tocar.
 *
 * Criatura: passos por terreno, comer, beber, respiração cansada, ganido de
 * dor, o sono, a queda na água e o vento do pulo. Ambiente: vento, chuva,
 * trovão, água de queda rápida, os bichos que há em volta
 * (`sim/som_ambiente`) e o fogo.
 * Sem música e sem os sons do caçador e da interface (por enquanto).
 */
import defsJson from '../../../dados/audio.json';
import { gravarPreferencia, lerPreferencia } from '../armazenamento';
import {
  BatidaPassada, caiuNaAgua, ANDANDO_NO_TESTE, compassoDoTeste, contatoNosEventos, Dor, EstadoSom, escolherPasso, Folego,
  ganhoPorDistancia, gravarPrefsSom, lerPrefsSom, mordidasNovas, Passada,
  SEQUENCIA_TESTE, Trovao, VentoDoPulo,
  type ChaoSom, type Distancia, type ItemTeste, type PontoPerto, type PrefsSom, type TipoPasso,
} from '../sim/som';
import { AmbienteDaArea, SALTO_M, type AguaEm, type BichoQueSoa } from '../sim/som_ambiente';
import type { SoproDoBote } from '../sim/sopro';
import { MotorSom, type Ponto3 } from './motor_som';

export const DEFS_SOM = defsJson;
type DefPasso = (typeof defsJson.passos.tipos)['grama'];
/** SM1: o som de antes de um item trocado (só no teste): golpe com `cortes` ou laço; sem arquivo, o coaxo sintetizado. */
type DefAntigo = { arquivo: string; taxa: number } & Partial<Pick<DefPasso, 'cortes' | 'golpe' | 'corte_hz' | 'ganhos'>>;
export const SONS_ANTIGOS = defsJson.antigos as Partial<Record<ItemTeste, DefAntigo>>;

/** O que a sobrevivência conta ao som (`Sobrevivencia.sinaisSom`). */
export interface SinaisSom {
  bebendo: boolean;
  dormindo: boolean;
  /** Mordidas desde o começo (frutos, grama, presa, microfauna). */
  mordidas: number;
  vida: number;
  sono: number;
}

export interface EntradaSom {
  dt: number;
  camera: { pos: Ponto3; frente: Ponto3; cima: Ponto3 };
  criatura: Ponto3;
  /** Porte da criatura (escala do modelo; 1 = adulta de referência). */
  escala: number;
  correndo: boolean;
  /**
   * AU1b: o clipe de marcha e a fase (0..1) do ciclo dele (`WolfActor.faseMarcha`);
   * o passo sai nas `batidas` da passada. Ausente: o passo pela distância andada.
   */
  passada?: { clipe: string; fase: number } | null;
  /** Relatório aberto: o corpo parou. */
  pausa: boolean;
  /** O chão sob a criatura (só lido quando sai um passo). */
  chao: () => ChaoSom | null;
  eventos: readonly string[];
  /** `null` com a sobrevivência desligada. */
  sinais: SinaisSom | null;
  luzSolar: number;
  vento: number;
  chuva: number;
  neve: number;
  /** O sopro do pulo no ar (`sim/sopro`), ou nada. */
  sopro: Readonly<SoproDoBote> | null;
  /** O brilho (0..1) do relâmpago. */
  clarao: number;
  aguaEm: (x: number, z: number) => number;
  /** R30: a água num ponto (velocidade e água branca), ou `null` no seco. */
  aguaSom: AguaEm;
  /** R30: os bichos em volta. */
  bichos: () => Iterable<BichoQueSoa>;
  fogoPerto: (x: number, z: number, raio: number) => (PontoPerto & { n: number }) | null;
}

/** Todos os arquivos, na ordem de carga (os pequenos e os da criatura antes). */
export const ARQUIVOS_SOM: readonly string[] = [
  'passo_grama', 'passo_pedra', 'passo_folhas', 'passo_neve', 'passo_agua', 'comer', 'gole', 'respiracao', 'ganido',
  'passo_terra', 'ofego', 'mergulho', 'vento_pulo', 'vento', 'passaros', 'insetos', 'sapo', 'rio', 'chuva', 'trovao', 'fogo',
];
/** SM1: os de antes, só para comparar no TESTAR SONS; baixam quando a lista abre. */
export const ARQUIVOS_ANTIGOS: readonly string[] = [
  'vento_antigo', 'rio_antigo', 'fogo_antigo', 'passo_folhas_antigo', 'passo_agua_antigo', 'gole_antigo',
];

/** Quanto (s) um laço toca na sequência e sozinho, e quanto o teste espera um som que ainda baixa. */
const LACO_NA_FILA_S = 1.8, LACO_SOZINHO_S = 6, ESPERA_SOM_S = 8;

/** Um som do teste: um laço (a camada e o volume) ou um golpe (o `n`-ésimo do compasso). */
type SomDoTeste = { arquivo: string; golpe: (n: number) => void } | { arquivo: string; camada: string; volume: number; taxa: number; corte?: number };

export class SomJogo {
  readonly motor = new MotorSom();
  readonly estado: EstadoSom;
  private readonly passada = new Passada(DEFS_SOM.passos.metros_por_passo);
  private readonly batida = new BatidaPassada();
  private contatoS = 0;
  /** Contadores (o registro e os testes leem). */
  passos = 0;
  rocares = 0;
  private readonly folego = new Folego(DEFS_SOM.criatura.respiracao);
  private readonly dor = new Dor(DEFS_SOM.criatura.ganido.queda_vida, DEFS_SOM.criatura.ganido.pausa_s);
  private readonly dist: Distancia = DEFS_SOM.distancia;
  private ultimo: Ponto3 | null = null;
  /** Onde soam a água e o fogo: um objeto fixo por camada (o motor guarda a referência). */
  private readonly posAgua: Ponto3 = { x: 0, y: 0, z: 0 };
  private readonly posFogo: Ponto3 = { x: 0, y: 0, z: 0 };
  private readonly posAves: Ponto3 = { x: 0, y: 0, z: 0 };
  private readonly posGrilos: Ponto3 = { x: 0, y: 0, z: 0 };
  /** R30: o ambiente que segue o lugar. */
  readonly area = new AmbienteDaArea(DEFS_SOM.area, DEFS_SOM.ambiente, DEFS_SOM.distancia);
  private mordidas: number | null = null;
  private goleS = 0;
  private buscaS = 0;
  private fogo: (PontoPerto & { n: number }) | null = null;
  private sementeGolpe = 1;
  private readonly ventoDoPulo = new VentoDoPulo(DEFS_SOM.criatura.vento_pulo.forca_cheia, DEFS_SOM.criatura.vento_pulo.metros_cheio, DEFS_SOM.criatura.vento_pulo.piso);
  private readonly trovao = new Trovao(DEFS_SOM.ambiente.trovao.atraso_s, DEFS_SOM.ambiente.trovao.volume_longe);
  private teste: { itens: readonly ItemTeste[]; antigo: boolean; i: number; t: number; tocou: number; espera: number; fim?: (tocou: boolean) => void } | null = null;
  /** O teste anda no relógio real (o `dt` do jogo é preso em 0,1 s). */
  private testeMs = 0;
  /** Último passo tocado (o teste e o registro leem). */
  ultimoPasso: TipoPasso | null = null;
  /** Custo do `quadro` (ms): soma e quadros, para a média. */
  custoMs = 0;
  quadros = 0;

  constructor(ler: (k: string) => string | null = lerPreferencia, private readonly gravar: (k: string, v: string) => unknown = gravarPreferencia) {
    this.estado = new EstadoSom(lerPrefsSom(ler, DEFS_SOM.padrao));
    const a = DEFS_SOM.ambiente, c = DEFS_SOM.criatura;
    this.motor.camada('vento', a.vento.arquivo, false);
    this.motor.camada('chuva', a.chuva.arquivo, false);
    this.motor.camada('agua', a.agua.arquivo, true, 1, 16000);
    this.motor.camada('aves', a.passaros.arquivo, true);
    this.motor.camada('aves2', a.passaros.arquivo, true, DEFS_SOM.area.bichos.segundo.taxa);
    this.motor.camada('grilos', a.insetos.arquivo, true);
    this.motor.camada('fogo', a.fogo.arquivo, true);
    this.motor.camada('respiracao', c.respiracao.arquivo, true, c.respiracao.taxa);
    this.motor.camada('dormir', c.dormir.arquivo, true, c.dormir.taxa, c.dormir.corte_hz);
    // Os laços de antes: as camadas só montam quando o teste as pede.
    for (const [item, d] of Object.entries(SONS_ANTIGOS)) {
      if (!d.cortes && d.arquivo) this.motor.camada(`antigo:${item}`, d.arquivo, item !== 'vento', d.taxa, 16000);
    }
  }

  /** Baixa os sons aos poucos (chamar depois da primeira imagem). */
  carregar(): Promise<void> {
    return this.motor.carregar(ARQUIVOS_SOM);
  }

  /** Baixa os sons de antes (quem abre a lista do TESTAR SONS). */
  carregarAntigos(): Promise<void> {
    return this.motor.carregar(ARQUIVOS_ANTIGOS);
  }

  /** Primeiro toque/tecla: o navegador deixa o som sair. */
  destravar(): void {
    this.estado.toque();
    if (this.estado.prefs.ligado) this.motor.destravar();
    this.motor.setGeral(this.estado.ganhoGeral);
  }

  definir(p: Partial<PrefsSom>): void {
    this.estado.prefs = { ...this.estado.prefs, ...p };
    gravarPrefsSom(this.estado.prefs, this.gravar);
    if (this.estado.audivel) this.motor.destravar();
    this.motor.setGeral(this.estado.ganhoGeral);
  }

  /** ⚙ › TELEPORTE › TESTAR SONS: um som (o de agora ou o `antigo`) ou, sem `item`, todos em sequência. `fim` diz se tocou (ou se o arquivo não veio). */
  testar(item?: ItemTeste, antigo = false, fim?: (tocou: boolean) => void): void {
    this.acabarTeste(true);
    this.destravar();
    this.motor.calarGolpes();
    this.teste = { itens: item ? [item] : SEQUENCIA_TESTE, antigo, i: 0, t: 0, tocou: -1, espera: 0, fim };
    this.testeMs = performance.now();
  }

  /** O teste acaba com as camadas caladas: as `antigo:*` não são do jogo, e só o teste mexe nelas. */
  private acabarTeste(tocou: boolean): void {
    const t = this.teste;
    if (!t) return;
    this.teste = null;
    this.motor.calarCamadas();
    t.fim?.(tocou);
  }

  get testando(): ItemTeste | null {
    return this.teste ? this.teste.itens[this.teste.i] ?? null : null;
  }

  private rnd(): number {
    const x = Math.sin(++this.sementeGolpe * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  /** Um dos cortes do arquivo, no ganho dele, com a taxa variando `varia` para cada lado. */
  private golpe(d: { arquivo: string; cortes?: readonly number[]; ganhos?: readonly number[]; golpe?: number; taxa?: number; corte_hz?: number; ataque_s?: number }, pos: Ponto3, volume: number, varia: number): void {
    const cortes = d.cortes ?? [0], i = Math.floor(this.rnd() * cortes.length);
    this.motor.tocar({
      arquivo: d.arquivo, inicio: cortes[i] ?? 0, dur: d.golpe ?? 1, volume: volume * (d.ganhos?.[i] ?? 1),
      taxa: (d.taxa ?? 1) * (1 - varia + 2 * varia * this.rnd()), corteHz: d.corte_hz, ataqueS: d.ataque_s, pos,
    });
  }

  private passo(tipo: TipoPasso, pos: Ponto3, volume: number): void {
    this.golpe(DEFS_SOM.passos.tipos[tipo], pos, volume, 0.06);
    this.ultimoPasso = tipo;
    this.passos++;
  }

  /** AU1b: o roçar leve de mato (o som de folhas, lento e abafado). */
  private rocar(pos: Ponto3, volume: number): void {
    this.golpe(DEFS_SOM.passos.rocar, pos, volume, 0.08);
    this.rocares++;
  }

  private comer(pos: Ponto3, volume: number): void {
    this.golpe(DEFS_SOM.criatura.comer, pos, DEFS_SOM.criatura.comer.volume * volume, 0.05);
  }

  private gole(pos: Ponto3, volume: number): void {
    this.golpe(DEFS_SOM.criatura.beber, pos, DEFS_SOM.criatura.beber.volume * volume, 0.08);
  }

  private ganido(pos: Ponto3): void {
    this.motor.tocar({ arquivo: DEFS_SOM.criatura.ganido.arquivo, inicio: 0, dur: 2, volume: DEFS_SOM.criatura.ganido.volume, taxa: 1.05, pos });
  }

  private coaxo(pos: Ponto3, volume: number): void {
    this.golpe(DEFS_SOM.ambiente.sapos, pos, volume, 0.1);
  }

  /** A queda na água, ao fim de um pulo. */
  private mergulho(pos: Ponto3): void {
    this.golpe(DEFS_SOM.criatura.mergulho, pos, DEFS_SOM.criatura.mergulho.volume, 0.08);
  }

  /** O vento do pulo, com a força dele (0..1). */
  private soprar(pos: Ponto3, forca: number): void {
    const v = DEFS_SOM.criatura.vento_pulo;
    this.golpe(v, pos, v.volume * forca, 0.05);
  }

  /** O trovão vem de todo lado: sem posição. */
  private trovejar(volume: number): void {
    const v = DEFS_SOM.ambiente.trovao;
    this.motor.tocar({ arquivo: v.arquivo, inicio: 0, dur: v.golpe, volume: v.volume * volume });
  }

  quadro(e: EntradaSom): void {
    const t0 = performance.now();
    this.motor.setGeral(this.estado.ganhoGeral);
    if (!this.estado.audivel) {
      this.acabarTeste(true);
      this.trovao.esquecer();
      this.ultimo = null;
      // Ao religar, a água é procurada de novo: ela pode ter ido longe calada.
      this.buscaS = 0;
      this.motor.quadro(e.dt);
      return;
    }
    this.motor.setOuvinte(e.camera.pos, e.camera.frente, e.camera.cima);
    if (this.teste) this.quadroTeste(e);
    else this.quadroJogo(e);
    this.motor.quadro(e.dt);
    this.custoMs += performance.now() - t0;
    this.quadros++;
  }

  private quadroJogo(e: EntradaSom): void {
    const A = DEFS_SOM.ambiente, C = DEFS_SOM.criatura, P = DEFS_SOM.passos, R = P.rocar;
    const cri = e.criatura;
    // --- passos: na fase da passada (as batidas do clipe de marcha); animal
    // sem clipe, pela distância andada. Um salto grande (teleporte, troca de
    // janela) não conta.
    const d = this.ultimo ? Math.hypot(cri.x - this.ultimo.x, cri.z - this.ultimo.z) : 0;
    if (this.ultimo) {
      this.ultimo.x = cri.x;
      this.ultimo.y = cri.y;
      this.ultimo.z = cri.z;
    } else this.ultimo = { x: cri.x, y: cri.y, z: cri.z };
    let bate = false;
    if (d > 3 || e.pausa) {
      this.passada.zerar();
      this.batida.zerar();
    } else if (e.passada !== undefined) {
      bate = this.batida.quadro(e.passada?.clipe ?? null, e.passada?.fase ?? 0, P.batidas);
    } else bate = this.passada.andar(d, e.escala);
    if (bate) {
      const chao = e.chao();
      // Atravessando um arbusto no seco o passo vira um roçar leve; fora dele, o passo quase calado.
      if (chao?.arbusto && chao.profAgua < P.limiar.agua_prof) this.rocar(cri, R.volume);
      else if (chao) this.passo(escolherPasso(chao, P.limiar), cri, e.correndo ? P.volume_correndo : P.volume);
    }
    // --- o contato (esbarrão, empurrão, pulo automático): um roçar, com pausa.
    this.contatoS = Math.max(0, this.contatoS - e.dt);
    if (this.contatoS <= 0 && contatoNosEventos(e.eventos, R.contatos)) {
      this.rocar(cri, R.volume_contato);
      this.contatoS = R.pausa_contato_s;
    }
    // --- comer, beber, sono, fôlego e dor (só com a sobrevivência ligada; do golpe, sempre).
    const s = e.sinais;
    if (s) {
      if (this.mordidas === null) this.mordidas = s.mordidas;
      if (mordidasNovas(this.mordidas, s.mordidas) > 0) this.comer(cri, 1);
      this.mordidas = s.mordidas;
      if (s.bebendo) {
        this.goleS -= e.dt;
        if (this.goleS <= 0) {
          this.goleS = C.beber.intervalo_s * (0.85 + 0.3 * this.rnd());
          this.gole(cri, 1);
        }
      } else this.goleS = 0;
    } else this.mordidas = null;
    const ofego = this.folego.quadro(e.dt, e.correndo && !e.pausa, s ? s.sono : null, !!s?.dormindo);
    this.motor.ajustar('respiracao', C.respiracao.volume * ofego);
    this.motor.posicionar('respiracao', cri);
    this.motor.ajustar('dormir', s?.dormindo ? C.dormir.volume : 0);
    this.motor.posicionar('dormir', cri);
    if (this.dor.quadro(e.dt, s ? s.vida : null, e.eventos.includes('levou:golpe'))) this.ganido(cri);
    // --- o vento do pulo (um por sopro), a queda na água e o trovão.
    const sopro = this.ventoDoPulo.quadro(e.sopro);
    if (sopro > 0) this.soprar(cri, sopro);
    if (caiuNaAgua(e.eventos, () => e.aguaEm(cri.x, cri.z), C.mergulho.prof)) this.mergulho(cri);
    const trovao = this.trovao.quadro(e.dt, e.clarao, () => this.rnd());
    if (trovao > 0) this.trovejar(trovao);
    // --- fogo mais perto (procura espaçada; no teleporte, já no lugar novo).
    if (d > SALTO_M) this.buscaS = 0;
    this.buscaS -= e.dt;
    if (this.buscaS <= 0) {
      this.buscaS = A.fogo.busca_s;
      this.fogo = e.fogoPerto(cri.x, cri.z, A.fogo.raio);
    }
    if (this.fogo) {
      const g = ganhoPorDistancia(this.fogo.d, this.dist) * Math.min(1, 0.35 + this.fogo.n / A.fogo.cheio_com);
      this.motor.ajustar('fogo', A.fogo.volume * g);
      this.posFogo.x = this.fogo.x;
      this.posFogo.y = cri.y + 0.5;
      this.posFogo.z = this.fogo.z;
      this.motor.posicionar('fogo', this.posFogo);
    } else this.motor.ajustar('fogo', 0);
    this.ambienteDoLugar(e);
  }

  /** R30: a água pela força dela, os bichos que há em volta, tudo em rampa. */
  private ambienteDoLugar(e: EntradaSom): void {
    const a = this.area, y = e.criatura.y;
    a.quadro({
      dt: e.dt, x: e.criatura.x, z: e.criatura.z, luzSolar: e.luzSolar, vento: e.vento, chuva: e.chuva, neve: e.neve,
      aguaSom: e.aguaSom, bichos: e.bichos, sorteio: () => this.rnd(),
    });
    this.motor.ajustar('vento', a.vento, a.taxaVento, a.corteVentoHz);
    this.motor.ajustar('chuva', a.chuva);
    this.motor.ajustar('agua', a.agua.volume, undefined, a.corteHz);
    this.motor.ajustar('aves', a.passaros.volume);
    this.motor.ajustar('aves2', a.passaros.volume * DEFS_SOM.area.bichos.segundo.volume);
    this.motor.ajustar('grilos', a.insetos.volume);
    this.por('agua', this.posAgua, a.agua.pos, y);
    this.por('aves', this.posAves, a.passaros.pos, y);
    this.por('aves2', this.posAves, a.passaros.pos, y);
    this.por('grilos', this.posGrilos, a.insetos.pos, y);
    if (a.coaxo) this.coaxo({ x: a.coaxo.x, y, z: a.coaxo.z }, a.coaxo.volume);
  }

  private por(id: string, p: Ponto3, em: { x: number; z: number }, y: number): void {
    p.x = em.x;
    p.y = y;
    p.z = em.z;
    this.motor.posicionar(id, p);
  }

  /** O som de um item do teste, no volume que tem no jogo: o de agora ou, no `antigo`, o de antes, no mesmo volume (nos laços, também no mesmo filtro). */
  private somDoTeste(item: ItemTeste, antigo: boolean, lado: Ponto3): SomDoTeste {
    const A = DEFS_SOM.ambiente, C = DEFS_SOM.criatura, P = DEFS_SOM.passos, W = DEFS_SOM.area;
    const velho = antigo ? SONS_ANTIGOS[item] : undefined;
    const golpe = (d: { arquivo: string }, volume: number, varia: number, agora: () => void): SomDoTeste => {
      if (!velho) return { arquivo: d.arquivo, golpe: agora };
      if (!velho.cortes) return { arquivo: '', golpe: () => this.motor.coaxar(lado, volume, this.sementeGolpe++) };
      return { arquivo: velho.arquivo, golpe: () => this.golpe(velho, lado, volume, varia) };
    };
    const laco = (camada: string, d: { arquivo: string; taxa?: number }, volume: number, corte?: number): SomDoTeste =>
      ({ arquivo: (velho ?? d).arquivo, camada: velho ? `antigo:${item}` : camada, volume, taxa: (velho ?? d).taxa ?? 1, corte });
    switch (item) {
      case 'rocar': return golpe(P.rocar, P.rocar.volume, 0.08, () => this.rocar(lado, P.rocar.volume));
      case 'comer': return golpe(C.comer, C.comer.volume, 0.05, () => this.comer(lado, 1));
      case 'beber': return golpe(C.beber, C.beber.volume, 0.08, () => this.gole(lado, 1));
      case 'ganido': return golpe(C.ganido, C.ganido.volume, 0, () => this.ganido(lado));
      case 'mergulho': return golpe(C.mergulho, C.mergulho.volume, 0.08, () => this.mergulho(lado));
      case 'vento_pulo': return golpe(C.vento_pulo, C.vento_pulo.volume, 0.05, () => this.soprar(lado, 1));
      case 'trovao': return golpe(A.trovao, A.trovao.volume, 0, () => this.trovejar(1));
      case 'sapos': return golpe(A.sapos, A.sapos.volume, 0.1, () => this.coaxo(lado, A.sapos.volume));
      case 'respiracao': return laco('respiracao', C.respiracao, C.respiracao.volume);
      case 'dormir': return laco('dormir', C.dormir, C.dormir.volume);
      case 'corredeira': return laco('agua', A.agua, W.agua.volume, W.agua.corte_cheio_hz);
      case 'vento': return laco('vento', A.vento, W.vento.volume, W.vento.corte_forte_hz);
      case 'chuva': return laco('chuva', A.chuva, A.chuva.volume);
      case 'passaros': return laco('aves', A.passaros, A.passaros.volume);
      case 'insetos': return laco('grilos', A.insetos, A.insetos.volume);
      case 'fogo': return laco('fogo', A.fogo, A.fogo.volume);
      default: {
        const tipo = item.slice(6) as TipoPasso;
        // SM2: três passos andando e três correndo, cada um no volume dele.
        const volume = (n: number): number => (n < ANDANDO_NO_TESTE ? P.volume : P.volume_correndo);
        return velho?.cortes ? { arquivo: velho.arquivo, golpe: (n) => this.golpe(velho, lado, volume(n), 0.06) }
          : { arquivo: P.tipos[tipo].arquivo, golpe: (n) => this.passo(tipo, lado, volume(n)) };
      }
    }
  }

  /** O teste: laços sobem sozinhos, golpes se repetem no compasso deles; o que ainda baixa é esperado. */
  private quadroTeste(e: EntradaSom): void {
    const t = this.teste!;
    const item = t.itens[t.i];
    const cri = e.criatura;
    // Ao lado da criatura (à direita da câmera), para ouvir que é posicional.
    const lado = { x: cri.x - e.camera.frente.z * 2, y: cri.y, z: cri.z + e.camera.frente.x * 2 };
    const som = this.somDoTeste(item, t.antigo, lado);
    this.motor.calarCamadas();
    this.trovao.esquecer();
    const agora = performance.now();
    const passou = Math.min(0.25, (agora - this.testeMs) / 1000);
    this.testeMs = agora;
    const falta = !!som.arquivo && !this.motor.pronto(som.arquivo);
    if (falta && t.espera < ESPERA_SOM_S) {
      t.espera += passou;
      return;
    }
    let dur = 0;
    if (falta) {
      // Não veio a tempo: a sequência pula para o próximo, e o botão sozinho avisa.
    } else if ('camada' in som) {
      this.motor.ajustar(som.camada, som.volume, som.taxa, som.corte);
      this.motor.posicionar(som.camada, lado);
      dur = t.itens.length > 1 ? LACO_NA_FILA_S : LACO_SOZINHO_S;
    } else {
      const c = compassoDoTeste(item);
      const n = Math.floor(t.t / c.vao);
      if (n !== t.tocou && n < c.vezes) {
        t.tocou = n;
        som.golpe(n);
      }
      dur = c.dur;
    }
    t.t += passou;
    if (t.t < dur) return;
    t.i++;
    t.t = 0;
    t.tocou = -1;
    t.espera = 0;
    if (t.i >= t.itens.length) this.acabarTeste(!falta);
  }

  /** Para o registro e o teste de navegador. */
  resumo(): Record<string, unknown> {
    return {
      ligado: this.estado.prefs.ligado, volume: this.estado.prefs.volume, destravado: this.estado.destravado,
      contexto: this.motor.ctx?.state ?? null, decodificados: this.motor.decodificados(), bytes: this.motor.bytes,
      camadas: this.motor.camadasTocando(), golpes: this.motor.golpes, ultimoPasso: this.ultimoPasso,
      passos: this.passos, rocares: this.rocares,
      testando: this.testando, custoMs: Number(this.custoMs.toFixed(2)), quadros: this.quadros, custoMsQuadro: this.quadros ? Number((this.custoMs / this.quadros).toFixed(4)) : null,
    };
  }
}
