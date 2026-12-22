/**
 * AU1 — o som do jogo: lê o estado (o `main` entrega um retrato curto por
 * quadro), decide com `sim/som.ts` e manda o `MotorSom` tocar.
 *
 * Criatura: passos por terreno, comer, beber, respiração cansada, ganido de
 * dor e o sono. Ambiente: vento, chuva, água mansa e corredeira, os bichos que
 * há em volta (`sim/som_ambiente`) e o fogo.
 * Sem música e sem os sons do caçador e da interface (por enquanto).
 */
import defsJson from '../../../dados/audio.json';
import { gravarPreferencia, lerPreferencia } from '../armazenamento';
import {
  aguaCorrente, aguaMaisPerta, BatidaPassada, contatoNosEventos, Dor, EstadoSom, escolherPasso, Folego,
  ganhoPorDistancia, gravarPrefsSom, lerPrefsSom, matoAlto, mixAmbiente, mordidasNovas, Passada,
  SEQUENCIA_TESTE,
  type ChaoSom, type Distancia, type ItemTeste, type PontoPerto, type PrefsSom, type TipoPasso,
} from '../sim/som';
import { AmbienteDaArea, SALTO_M, SOM_AMBIENTE, type AguaQueSoa, type BichoQueSoa } from '../sim/som_ambiente';
import { MotorSom, type Ponto3 } from './motor_som';

export const DEFS_SOM = defsJson;
type DefPasso = (typeof defsJson.passos.tipos)['grama'];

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
  aguaEm: (x: number, z: number) => number;
  correnteEm: (x: number, z: number) => number;
  /** R30: a água num ponto (velocidade e água branca), ou `null` no seco. */
  aguaSom: (x: number, z: number) => AguaQueSoa | null;
  /** R30: os bichos em volta. */
  bichos: () => Iterable<BichoQueSoa>;
  fogoPerto: (x: number, z: number, raio: number) => (PontoPerto & { n: number }) | null;
}

/** Todos os arquivos, na ordem de carga (os pequenos e os da criatura antes). */
export const ARQUIVOS_SOM: readonly string[] = [
  'passo_grama', 'passo_pedra', 'passo_folhas', 'passo_neve', 'passo_agua', 'comer', 'gole', 'respiracao', 'ganido',
  'vento', 'passaros', 'insetos', 'rio', 'chuva', 'fogo',
];

const DUR_TESTE_S = 1.8;
/** As camadas do ambiente de antes e as do que segue o lugar (R30): um conjunto toca, o outro cala. */
const SO_DE_ANTES = ['passaros', 'insetos'];
const SO_DO_LUGAR = ['corredeira', 'aves', 'aves2', 'grilos'];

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
  private readonly posCorredeira: Ponto3 = { x: 0, y: 0, z: 0 };
  private readonly posAves: Ponto3 = { x: 0, y: 0, z: 0 };
  private readonly posGrilos: Ponto3 = { x: 0, y: 0, z: 0 };
  /** R30: o ambiente que segue o lugar. */
  readonly area = new AmbienteDaArea(DEFS_SOM.area, DEFS_SOM.ambiente, DEFS_SOM.distancia);
  private mordidas: number | null = null;
  private goleS = 0;
  private buscaS = 0;
  private agua: PontoPerto | null = null;
  private corrente = 0;
  private fogo: (PontoPerto & { n: number }) | null = null;
  private coaxoS = 0;
  private sementeGolpe = 1;
  private teste: { i: number; t: number; tocou: number } | null = null;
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
    this.motor.camada('passaros', a.passaros.arquivo, false);
    this.motor.camada('insetos', a.insetos.arquivo, false);
    this.motor.camada('agua', a.agua.arquivo, true, 1, 16000);
    this.motor.camada('corredeira', a.agua.arquivo, true);
    this.motor.camada('aves', a.passaros.arquivo, true);
    this.motor.camada('aves2', a.passaros.arquivo, true, DEFS_SOM.area.bichos.segundo.taxa);
    this.motor.camada('grilos', a.insetos.arquivo, true);
    this.motor.camada('fogo', a.fogo.arquivo, true);
    this.motor.camada('respiracao', c.respiracao.arquivo, true, c.respiracao.taxa);
    this.motor.camada('dormir', c.dormir.arquivo, true, c.dormir.taxa, c.dormir.corte_hz);
  }

  /** Baixa os sons aos poucos (chamar depois da primeira imagem). */
  carregar(): Promise<void> {
    return this.motor.carregar(ARQUIVOS_SOM);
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

  /** ⚙ › TESTES DA VERSÃO › TESTAR SONS: cada som, um por vez. */
  testar(): void {
    this.destravar();
    this.teste = { i: 0, t: 0, tocou: -1 };
    this.testeMs = performance.now();
  }

  get testando(): ItemTeste | null {
    return this.teste ? SEQUENCIA_TESTE[this.teste.i] ?? null : null;
  }

  private rnd(): number {
    const x = Math.sin(++this.sementeGolpe * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  private passo(tipo: TipoPasso, pos: Ponto3, volume: number): void {
    const d: DefPasso = DEFS_SOM.passos.tipos[tipo];
    const corte = d.cortes[Math.floor(this.rnd() * d.cortes.length)] ?? 0;
    this.motor.tocar({
      arquivo: d.arquivo, inicio: corte, dur: d.golpe, volume,
      taxa: d.taxa * (0.94 + 0.12 * this.rnd()), corteHz: d.corte_hz, pos,
    });
    this.ultimoPasso = tipo;
    this.passos++;
  }

  /** AU1b: o roçar leve de mato (o som de folhas, lento e abafado). */
  private rocar(pos: Ponto3, volume: number): void {
    const r = DEFS_SOM.passos.rocar;
    this.motor.tocar({
      arquivo: r.arquivo, inicio: r.cortes[Math.floor(this.rnd() * r.cortes.length)] ?? 0, dur: r.golpe, volume,
      taxa: r.taxa * (0.92 + 0.16 * this.rnd()), corteHz: r.corte_hz, pos,
    });
    this.rocares++;
  }

  private comer(pos: Ponto3, volume: number): void {
    const c = DEFS_SOM.criatura.comer;
    this.motor.tocar({ arquivo: c.arquivo, inicio: c.cortes[Math.floor(this.rnd() * c.cortes.length)], dur: c.golpe, volume: c.volume * volume, taxa: 0.95 + 0.1 * this.rnd(), pos });
  }

  private gole(pos: Ponto3, volume: number): void {
    const b = DEFS_SOM.criatura.beber;
    this.motor.tocar({ arquivo: b.arquivo, inicio: b.cortes[0], dur: b.golpe, volume: b.volume * volume, taxa: b.taxa * (0.92 + 0.16 * this.rnd()), corteHz: b.corte_hz, pos });
  }

  private ganido(pos: Ponto3): void {
    this.motor.tocar({ arquivo: DEFS_SOM.criatura.ganido.arquivo, inicio: 0, dur: 2, volume: DEFS_SOM.criatura.ganido.volume, taxa: 1.05, pos });
  }

  private coaxo(pos: Ponto3, volume: number): void {
    this.motor.coaxar(pos, volume, this.sementeGolpe++);
  }

  quadro(e: EntradaSom): void {
    const t0 = performance.now();
    this.motor.setGeral(this.estado.ganhoGeral);
    if (!this.estado.audivel) {
      this.teste = null;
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
      // Em mato alto o passo vira um roçar leve; fora dele, o passo quase calado.
      if (chao && matoAlto(chao, this.agua ? this.agua.d : Infinity, R, P.limiar.agua_prof)) this.rocar(cri, R.volume);
      else if (chao) this.passo(escolherPasso(chao, P.limiar), cri, e.correndo ? P.volume_correndo : P.volume);
    }
    // --- o contato (esbarrão, empurrão, pulo automático): um roçar, com pausa.
    this.contatoS = Math.max(0, this.contatoS - e.dt);
    if (this.contatoS <= 0 && contatoNosEventos(e.eventos, R.contatos)) {
      this.rocar(cri, R.volume_contato);
      this.contatoS = R.pausa_contato_s;
    }
    // --- comer, beber, sono, fôlego e dor (só com a sobrevivência ligada).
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
    // --- água e fogo mais perto (procura espaçada).
    // No teleporte a água de antes não vai junto: procura já no lugar novo.
    if (d > SALTO_M) this.buscaS = 0;
    this.buscaS -= e.dt;
    if (this.buscaS <= 0) {
      this.buscaS = A.agua.busca_s;
      this.agua = aguaMaisPerta(e.aguaEm, cri.x, cri.z, A.agua.raio_busca);
      this.corrente = this.agua ? aguaCorrente(e.correnteEm(this.agua.x, this.agua.z), A.agua.corrente_rio) : 0;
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
    if (SOM_AMBIENTE.novo) this.ambienteDoLugar(e);
    else this.ambienteDeAntes(e);
  }

  /** R30: a água pela força dela, os bichos que há em volta, tudo em rampa. */
  private ambienteDoLugar(e: EntradaSom): void {
    const a = this.area, y = e.criatura.y;
    a.quadro({
      dt: e.dt, x: e.criatura.x, z: e.criatura.z, luzSolar: e.luzSolar, vento: e.vento, chuva: e.chuva, neve: e.neve,
      agua: this.agua, aguaSom: e.aguaSom, bichos: e.bichos, sorteio: () => this.rnd(),
    });
    for (const id of SO_DE_ANTES) this.motor.ajustar(id, 0);
    this.motor.ajustar('vento', a.vento, a.taxaVento);
    this.motor.ajustar('chuva', a.chuva);
    this.motor.ajustar('agua', a.agua.volume, undefined, a.corteHz);
    this.motor.ajustar('corredeira', a.corredeira.volume);
    this.motor.ajustar('aves', a.passaros.volume);
    this.motor.ajustar('aves2', a.passaros.volume * DEFS_SOM.area.bichos.segundo.volume);
    this.motor.ajustar('grilos', a.insetos.volume);
    this.por('agua', this.posAgua, a.agua.pos, y);
    this.por('corredeira', this.posCorredeira, a.corredeira.pos, y);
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

  /** O ambiente de antes do R30, para comparar no botão SOM AMBIENTE. */
  private ambienteDeAntes(e: EntradaSom): void {
    const A = DEFS_SOM.ambiente, cri = e.criatura;
    for (const id of SO_DO_LUGAR) this.motor.ajustar(id, 0);
    const mix = mixAmbiente({ luzSolar: e.luzSolar, vento: e.vento, chuva: e.chuva, neve: e.neve, distAgua: this.agua ? this.agua.d : Infinity }, A);
    this.motor.ajustar('vento', A.vento.volume * mix.vento, mix.taxaVento);
    this.motor.ajustar('chuva', A.chuva.volume * mix.chuva);
    this.motor.ajustar('passaros', A.passaros.volume * mix.passaros);
    this.motor.ajustar('insetos', A.insetos.volume * mix.insetos);
    if (this.agua) {
      const g = ganhoPorDistancia(this.agua.d, this.dist);
      const vol = A.agua.volume_lago + (A.agua.volume - A.agua.volume_lago) * this.corrente;
      const corte = A.agua.corte_lago_hz + (16000 - A.agua.corte_lago_hz) * this.corrente;
      this.motor.ajustar('agua', vol * g, undefined, corte);
      this.posAgua.x = this.agua.x;
      this.posAgua.y = cri.y;
      this.posAgua.z = this.agua.z;
      this.motor.posicionar('agua', this.posAgua);
    } else this.motor.ajustar('agua', 0);
    // --- sapos: coaxos soltos perto da água, à noite.
    if (mix.sapos > 0.02 && this.agua) {
      this.coaxoS -= e.dt * A.sapos.coaxos_por_s * mix.sapos;
      if (this.coaxoS <= 0) {
        this.coaxoS = 0.4 + this.rnd() * 1.6;
        const a = this.rnd() * Math.PI * 2, r = 2 + this.rnd() * 6;
        const p = { x: this.agua.x + Math.cos(a) * r, y: cri.y, z: this.agua.z + Math.sin(a) * r };
        const g = ganhoPorDistancia(Math.hypot(p.x - cri.x, p.z - cri.z), this.dist);
        if (g > 0.02) this.coaxo(p, A.sapos.volume * g * mix.sapos);
      }
    }
  }

  /** Cada som por `DUR_TESTE_S`; laços sobem sozinhos, golpes repetem 3 vezes. */
  private quadroTeste(e: EntradaSom): void {
    const t = this.teste!;
    const A = DEFS_SOM.ambiente, C = DEFS_SOM.criatura;
    const W = DEFS_SOM.area, doLugar = SOM_AMBIENTE.novo;
    const item = SEQUENCIA_TESTE[t.i];
    const cri = e.criatura;
    // Ao lado da criatura (à direita da câmera), para ouvir que é posicional.
    const lado = { x: cri.x - e.camera.frente.z * 2, y: cri.y, z: cri.z + e.camera.frente.x * 2 };
    for (const id of ['vento', 'chuva', 'agua', 'fogo', 'respiracao', 'dormir', ...SO_DE_ANTES, ...SO_DO_LUGAR]) this.motor.ajustar(id, 0);
    const laco = (id: string, vol: number, corte?: number): void => {
      this.motor.ajustar(id, vol, undefined, corte);
      this.motor.posicionar(id, lado);
    };
    const golpe = Math.floor(t.t / 0.55);
    const novo = golpe !== t.tocou && golpe < 3;
    if (novo) t.tocou = golpe;
    if (item.startsWith('passo:')) {
      if (novo) this.passo(item.slice(6) as TipoPasso, lado, DEFS_SOM.passos.volume_correndo);
    } else if (item === 'rocar') {
      if (novo) this.rocar(lado, DEFS_SOM.passos.rocar.volume);
    } else if (item === 'comer') {
      if (novo) this.comer(lado, 1);
    } else if (item === 'beber') {
      if (novo) this.gole(lado, 1);
    } else if (item === 'ganido') {
      if (novo && golpe === 0) this.ganido(lado);
    } else if (item === 'sapos') {
      if (novo) this.coaxo(lado, A.sapos.volume);
    } else if (item === 'respiracao') laco('respiracao', C.respiracao.volume);
    else if (item === 'dormir') laco('dormir', C.dormir.volume);
    else if (item === 'corredeira') laco('agua', A.agua.volume, 16000);
    else if (item === 'rio') laco('agua', doLugar ? W.agua.lento : A.agua.volume, doLugar ? W.agua.corte_lento_hz : 16000);
    else if (item === 'lago') laco('agua', doLugar ? W.agua.lago : A.agua.volume_lago, A.agua.corte_lago_hz);
    else if (item === 'vento') laco('vento', doLugar ? W.vento.volume : A.vento.volume);
    else if (item === 'chuva') laco('chuva', A.chuva.volume);
    else if (item === 'passaros') laco('passaros', A.passaros.volume);
    else if (item === 'insetos') laco('insetos', A.insetos.volume);
    else if (item === 'fogo') laco('fogo', A.fogo.volume);
    const agora = performance.now();
    t.t += Math.min(0.25, (agora - this.testeMs) / 1000);
    this.testeMs = agora;
    if (t.t >= DUR_TESTE_S) {
      t.i++;
      t.t = 0;
      t.tocou = -1;
      if (t.i >= SEQUENCIA_TESTE.length) this.teste = null;
    }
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
