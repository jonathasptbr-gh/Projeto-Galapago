// Marcadores preenchidos pelo build: mudam quando código OU assets mudam.
const CACHE_PREFIX = 'galapago-web-';
const CACHE = CACHE_PREFIX + '__GALAPAGO_BUILD__';
const PRECACHE = __GALAPAGO_PRECACHE__;
const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope).href;
const arquivos = new Set(PRECACHE.map((nome) => new URL(nome, scope).pathname));

self.addEventListener('install', (event) => {
  // Só instala se a cópia offline inteira for obtida. Não força atualização
  // no meio da partida: o worker novo espera as abas antigas fecharem.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(
    PRECACHE.map((nome) => new Request(new URL(nome, scope).href, { cache: 'reload' }))
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      // Nunca apagar caches de outros projetos no mesmo domínio.
      if (nome !== CACHE && (nome.startsWith(CACHE_PREFIX) || nome === 'galapago-port-v1')) {
        await caches.delete(nome);
      }
    }
    await self.clients.claim();
  })());
});

async function redePrimeiro(request, chave, navegacao) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    // Corpo vazio com 200 (o Pages já serviu o Lobo.glb assim depois de um
    // deploy, 2026-12-13, e o GLTFLoader quebra no boot): nenhum arquivo do
    // jogo é vazio, então vale a cópia guardada, e o vazio não a substitui.
    if (response.ok && !navegacao && (await response.clone().arrayBuffer()).byteLength === 0) {
      return (await cache.match(chave)) || response;
    }
    if (response.ok) {
      // Uma falha de quota não deve impedir a resposta que veio da rede.
      try { await cache.put(chave, response.clone()); } catch {}
      return response;
    }
    return (await cache.match(chave)) || response;
  } catch (error) {
    const offline = (await cache.match(chave)) || (navegacao ? await cache.match(index) : null);
    if (offline) return offline;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const navegacao = request.mode === 'navigate';
  const versao = url.pathname === new URL('version.json', scope).pathname;
  if (!navegacao && !arquivos.has(url.pathname) && !versao) return;
  // Canonicalizar evita uma entrada de cache por semente/consulta.
  const chave = navegacao ? index : new URL(url.pathname, scope).href;
  if (navegacao || !url.pathname.startsWith(new URL('assets/', scope).pathname)) {
    // Dados/modelo/manifest/ícones: rede primeiro; offline usa a versão local.
    event.respondWith(redePrimeiro(request, chave, navegacao));
  } else {
    // Bundles têm nome com hash; já estão no precache desta versão.
    event.respondWith((async () => {
      const hit = await (await caches.open(CACHE)).match(chave);
      return hit || redePrimeiro(request, chave, false);
    })());
  }
});
