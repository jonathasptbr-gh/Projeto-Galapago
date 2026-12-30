// PAPEL: web/src/sistemas/fauna.ts na v2. A regra segue em sim/, o desenho nas três vistas.
// Extraído de main.ts: 641-667, 1584-1897, 2540-2551, 2718-2725, 2740-2741, 3037-3038, 3342-3346, 4321-4339, 5090-5102.
import acoesJson from '@dados/acoes.json';
import perigoDadosJson from '@dados/perigo.json';
import { E } from '@web/registro_desempenho';
import { QUEM, criarPerigoView, type MundoDoPerigo, type PerigoView, type Quem } from '@web/perigo_view';
import { criarMicrofaunaView, type MicrofaunaView, type MundoMicroView } from '@web/microfauna_view';
import { criarCenarioVivoView, type CenarioVivoView, type MundoCenaView } from '@web/cenario_vivo_view';
import { assetFloraAtual } from '@web/mundo_chunks';
import type { UniformesPassagem } from '@web/flora_vento';
import { DEFS_MICRO, type ContextoMicro, type ExtraMicro, type JogadorMicro } from '@web/sim/microfauna';
import { troncoDoEsquilo, type TroncoCena } from '@web/sim/cenario_vivo';
import { golpesDela } from '@web/sim/cacadores';
import { corridaMaxima } from '@web/sim/perigo';
import { PROF_NADO } from '@web/sim/agua';
import type { Corpo } from '@web/sim/corpo';
import type { AlvoReativo } from '@web/sim/alvos';
import { condicoesDoClima } from '@web/sim/clima_fauna';
import { consultasComSelos } from '@web/sim/agua_editada';
import { EsperaBacias } from '@web/sim/espera_bacias';
import type { Abalo, VentoMicro } from '@web/sim/abalo';
import { dadosDoSopro, soproEm } from '@web/sim/sopro';
import { fracaoDoAno } from '@web/sim/frutos';
import { colisoresDe, raioDoTroncoEmPe } from '@web/sim/contato';
import { velocidadeCorrenteza } from '@web/sim/agua_fluidez';
import { troncoAntigoEm } from '@web/sim/caidas';
import { cascaDaArvore, galhoDaArvore } from '@web/sim/flora_plano';
import { biomaNaJanela } from '@web/sim/flora_f2';
import { aguaComBordaEm } from '@web/sim/mapa/relevo';
import { biomaDaMata, naClareira, sombraNaZona } from '@web/sim/mapa/mata_zonas';
import { mataEm } from '@web/sim/mapa/beira_plantas';
import { serraEm } from '@web/sim/mapa/serra';
import { encostaSemPlanta } from '@web/sim/mapa/montanha';
import { fundoDeCratera } from '@web/sim/mapa/edicao_relevo';
import type { CopaParticula } from '@web/sim/mapa/estatico_janela';
import type { Circulo } from '@web/sim/mapa/lajes_montanha';
import type { TrocaDeJanela } from '@web/sim/continuidade';
import { PX_CELULA as PX } from '@web/streaming_comum';
import type { FatosDoCorpo, JanelaMudou, Quadro, Sistema } from '../tipos';
import type { FaceDaFaunaInteira, JogoComFauna } from './tipos_fauna';

/** 15 campos sem `medicao`. Partida ainda passa: caçadores 8, micro 12, cenário lê o que a micro escreveu no quadro. */
type Le = Pick<JogoComFauna, 'palco' | 'janela' | 'cena' | 'mudancas' | 'chao' | 'corpo' | 'sobrevivencia' | 'tempo' | 'clima' | 'vento'
  | 'sopro' | 'toque' | 'streaming' | 'fogo' | 'frutos' | 'medicao'>;

const RAIO_BICHO: Readonly<Record<Quem, number>> = { presa: 8, carnivoro: 14, herbivoro: 18 };
const CACADORES = ['carnivoro', 'herbivoro'] as const;
const MORDIDA = perigoDadosJson.cacadores.criatura;
const MAX_ABALOS = 16;
const SPRINT = (acoesJson as { sprint?: { fator?: number } }).sprint?.fator ?? 1.7;

export function criarFauna(jogo: Le) {
  let perigo: PerigoView | null = null;
  let micro: MicrofaunaView | null = null;
  let cena: CenarioVivoView | null = null;
  let fracao: number | null = null;
  let ctx: ContextoMicro | null = null;
  const s = { dias: 0 };
  /** O que é DELA, junto: vira um por corpo na E6b. */
  const dela = { mordidaS: 0, escondidaS: 0, escondida: false, agora: null as JogadorMicro | null };
  let copas: readonly CopaParticula[] = [];
  /** A fila é daqui: `passoDoCenario`, o último leitor, a esvazia. */
  const abalos: Abalo[] = [];
  /** As trocas e as lajes que o cenário ainda não releu; e a última, para as copas que chegam um quadro depois. */
  const trocas: TrocaDeJanela[] = [];
  const lajes: Circulo[] = [];
  let ultimaTroca: TrocaDeJanela | null = null;
  const fugindo: { x: number; z: number }[] = [];
  const sopro = new Float32Array(8);
  let rumo = { x: 1, y: 0 };
  const pontoVento = { x: 0, y: 0 }, saidaVento = { x: 0, z: 0 }, SEM_SOPRO = { x: 0, z: 0 };
  const espera = new EsperaBacias(() => jogo.streaming.formasVem());
  const semente = (): number => jogo.janela.mapa.semente;

  const reativos: AlvoReativo[] = QUEM.map((quem) => ({
    pos: { x: 0, y: 0 }, raio: RAIO_BICHO[quem],
    alvoVisivel: () => !!perigo?.bicho(quem),
    empurrar: (dir, forca) => { if (quem !== 'presa') perigo?.esbarrao(quem, dir.x, dir.y, forca / PX); },
  }));
  const abalar: FaceDaFaunaInteira['abalar'] = (tipo, x, z) => { if (abalos.length < MAX_ABALOS) abalos.push({ tipo, x, z }); };
  const eu = (): Corpo => jogo.corpo.eu;
  const ondeEla = (): { x: number; y: number } => jogo.chao.local(jogo.corpo.eu.pos);
  const idDe = (quem: Quem): string => `reativo:${QUEM.indexOf(quem)}`;

  // --- as formas que cada vista pede (a resposta é de jogo.chao; a FORMA do pedido é da vista) ---------
  const mundoDoPerigo: MundoDoPerigo = {
    livre: (x, z) => jogo.chao.andavel(x, z) && jogo.chao.fundura(x, z) < PROF_NADO && !jogo.chao.parede(x, z),
    parede: (x, z) => jogo.chao.parede(x, z),
    queimando: (x, z) => jogo.fogo.queimando(x, z),
    chamasAFerem: (x, z) => jogo.chao.chamasAFerem(x, z),
    altura: (x, z) => jogo.chao.doCorpo(x, z),
    encosta: (x, z) => jogo.chao.encosta(x, z),
    apoio: (x, z) => jogo.chao.apoio(x, z),
    mata: (x, z) => jogo.chao.mata(x, z),
    agua: (x, z) => jogo.chao.fundura(x, z) > 0.05,
    prof: (x, z) => jogo.chao.fundura(x, z),
    comerFruto: (x, z) => jogo.frutos.comerPerto(x, z, 0.3, 2.2),
  };
  const aguaMicro = consultasComSelos({
    prof: (x, z) => jogo.chao.fundura(x, z),
    borda: (x, z) => aguaComBordaEm(x, z, semente()).borda,
    junco: (x, z, raio, vale) => jogo.chao.junco(x, z, raio, vale),
    lama: (x, z) => (jogo.chao.grama(x, z) < 0.44 ? 0.5 + 0.5 * jogo.chao.lama(x, z) : 0),
    altura: (x, z) => jogo.chao.comLaje(x, z),
    leito: (x, z) => jogo.chao.leito(x, z),
    lamina: (x, z) => jogo.chao.laminaDosBichos(x, z),
    cheia: () => jogo.janela.agua.sobeCheia,
  }, () => jogo.mudancas.edicoes, () => jogo.chao.crateras());
  const relvaDaMata = (x: number, z: number): boolean => naClareira(x, z, semente());
  const mundoMicro: MundoMicroView = {
    ...aguaMicro,
    entorno: (x, z, raio) => !jogo.streaming.workerVivo() || espera.pronto(x, z, raio, semente()),
    rocha: (x, z) => espera.rocha(x, z, semente()),
    troncoAntigo: (x, z) => troncoAntigoEm(jogo.chao.caidas(), x, z),
    coberta: (x, z) => serraEm(x, z, semente()) > 0.5,
    relva: relvaDaMata,
    abrigo: (x, z) => jogo.chao.abrigo(x, z),
    queimando: (x, z) => jogo.janela.fogo.nAtivos > 0 && jogo.fogo.queimando(x, z),
    copa: (x, z, raio) => {
      let melhor: { x: number; z: number; raio: number; topo: number } | null = null;
      let dMin = raio;
      for (const c of copas) {
        if (c.topo === undefined || Math.abs(c.x - x) > dMin || Math.abs(c.z - z) > dMin) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d <= dMin) { dMin = d; melhor = { x: c.x, z: c.z, raio: c.raio, topo: c.topo }; }
      }
      return melhor;
    },
    bioma: (x, z) => biomaDaMata(biomaNaJanela(jogo.janela.mapa, x, z), x, z, semente()),
    lago: (x, z) => aguaComBordaEm(x, z, semente()).agua?.tipo === 'lago',
    pedras: (x, z, raio) => {
      const p = jogo.chao.px(x, z);
      return colisoresDe(jogo.janela.mundo).perto(p, p, raio * PX).filter((c) => c.tipo === 'pedra').map((c) => {
        const l = jogo.chao.local(c.a);
        return { x: l.x, z: l.y, raio: c.raio / PX };
      });
    },
    corrente: (x, z) => {
      const a = aguaComBordaEm(x, z, semente()).agua;
      if (!a || a.tipo !== 'rio' || (a.poca ?? 0) > 0.5) return null;
      const l = Math.hypot(a.direcao.x, a.direcao.y);
      return l < 1e-6 ? null : { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) };
    },
  };
  const mundoCena: MundoCenaView = {
    ...mundoMicro,
    altura: (x, z) => jogo.chao.comLaje(x, z), // de propósito DIFERENTE da de mundoMicro (B63)
    grama: (x, z) => jogo.chao.grama(x, z),
    sombra: (x, z) => sombraNaZona(mataEm(x, z, semente()), x, z, semente()),
    clareira: relvaDaMata,
    relogio: () => performance.now(),
    gramado: (x, z) => jogo.chao.gramado(x, z),
    semPlanta: (x, z) => jogo.chao.apoio(x, z) !== 'chao' || (jogo.mudancas.edicoes.length > 0 && fundoDeCratera(jogo.chao.crateras(), x, z))
      || encostaSemPlanta(x, z, semente(), (a, b) => jogo.chao.visivel(a, b)),
    tronco: (x, z, raio) => troncoDoEsquilo(copas, x, z, raio, (c, i) => arvoreReal({ x: c.x, z: c.z, raio: raioDoTroncoEmPe(c.porte) }, i)),
  };
  function arvoreReal(t: TroncoCena, i: number): TroncoCena {
    const asset = assetFloraAtual(), arvores = jogo.cena.vegetacao.arvores;
    if (!asset) return t;
    const a = arvores[i] && arvores[i].x === t.x && arvores[i].z === t.z ? arvores[i] : arvores.find((v) => v.x === t.x && v.z === t.z);
    return a ? { ...t, galho: galhoDaArvore(asset, a) ?? undefined, casca: cascaDaArvore(asset, a, semente(), mundoCena.altura) } : t;
  }
  const ventoMicro: VentoMicro = (x, z) => {
    pontoVento.x = x; pontoVento.y = z;
    const r = jogo.vento.rajada(pontoVento), b = sopro[5] > 0 ? soproEm(sopro, x, z) : SEM_SOPRO;
    saidaVento.x = rumo.x * r + b.x; saidaVento.z = rumo.y * r + b.z;
    return saidaVento;
  };
  function contexto(): ContextoMicro {
    const e = jogo.tempo.estado(), fr = fracaoDoAno(e);
    if (fracao !== null) {
      let d = fr - fracao;
      if (d < 0) d += 1;
      if (d < 0.5) s.dias += d * e.diasPorAno;
    }
    fracao = fr;
    return { estacao: e.estacao, noite: e.luzSolar < 0.15, dias: s.dias, come: (esp) => jogo.sobrevivencia.comeMicro(esp),
      comFome: jogo.sobrevivencia.comFome(), clima: condicoesDoClima(jogo.clima.agora) };
  }

  const extra = (): ExtraMicro => ({ abalos, vento: ventoMicro, adiar: jogo.streaming.quadrosDaTroca === 0 });

  return {
    mudou: {
      janela: (a) => {
        trocas.push((ultimaTroca = retangulos(a))); // só os números: guardar o aviso prenderia a janela velha
        if (jogo.mudancas.edicoes.length) micro?.chaoMudou();
      },
      salto: 'não o afeta', // guarda bichos, mas em metros de mundo; quem relê em volta dela é a resposta a `copas`
      relevo: ({ selo }) => {
        cena?.chaoMudou({ x: selo.x, z: selo.z, raio: selo.raio + 1 });
        micro?.chaoMudou();
      },
      queimada: 'não o afeta', // guarda a árvore, não a copa: o tronco queimado segue de pé (main 1868)
      copas: ({ todas, peloRelevo }) => {
        copas = todas;
        cena?.troncosMudaram(peloRelevo ? undefined : ultimaTroca ?? undefined);
        micro?.sim.copasMudaram(mundoMicro);
      },
      lajes: ({ onde }) => { lajes.push(...onde); },
    },
    rebase(dx, dz) { for (const a of reativos) { a.pos.x -= dx * PX; a.pos.y -= dz * PX; } },
    aquecer() {
      if (micro) return; // também roda por chunk e por MODO
      const g = jogo.cena.grama.uniforms; // os mesmos objetos. O `as unknown as` de hoje (main 1878) esconde que a vista também lê os três da passagem
      const porte: UniformesPassagem = {
        uRajadas: g.uRajadas, uBrisas: g.uBrisas, uVentoBase: g.uVentoBase, uSopro: g.uSopro,
        uPassagem: g.uPassagem, uPassagemCaixa: g.uPassagemCaixa, uPassagemGrupos: g.uPassagemGrupos,
      };
      micro = criarMicrofaunaView(jogo.palco, semente());
      perigo = criarPerigoView(jogo.palco, jogo.sobrevivencia, semente());
      cena = criarCenarioVivoView(jogo.palco, semente(), { wind: jogo.cena.wind, porte });
      const l = ondeEla();
      cena.antecipar(l.x, l.y, jogo.tempo.estado().posicaoEstacao, mundoCena);
    },

    // --- momentos, na ordem do quadro -----------------------------------------------------------------
    /** ANTES da janela. Lê `escondida` do quadro ANTERIOR. */
    passoDoPerigo(q: Quadro): void {
      if (!perigo) return;
      const { chao, sobrevivencia, toque } = jogo, corpo = eu(), l = chao.local(corpo.pos), marcada = toque.comidaMarcada;
      const golpe = perigo.quadro(q.dt, {
        x: l.x, z: l.y, correndo: corpo.correndo(), noAr: corpo.noAr() && !corpo.naEncostaPulando(), invencivel: corpo.invencivel(),
        escondido: chao.funduraDela(l.x, l.y) >= Math.max(chao.nadoDela(), perigoDadosJson.cacadores.saidas.terreno.agua_m),
        corridaMax: corridaMaxima(corpo.velocidade, sobrevivencia.fatorCorrida(), SPRINT, PX),
        abrigada: dela.escondida, profAgua: chao.fundura(l.x, l.y), naPonte: chao.ponte(l.x, l.y) !== null, porte: corpo.porte,
        fruto: marcada && corpo.marcaId === marcada.id ? marcada : null,
      }, mundoDoPerigo);
      if (golpe) corpo.levarGolpe({ x: golpe.dx, y: golpe.dz }, golpe.metros * PX, 0.25);
      dela.mordidaS = Math.max(0, dela.mordidaS - q.dt);
      for (const esp of CACADORES) {
        if (corpo.marcaId !== idDe(esp) || dela.mordidaS > 0 || corpo.emDeslocamento() || corpo.noAr() || corpo.atordoado() || sobrevivencia.dormindo()) continue;
        const b = perigo.bicho(esp);
        if (!b || Math.hypot(b.x - l.x, b.z - l.y) > MORDIDA.mordida_m) continue;
        dela.mordidaS = MORDIDA.mordida_s;
        const comFome = sobrevivencia.mordida();
        perigo.ferir(esp, 'mordida', (comFome ? 1 : 0.5) * sobrevivencia.fatorDano());
      }
    },
    /** ANTES da janela: onde cada bicho está. Quem escreve na lista de alvos é o dono dela, com o que sai daqui. */
    miras(): readonly AlvoReativo[] {
      for (const [i, quem] of QUEM.entries()) {
        const b = perigo?.bicho(quem);
        if (b) reativos[i].pos = jogo.chao.px(b.x, b.z);
      }
      return reativos;
    },
    /** DEPOIS da janela e dos eventos do corpo. */
    passoDaMicro(q: Quadro, fatos: FatosDoCorpo): void {
      if (!micro) return;
      espera.quadro(q.dt);
      const { chao } = jogo, corpo = eu(), l = chao.local(corpo.pos), parada = !corpo.emDeslocamento();
      ctx = contexto();
      if ((dela.escondidaS -= q.dt) <= 0) { dela.escondidaS = 0.5; dela.escondida = parada && chao.abrigo(l.x, l.y); }
      const pouso = fatos.eventos.includes('bote:pouso') ? { x: l.x, z: l.y } : null;
      if (pouso) abalar('bote', l.x, l.y);
      else if (fatos.eventos.includes('pulo:off')) abalar('pouso', l.x, l.y);
      const b = jogo.sopro.doBote;
      if (b) dadosDoSopro(sopro, b.a, b.b, b.idade, b.forca);
      else sopro[5] = 0;
      rumo = jogo.vento.direcao(l);
      dela.agora = { x: l.x, z: l.y, movendo: !parada, correndo: corpo.correndo(), noAr: corpo.noAr(), nadando: chao.nadando(), escondida: dela.escondida,
        alcanceAlto: (acoesJson.pular.altura * corpo.fatorPulo) / PX + DEFS_MICRO.captura.alcance_corpo_m * corpo.porte };
      for (const c of micro.quadro(q.dt, dela.agora, ctx, mundoMicro, pouso, extra())) jogo.sobrevivencia.comerMicro(c.esp);
    },
    /** DEPOIS da micro (usa `ctx`, `dela.agora` e quem foge neste quadro). */
    passoDoCenario(q: Quadro): void {
      const ela = dela.agora;
      if (!cena || !micro || !ctx || !ela) return;
      for (const t of trocas.splice(0)) cena.janelaMudou(t, lajes.splice(0));
      fugindo.length = 0;
      for (const b of micro.sim.bichos.values()) if (b.estado === 'fugindo' && !b.saindo) fugindo.push(b);
      cena.quadro(q.dt, ela, { posicao: jogo.tempo.estado().posicaoEstacao, noite: ctx.noite, clima: ctx.clima }, mundoCena, fugindo, extra());
      abalos.length = 0; // AQUI, não no fim do quadro: os de cratera, fogo e água nascem depois e valem no seguinte
      jogo.medicao.etapa(E.vida_plantas, cena.plantasMs());
    },
    /** DEPOIS do cenário: o que ela acertou só aparece no quadro seguinte. */
    golpes(fatos: FatosDoCorpo): void {
      const { sobrevivencia } = jogo;
      if (fatos.eventos.includes('bote:acerto:' + idDe('presa'))) perigo?.esbarrao('presa', 0, 0, 0);
      for (const esp of CACADORES) for (const g of golpesDela(fatos.eventos, idDe(esp), fatos.tiroComElemento)) perigo?.ferir(esp, g, sobrevivencia.fatorDano());
      if (fatos.eventos.some((e) => e.startsWith('rosnado:'))) { const l = ondeEla(); perigo?.rosnado(l.x, l.y); }
    },

    // --- perguntas e pedidos --------------------------------------------------------------------------
    abalar,
    /** O corpo chama no MEIO do passo fixo dele, com o contexto do quadro anterior. */
    alvoDoBote(de, dir, alcancePx) {
      if (!micro || !ctx) return null;
      const m = jogo.chao.local(de), a = micro.alvoDoBote({ x: m.x, z: m.y }, { x: dir.x, z: dir.y }, alcancePx / PX, ctx);
      return a ? jogo.chao.px(a.x, a.z) : null;
    },
    bicho: (quem) => perigo?.bicho(quem) ?? null,
    ondas: (agora) => micro?.ondas(agora) ?? [],
    bichos: () => micro?.sim.bichos.values() ?? [],
    estado: () => ({ perigo: perigo?.estado() ?? null, microfauna: micro?.estado() ?? null, cenarioVivo: cena?.estado() ?? null }),
    reativos,
    testes: {
      chamarMicro: () => { const l = ondeEla(); return micro?.chamar(l.x, l.y, mundoMicro) ?? 0; },
      chamarCena: (noite) => { const l = ondeEla(); return cena?.chamar(l.x, l.y, mundoCena, noite) ?? 0; },
      vagalumes: () => (cena ? [...cena.sim.seres.values()].filter((b) => b.esp === 'vagalume').length : 0),
      chamarBichos: () => perigo?.chamar(),
      predadorPerto: () => perigo?.predadorPerto(),
      trazer: (esp) => !!perigo?.trazer(esp),
      saida: (t) => perigo?.testeSaida(t) ?? null,
    },
  } satisfies Sistema & FaceDaFaunaInteira & Record<string, unknown>;
}

function retangulos({ antes, agora }: JanelaMudou): TrocaDeJanela {
  return { antes: [antes.origem.x, antes.origem.y], agora: [agora.origem.x, agora.origem.y], largura: agora.mapa.largura, altura: agora.mapa.altura };
}
