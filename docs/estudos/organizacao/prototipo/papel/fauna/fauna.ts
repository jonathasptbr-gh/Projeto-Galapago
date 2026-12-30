// PAPEL: web/src/sistemas/fauna.ts no formato da proposta. A regra segue em sim/, o desenho nas três vistas.
// Extraído de main.ts: 641-667, 1584-1897, 2540-2551, 2718-2725, 2740-2741, 3037-3038, 3342-3346, 4321-4339, 5090-5102.
import acoesJson from '@dados/acoes.json';
import perigoDadosJson from '@dados/perigo.json';
import { QUEM, criarPerigoView, type MundoDoPerigo, type PerigoView, type Quem } from '@jogo/perigo_view';
import { criarMicrofaunaView, type MicrofaunaView, type MundoMicroView } from '@jogo/microfauna_view';
import { criarCenarioVivoView, type CenarioVivoView, type MundoCenaView } from '@jogo/cenario_vivo_view';
import { procurarComida } from '@jogo/frutos_view';
import { assetFloraAtual } from '@jogo/mundo_chunks';
import type { UniformesVentoPorte } from '@jogo/pendulo_view';
import { DEFS_MICRO, type ContextoMicro, type JogadorMicro } from '@jogo/sim/microfauna';
import { troncoDoEsquilo, type TroncoCena } from '@jogo/sim/cenario_vivo';
import { golpesDela } from '@jogo/sim/cacadores';
import { corridaMaxima } from '@jogo/sim/perigo';
import { PROF_NADO } from '@jogo/sim/agua';
import { sincronizar as sincronizarAlvos, type AlvoReativo } from '@jogo/sim/alvos';
import { condicoesDoClima } from '@jogo/sim/clima_fauna';
import { consultasComSelos } from '@jogo/sim/agua_editada';
import { EsperaBacias } from '@jogo/sim/espera_bacias';
import type { VentoMicro } from '@jogo/sim/abalo';
import { dadosDoSopro, soproEm } from '@jogo/sim/sopro';
import { fracaoDoAno } from '@jogo/sim/frutos';
import { colisoresDe, raioDoTroncoEmPe } from '@jogo/sim/contato';
import { velocidadeCorrenteza } from '@jogo/sim/agua_fluidez';
import { troncoAntigoEm } from '@jogo/sim/caidas';
import { cascaDaArvore, galhoDaArvore } from '@jogo/sim/flora_plano';
import { biomaNaJanela } from '@jogo/sim/flora_f2';
import { aguaComBordaEm } from '@jogo/sim/mapa/relevo';
import { biomaDaMata, naClareira, sombraNaZona } from '@jogo/sim/mapa/mata_zonas';
import { mataEm } from '@jogo/sim/mapa/beira_plantas';
import { serraEm } from '@jogo/sim/mapa/serra';
import { encostaSemPlanta } from '@jogo/sim/mapa/montanha';
import { fundoDeCratera } from '@jogo/sim/mapa/edicao_relevo';
import type { CopaParticula } from '@jogo/sim/mapa/estatico_janela';
import type { TrocaDeJanela } from '@jogo/sim/continuidade';
import { PX_CELULA as PX } from '@jogo/streaming_comum';
import type { FaunaLida, Jogo, Quadro, Sistema, Troca } from './tipos';

type JogoDaFauna = Pick<Jogo, 'palco' | 'janela' | 'chao' | 'corpo' | 'alvos' | 'sobrevivencia' | 'tempo' | 'clima' | 'vento'
  | 'sopro' | 'folhagem' | 'toque' | 'streaming' | 'fatos' | 'medicao'>;

const RAIO_BICHO: Record<Quem, number> = { presa: 8, carnivoro: 14, herbivoro: 18 };
const CACADORES = ['carnivoro', 'herbivoro'] as const;
const MORDIDA = perigoDadosJson.cacadores.criatura;
const SPRINT = (acoesJson as { sprint?: { fator?: number } }).sprint?.fator ?? 1.7;

export function criarFauna(jogo: JogoDaFauna) {
  // A FÁBRICA NÃO LÊ `jogo`: ela roda antes da janela (os alvos reativos entram em montarAlvos, main 5226).
  let perigo: PerigoView | null = null;
  let micro: MicrofaunaView | null = null;
  let cena: CenarioVivoView | null = null;
  let mordidaDelaS = 0, dias = 0, escondidaS = 0;
  let fracao: number | null = null;
  let escondida = false;
  let ctx: ContextoMicro | null = null;
  let ela: JogadorMicro | null = null;
  let copas: readonly CopaParticula[] = [];
  const trocas: TrocaDeJanela[] = [];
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
  const idDe = (quem: Quem): string => `reativo:${QUEM.indexOf(quem)}`;

  // --- as formas que cada vista pede (a resposta é de jogo.chao; a FORMA do pedido é da vista) ---------
  const mundoDoPerigo: MundoDoPerigo = {
    livre: (x, z) => jogo.chao.andavel(x, z) && jogo.chao.fundura(x, z) < PROF_NADO && !jogo.chao.parede(x, z),
    parede: (x, z) => jogo.chao.parede(x, z),
    queimando: (x, z) => jogo.chao.queimando(x, z),
    chamasAFerem: (x, z) => jogo.chao.chamasAFerem(x, z),
    altura: (x, z) => jogo.chao.doCorpo(x, z),
    encosta: (x, z) => jogo.chao.encosta(x, z),
    apoio: (x, z) => jogo.chao.apoio(x, z),
    mata: (x, z) => jogo.chao.mata(x, z),
    agua: (x, z) => jogo.chao.fundura(x, z) > 0.05,
    prof: (x, z) => jogo.chao.fundura(x, z),
    comerFruto: (x, z) => { procurarComida(x, jogo.chao.visivel(x, z), z, fracaoDoAno(jogo.tempo.estado()), 0.3, 2.2)?.comer(); },
  };
  const aguaMicro = consultasComSelos({
    prof: (x, z) => jogo.chao.fundura(x, z),
    borda: (x, z) => aguaComBordaEm(x, z, semente()).borda,
    junco: (x, z, raio, vale) => jogo.chao.junco(x, z, raio, vale),
    lama: (x, z) => (jogo.chao.grama(x, z) < 0.44 ? 0.5 + 0.5 * jogo.chao.lama(x, z) : 0),
    altura: (x, z) => jogo.chao.comLaje(x, z),
    leito: (x, z) => jogo.chao.leito(x, z),
    lamina: (x, z) => jogo.chao.lamina(x, z),
    cheia: () => jogo.janela.agua.sobeCheia,
  }, () => jogo.janela.edicoes, () => jogo.chao.crateras());
  const relvaDaMata = (x: number, z: number): boolean => naClareira(x, z, semente());
  const mundoMicro: MundoMicroView = {
    ...aguaMicro,
    entorno: (x, z, raio) => !jogo.streaming.workerVivo() || espera.pronto(x, z, raio, semente()),
    rocha: (x, z) => espera.rocha(x, z, semente()),
    troncoAntigo: (x, z) => troncoAntigoEm(jogo.chao.caidas(), x, z),
    coberta: (x, z) => serraEm(x, z, semente()) > 0.5,
    relva: relvaDaMata,
    abrigo: (x, z) => jogo.chao.abrigo(x, z),
    queimando: (x, z) => jogo.janela.fogo.nAtivos > 0 && jogo.chao.queimando(x, z),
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
    semPlanta: (x, z) => jogo.chao.apoio(x, z) !== 'chao' || (jogo.janela.edicoes.length > 0 && fundoDeCratera(jogo.chao.crateras(), x, z))
      || encostaSemPlanta(x, z, semente(), (a, b) => jogo.chao.visivel(a, b)),
    tronco: (x, z, raio) => troncoDoEsquilo(copas, x, z, raio, (c, i) => arvoreReal({ x: c.x, z: c.z, raio: raioDoTroncoEmPe(c.porte) }, i)),
  };
  function arvoreReal(t: TroncoCena, i: number): TroncoCena {
    const asset = assetFloraAtual(), arvores = jogo.janela.cena.vegetacao.arvores;
    if (!asset) return t;
    const a = arvores[i] && arvores[i].x === t.x && arvores[i].z === t.z ? arvores[i] : arvores.find((v) => v.x === t.x && v.z === t.z);
    return a ? { ...t, galho: galhoDaArvore(asset, a) ?? undefined, casca: cascaDaArvore(asset, a, semente(), mundoCena.altura) } : t;
  }
  const ventoMicro: VentoMicro = (x, z) => {
    pontoVento.x = x; pontoVento.y = z;
    const r = jogo.vento.rajada(pontoVento), s = sopro[5] > 0 ? soproEm(sopro, x, z) : SEM_SOPRO;
    saidaVento.x = rumo.x * r + s.x; saidaVento.z = rumo.y * r + s.z;
    return saidaVento;
  };
  function contexto(): ContextoMicro {
    const e = jogo.tempo.estado(), fr = fracaoDoAno(e);
    if (fracao !== null) {
      let d = fr - fracao;
      if (d < 0) d += 1;
      if (d < 0.5) dias += d * e.diasPorAno;
    }
    fracao = fr;
    return { estacao: e.estacao, noite: e.luzSolar < 0.15, dias, come: (esp) => jogo.sobrevivencia.comeMicro(esp),
      comFome: jogo.sobrevivencia.comFome(), clima: condicoesDoClima(jogo.clima.agora) };
  }

  return {
    nome: 'fauna',
    // --- ganchos --------------------------------------------------------------------------------------
    aquecer() {
      micro = criarMicrofaunaView(jogo.palco, semente());
      perigo = criarPerigoView(jogo.palco, jogo.sobrevivencia, semente());
      const g = jogo.folhagem.grama;
      cena = criarCenarioVivoView(jogo.palco, semente(), g
        ? { wind: jogo.folhagem.wind, porte: g.uniforms as unknown as UniformesVentoPorte } : undefined);
      const l = jogo.chao.local(jogo.corpo.pos);
      cena.antecipar(l.x, l.y, jogo.tempo.estado().posicaoEstacao, mundoCena);
    },
    rebase(dx, dz) { for (const a of reativos) { a.pos.x -= dx * PX; a.pos.y -= dz * PX; } },
    troca(t) {
      trocas.push(retangulos(t)); // só os números: guardar `t` prenderia a janela velha até o cenário rodar
      if (jogo.janela.edicoes.length) micro?.chaoMudou();
    },
    mudou(m) {
      if (m.tipo === 'copas') {
        copas = m.lista;
        cena?.troncosMudaram(m.troca && retangulos(m.troca));
        micro?.sim.copasMudaram(mundoMicro);
      } else if (m.tipo === 'relevo') {
        cena?.chaoMudou(m.onde);
        micro?.chaoMudou();
      }
      // 'copas_do_fogo' é ignorado de propósito: o tronco queimado segue de pé (main 1868).
    },
    tela: 'nada depende do tamanho; o alcance da vista (VISTA_LARGA) as três sims leem de um global',
    gravar: 'nada vai ao save (sim/salvar_vida)',

    // --- momentos, na ordem do quadro -----------------------------------------------------------------
    /** ANTES da janela. Lê `escondida` do quadro ANTERIOR. */
    passoDoPerigo(q: Quadro) {
      if (q.pausa || !perigo) return; // `sim` 0 não basta: ver achado da pausa
      const { corpo, chao, sobrevivencia, toque } = jogo, l = chao.local(corpo.pos), marcada = toque.comidaMarcada;
      const golpe = perigo.quadro(q.sim, {
        x: l.x, z: l.y, correndo: corpo.correndo(), noAr: corpo.noAr() && !corpo.naEncostaPulando(), invencivel: corpo.invencivel(),
        escondido: chao.funduraDela(l.x, l.y) >= Math.max(chao.nadoDela(), perigoDadosJson.cacadores.saidas.terreno.agua_m),
        corridaMax: corridaMaxima(corpo.velocidade, sobrevivencia.fatorCorrida(), SPRINT, PX),
        abrigada: escondida, profAgua: chao.fundura(l.x, l.y), naPonte: chao.ponte(l.x, l.y) !== null, porte: corpo.porte,
        fruto: marcada && corpo.marcaId === marcada.id ? marcada : null,
      }, mundoDoPerigo);
      if (golpe) corpo.levarGolpe({ x: golpe.dx, y: golpe.dz }, golpe.metros * PX, 0.25);
      mordidaDelaS = Math.max(0, mordidaDelaS - q.sim);
      for (const esp of CACADORES) {
        if (corpo.marcaId !== idDe(esp) || mordidaDelaS > 0 || corpo.emDeslocamento() || corpo.noAr() || corpo.atordoado() || sobrevivencia.dormindo()) continue;
        const b = perigo.bicho(esp);
        if (!b || Math.hypot(b.x - l.x, b.z - l.y) > MORDIDA.mordida_m) continue;
        mordidaDelaS = MORDIDA.mordida_s;
        const comFome = sobrevivencia.mordida();
        perigo.ferir(esp, 'mordida', (comFome ? 1 : 0.5) * sobrevivencia.fatorDano());
      }
    },
    /** ANTES da janela e também na pausa: a primeira metade de `quadroDaMarca`. */
    alvos() {
      for (const [i, quem] of QUEM.entries()) {
        const b = perigo?.bicho(quem);
        if (b) reativos[i].pos = jogo.chao.px(b.x, b.z);
      }
      sincronizarAlvos(jogo.alvos.lista, reativos);
    },
    /** DEPOIS da janela e dos eventos do corpo. */
    passoDaMicro(q: Quadro) {
      if (q.pausa || !micro) return;
      espera.quadro(q.sim);
      const { corpo, chao, fatos } = jogo, l = chao.local(corpo.pos), parada = !corpo.emDeslocamento();
      ctx = contexto();
      if ((escondidaS -= q.sim) <= 0) { escondidaS = 0.5; escondida = parada && chao.abrigo(l.x, l.y); }
      const pouso = fatos.corpo.includes('bote:pouso') ? { x: l.x, z: l.y } : null;
      if (pouso) fatos.abalar({ tipo: 'bote', x: l.x, z: l.y });
      else if (fatos.corpo.includes('pulo:off')) fatos.abalar({ tipo: 'pouso', x: l.x, z: l.y });
      const s = jogo.sopro.doBote;
      if (s) dadosDoSopro(sopro, s.a, s.b, s.idade, s.forca);
      else sopro[5] = 0;
      rumo = jogo.vento.direcao(l);
      ela = { x: l.x, z: l.y, movendo: !parada, correndo: corpo.correndo(), noAr: corpo.noAr(), nadando: chao.nadando(), escondida,
        alcanceAlto: (acoesJson.pular.altura * corpo.fatorPulo) / PX + DEFS_MICRO.captura.alcance_corpo_m * corpo.porte };
      for (const c of micro.quadro(q.sim, ela, ctx, mundoMicro, pouso, extra())) jogo.sobrevivencia.comerMicro(c.esp);
    },
    /** DEPOIS da micro (usa `ctx`, `ela` e quem foge neste quadro). */
    passoDoCenario(q: Quadro) {
      if (q.pausa || !cena || !micro || !ctx || !ela) return;
      for (const t of trocas.splice(0)) cena.janelaMudou(t, jogo.streaming.lajesMudadas());
      fugindo.length = 0;
      for (const b of micro.sim.bichos.values()) if (b.estado === 'fugindo' && !b.saindo) fugindo.push(b);
      cena.quadro(q.sim, ela, { posicao: jogo.tempo.estado().posicaoEstacao, noite: ctx.noite, clima: ctx.clima }, mundoCena, fugindo, extra());
      jogo.medicao.etapa('vida_plantas', cena.plantasMs());
    },
    /** DEPOIS do cenário e também na pausa: o que ela acertou só aparece no quadro seguinte. */
    golpes() {
      const { fatos, corpo, chao, sobrevivencia } = jogo;
      if (fatos.corpo.includes('bote:acerto:' + idDe('presa'))) perigo?.esbarrao('presa', 0, 0, 0);
      for (const esp of CACADORES) for (const g of golpesDela(fatos.corpo, idDe(esp), fatos.tiroComElemento)) perigo?.ferir(esp, g, sobrevivencia.fatorDano());
      if (fatos.corpo.some((e) => e.startsWith('rosnado:'))) { const l = chao.local(corpo.pos); perigo?.rosnado(l.x, l.y); }
    },

    // --- consultas ------------------------------------------------------------------------------------
    /** O corpo chama no MEIO do passo fixo dele, com o contexto do quadro anterior. */
    alvoDoBote(de, dir, alcancePx) {
      if (!micro || !ctx) return null;
      const m = jogo.chao.local(de), a = micro.alvoDoBote({ x: m.x, z: m.y }, { x: dir.x, z: dir.y }, alcancePx / PX, ctx);
      return a ? jogo.chao.px(a.x, a.z) : null;
    },
    bicho: (quem) => perigo?.bicho(quem) ?? null,
    ondas: (agora) => micro?.ondas(agora) ?? [],
    bichos: () => micro?.sim.bichos.values() ?? [],
    estado: () => ({ perigo: perigo?.estado(), micro: micro?.estado(), cenario: cena?.estado() }),
    /** Para `montarAlvos` (o dono da lista), no boot e a cada troca. */
    reativos: reativos as readonly AlvoReativo[],

    // --- pedidos (os botões de ⚙) ----------------------------------------------------------------------
    chamarMicro(): number { const l = jogo.chao.local(jogo.corpo.pos); return micro?.chamar(l.x, l.y, mundoMicro) ?? 0; },
    chamarCena(noite: boolean): number { const l = jogo.chao.local(jogo.corpo.pos); return cena?.chamar(l.x, l.y, mundoCena, noite) ?? 0; },
    chamarBichos(): void { perigo?.chamar(); },
    predadorPerto(): void { perigo?.predadorPerto(); },
    trazer(esp: 'carnivoro' | 'herbivoro'): boolean { return !!perigo?.trazer(esp); },
  } satisfies Sistema & FaunaLida & Record<string, unknown>;

  function extra() {
    return { abalos: jogo.fatos.abalos, vento: ventoMicro, adiar: jogo.janela.quadrosDaTroca === 0 };
  }
}

function retangulos(t: Troca): TrocaDeJanela {
  return { antes: t.antes.origem, agora: t.agora.origem, largura: t.agora.mapa.largura, altura: t.agora.mapa.altura };
}
export type Fauna = ReturnType<typeof criarFauna>;
