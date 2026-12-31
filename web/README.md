# Galápago — web

Versão oficial em TypeScript + three.js, mobile-first e PWA. O jogo usa a
janela procedural em chunks; [`main.ts`](src/main.ts) integra a
[simulação pura](src/sim/) à cena, entrada e HUD.

```bash
pnpm install
pnpm dev
pnpm test
pnpm build
```

No celular, rode `pnpm dev --host 0.0.0.0` e abra
`http://<ip-do-host>:5173/` na rede local. Na raiz do repositório,
`tools/testes.sh` fecha documentação, testes e build. Detalhes de execução,
smoke e publicação em [guia web](../docs/guias/web.md).

- [Mundo e relevo](../docs/guias/mundo.md)
- [Flora e oficina](../docs/guias/flora.md), [árvores](../docs/guias/arvores.md)
- [Desenho](../docs/guias/render.md) e [sombra](../docs/guias/sombra.md)
- [Rios](../docs/guias/rios.md), [água](../docs/guias/agua.md) e [beira](../docs/guias/beira.md)
- [Criatura e gestos](../docs/guias/criatura.md)
- [Câmera](../docs/guias/camera.md)
- [Fauna](../docs/guias/fauna.md)
- [Roadmap](../docs/ROADMAP.md)
