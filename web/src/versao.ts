/**
 * Versão do jogo `0.S.P` (cálculo em `build/versao.ts`, injetada pelo `define`
 * do Vite). Fica nas opções (`#versaoInfo`; `#version` nos detalhes de ⚙ só com aviso de versão nova, R15b) e na
 * abertura, para o operador saber qual build está jogando. Nos testes
 * (Vitest, sem `define`) vale `0.0.dev`.
 */
declare const __GALAPAGO_VERSAO__: string | undefined;
/** A última estável quando este build foi feito; `null` antes da primeira. */
declare const __GALAPAGO_ESTAVEL__: string | null | undefined;

export const VERSAO: string = typeof __GALAPAGO_VERSAO__ === 'string' ? __GALAPAGO_VERSAO__ : '0.0.dev';

const ESTAVEL: string | null = typeof __GALAPAGO_ESTAVEL__ === 'string' ? __GALAPAGO_ESTAVEL__ : null;

/** `0.1.9 · última estável 0.1.7`; sem estável conhecida, só a versão. */
export function textoDaVersao(estavel: unknown, atual: string = VERSAO): string {
  if (typeof estavel !== 'string' || !/^0\.\d+\.\d+$/.test(estavel)) return atual;
  return estavel === atual ? `${atual} · estável` : `${atual} · última estável ${estavel}`;
}

/** Versão publicada mais nova que a em jogo, se o `version.json` do site disser. */
export function versaoNova(publicada: unknown, atual: string = VERSAO): string | null {
  if (typeof publicada !== 'string' || publicada === atual) return null;
  const p = /^0\.(\d+)\.(\d+)$/.exec(publicada);
  const a = /^0\.(\d+)\.(\d+)$/.exec(atual);
  if (!p || !a) return null;
  const [ps, pp, as, ap] = [p[1], p[2], a[1], a[2]].map(Number);
  return ps > as || (ps === as && pp > ap) ? publicada : null;
}

const INTERVALO_MS = 10 * 60 * 1000;

function escrever(nova: string | null, estavel: unknown = ESTAVEL): void {
  const texto = textoDaVersao(estavel);
  const canto = document.getElementById('version');
  if (canto) {
    canto.textContent = nova ? `v${VERSAO} · nova ${nova}` : `v${VERSAO}`;
    canto.classList.toggle('desatualizada', nova !== null);
  }
  // R15b: o canto foi para dentro de ⚙; no topo, um ponto no ⚙ avisa.
  document.getElementById('config')?.classList.toggle('desatualizada', nova !== null);
  const info = document.getElementById('versaoInfo');
  if (info) info.textContent = `VERSÃO ${texto.toUpperCase()}`;
  const abertura = document.getElementById('aberturaVersao');
  if (abertura) abertura.textContent = `versão ${texto}`;
  const botao = document.getElementById('versaoAtualizar') as HTMLButtonElement | null;
  if (botao) {
    botao.hidden = nova === null;
    if (nova) botao.textContent = `ATUALIZAR PARA ${nova}`;
  }
}

/** Pergunta ao site qual versão está publicada (o SW busca a rede primeiro). */
async function conferirPublicada(): Promise<void> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const dados = (await r.json()) as { versao?: unknown; estavel?: unknown };
    // O site pode já saber que a versão em jogo passou em tudo.
    escrever(versaoNova(dados.versao), dados.estavel ?? ESTAVEL);
  } catch {
    /* offline: fica a versão em jogo, sem aviso */
  }
}

/** Recarrega pela rede: `nova` diz ao service worker para esperar a versão publicada, mesmo com sinal lento (`sw.js`). */
function atualizar(): void {
  const url = new URL(location.href);
  url.searchParams.set('nova', '1');
  location.replace(url);
}

/** Mostra a versão e, no build publicado, avisa quando há uma mais nova. */
export function iniciarVersao(): void {
  escrever(null);
  document.getElementById('versaoAtualizar')?.addEventListener('click', atualizar);
  if (!import.meta.env.PROD || VERSAO.endsWith('.dev')) return;
  setTimeout(() => void conferirPublicada(), 5000);
  setInterval(() => {
    if (document.visibilityState === 'visible') void conferirPublicada();
  }, INTERVALO_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void conferirPublicada();
  });
}
