// Service worker do Galápago (C-L4): cache POR CONTEÚDO.
//
// O build preenche os marcadores: a revisão (muda quando qualquer byte muda e
// faz o navegador instalar esta versão), o mapa `caminho → hash` de cada
// arquivo e a lista do que é sob demanda (só uma qualidade usa).
//
// - Um cache só e persistente (`galapago-web-arquivos`). A chave de cada
//   arquivo é a URL com `?v=<hash>` (os `assets/` já têm hash no nome). A
//   versão nova baixa SÓ os arquivos cujo hash ainda não está guardado; o
//   resto é reaproveitado. Todo corpo guardado é conferido pelo hash.
// - A página pede os dados com `?v=<hash>` (`src/arquivos.ts`): cada versão
//   recebe os SEUS bytes, nunca o dado de outra.
// - Navegação: rede primeiro (a versão publicada abre ao recarregar); sem
//   rede, o index.html desta versão, que conversa com os arquivos dela.
// - Não toca no localStorage (o save).
const CACHE_PREFIX = 'galapago-web-';
const CACHE = CACHE_PREFIX + 'arquivos';
const VERSAO = '__GALAPAGO_BUILD__';
/** @type {Record<string, string>} */
const ARQUIVOS = __GALAPAGO_PRECACHE__;
/** @type {string[]} */
const SOB_DEMANDA = __GALAPAGO_SOB_DEMANDA__;
const CABECALHO_HASH = 'x-galapago-sha';
const scope = new URL(self.registration.scope);
const ASSETS = new URL('assets/', scope).pathname;
/** pathname → { nome, hash } dos arquivos desta versão. */
const porCaminho = new Map(Object.entries(ARQUIVOS).map(([nome, hash]) => [new URL(nome, scope).pathname, { nome, hash }]));
const sobDemanda = new Set(SOB_DEMANDA);

/** A chave no cache: os bundles têm hash no nome; o resto leva `?v=<hash>`. */
function chaveDe(nome, hash) {
  const url = new URL(nome, scope);
  return url.pathname.startsWith(ASSETS) ? url.href : `${url.href}?v=${hash}`;
}

async function hashDe(corpo) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', corpo));
  let s = '';
  for (let i = 0; i < 8; i++) s += d[i].toString(16).padStart(2, '0');
  return s;
}

function respostaGuardada(corpo, origem, hash) {
  const headers = new Headers();
  const tipo = origem.headers.get('content-type');
  if (tipo) headers.set('content-type', tipo);
  headers.set(CABECALHO_HASH, hash);
  return new Response(corpo, { status: 200, statusText: 'OK', headers });
}

/** Já guardado com este hash? (o cabeçalho é o hash conferido ao guardar). */
async function guardado(cache, chave, hash) {
  const r = await cache.match(chave);
  return Boolean(r && r.headers.get(CABECALHO_HASH) === hash);
}

/**
 * Migração da versão antiga do SW (um cache por build, chaves sem `?v`): se o
 * corpo guardado lá tem o mesmo hash, copia em vez de baixar de novo.
 */
async function deCacheAntigo(cache, nome, hash) {
  const url = new URL(nome, scope).href;
  for (const antigo of await caches.keys()) {
    if (antigo === CACHE || !(antigo.startsWith(CACHE_PREFIX) || antigo === 'galapago-port-v1')) continue;
    const r = await (await caches.open(antigo)).match(url);
    if (!r) continue;
    const corpo = await r.arrayBuffer();
    if (corpo.byteLength && (await hashDe(corpo)) === hash) {
      await cache.put(chaveDe(nome, hash), respostaGuardada(corpo, r, hash));
      return true;
    }
  }
  return false;
}

/** Baixa um arquivo desta versão, confere o hash e guarda. */
async function baixar(cache, nome, hash) {
  const chave = chaveDe(nome, hash);
  // `?v=` também fura caches HTTP/CDN que ainda tenham a cópia anterior.
  const resposta = await fetch(`${new URL(nome, scope).href}?v=${hash}`, { cache: 'no-cache' });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${nome}`);
  const corpo = await resposta.arrayBuffer();
  const lido = await hashDe(corpo);
  // O servidor já tem outra versão (deploy no meio): a instalação falha e o
  // navegador tenta de novo na próxima checagem, sem misturar versões.
  if (lido !== hash) throw new Error(`${nome}: conteúdo ${lido} não é o da versão (${hash})`);
  await cache.put(chave, respostaGuardada(corpo, resposta, hash));
}

/** Um arquivo pronto no cache: já guardado, copiado do cache antigo ou baixado. */
async function garantir(cache, nome, hash) {
  if (await guardado(cache, chaveDe(nome, hash), hash)) return;
  if (await deCacheAntigo(cache, nome, hash)) return;
  await baixar(cache, nome, hash);
}

async function emParalelo(itens, n, f) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (i < itens.length) await f(itens[i++]);
  }));
}

self.addEventListener('install', (event) => {
  // Só instala com a cópia offline obrigatória inteira e conferida. Não força
  // a troca no meio da partida: o worker novo espera as abas antigas fecharem.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const obrigatorios = Object.entries(ARQUIVOS).filter(([nome]) => !sobDemanda.has(nome));
    await emParalelo(obrigatorios, 4, ([nome, hash]) => garantir(cache, nome, hash));
    // Sob demanda que este aparelho já usava (a copa T3 na alta): a versão
    // nova dele vem junto, para o offline continuar igual. Falha não impede.
    const usados = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    for (const nome of SOB_DEMANDA) {
      const hash = ARQUIVOS[nome];
      if (hash && usados.has(new URL(nome, scope).pathname)) {
        try { await garantir(cache, nome, hash); } catch {}
      }
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // As abas da versão anterior já fecharam: o que não é desta versão sai.
    const validas = new Set(Object.entries(ARQUIVOS).map(([nome, hash]) => chaveDe(nome, hash)));
    const cache = await caches.open(CACHE);
    for (const r of await cache.keys()) if (!validas.has(r.url)) await cache.delete(r);
    for (const nome of await caches.keys()) {
      // Nunca apagar caches de outros projetos no mesmo domínio.
      if (nome !== CACHE && (nome.startsWith(CACHE_PREFIX) || nome === 'galapago-port-v1')) {
        await caches.delete(nome);
      }
    }
    await self.clients.claim();
  })());
});

/**
 * Pela rede, guardando se o corpo confere com o hash esperado (`esperado`
 * nulo: um bundle com hash no nome, guardado com o hash lido). Corpo que não
 * confere vai à página, mas não ao cache.
 */
async function daRede(request, chave, esperado) {
  const resposta = await fetch(request, { cache: 'no-cache' });
  if (!resposta.ok) return resposta;
  const corpo = await resposta.clone().arrayBuffer();
  if (!corpo.byteLength) return resposta;
  const lido = await hashDe(corpo);
  if (esperado === null || lido === esperado) {
    // Uma falha de quota não deve impedir a resposta que veio da rede.
    try { await (await caches.open(CACHE)).put(chave, respostaGuardada(corpo, resposta, lido)); } catch {}
  }
  return resposta;
}

async function doCacheOuRede(request, chave, esperado) {
  const hit = await (await caches.open(CACHE)).match(chave);
  if (hit) return hit;
  return daRede(request, chave, esperado);
}

async function navegar(request) {
  try {
    return await fetch(request, { cache: 'no-cache' });
  } catch (error) {
    const hash = ARQUIVOS['index.html'];
    const offline = hash && await (await caches.open(CACHE)).match(chaveDe('index.html', hash));
    if (offline) return offline;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith(navegar(request));
    return;
  }
  const v = url.searchParams.get('v');
  if (v && /^[0-9a-f]{16}$/.test(v)) {
    // A página disse qual conteúdo quer: o guardado com esse hash (de qualquer
    // versão), ou a rede, guardando só se os bytes conferem.
    event.respondWith(doCacheOuRede(request, `${url.origin}${url.pathname}?v=${v}`, v));
    return;
  }
  if (url.pathname.startsWith(ASSETS)) {
    // Bundle com hash no nome: imutável.
    event.respondWith(doCacheOuRede(request, url.origin + url.pathname, porCaminho.get(url.pathname)?.hash ?? null));
    return;
  }
  const meu = porCaminho.get(url.pathname);
  // Manifesto, ícones e outros pedidos sem `?v`: a cópia desta versão.
  if (meu) event.respondWith(doCacheOuRede(request, chaveDe(meu.nome, meu.hash), meu.hash));
});

// Só para leitura em testes e no `?debug=1` (qual versão do SW está ativa).
self.addEventListener('message', (event) => {
  if (event.data === 'galapago-versao') event.source?.postMessage({ galapagoVersao: VERSAO });
});
