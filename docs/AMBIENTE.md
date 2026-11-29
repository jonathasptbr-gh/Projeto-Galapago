# Ambiente de trabalho (o celular do operador, DSH em proot)

> **Histórico:** o Godot foi removido como engine/produto em 2026-11-29. Este documento fica como registro; o fluxo atual é [`WEB`](WEB.md).

Medido em 2026-11-20. O `tools/estado.sh` confere o que importa.

| item | valor |
|---|---|
| sistema | Ubuntu 24.04 em proot, aarch64, root |
| clone | `~/workspaces/Projeto-Galapago` |
| Godot | 4.7.2 arm64 em `~/.local/share/godot/`, link `~/.local/bin/godot` — **`~/.local/bin` não está no PATH** dos shells do agente; os scripts caem para ele, e `$GODOT` sobrepõe |
| API do Godot | cache `~/.cache/galapago/godot-api-4.7.2/` (gerado por `tools/godot-api.sh`) |
| oráculo | `xvfb`, `libgl1-mesa-dri` (apt); modo `previa` (Compatibility) com driver **softpipe**. `mesa-vulkan-drivers` instalado (lavapipe), mas o Vulkan **cai com sinal 4** aqui: modo `vulkan` só no CI ([`ORACULO`](ORACULO.md)) |
| JDK | OpenJDK 17 (apt; `keytool`). O `dpkg` só configura o Java com `/usr/share/man/man1` existente — imagem enxuta: `mkdir -p /usr/share/man/man1` antes |
| Android SDK | **não há** — APK só no CI (job `apk`); baixar com `node tools/baixar-apk.mjs` |
| git | auth por `http.https://github.com/.extraHeader` global (ver o `AGENTS.md` da máquina); `core.trustctime false` no clone |
| temporários | `~/tmp` (não `/tmp`) |
| Pillow | `pip install pillow` (inspeção de PNG em script) |
| PixelLab | MCP `mcp__pixellab__*`; chave em `refs.PIXELLAB_TOKEN`; ver `docs/ARTE.md` |

## Reinstalar o Godot

```bash
# baixar Godot_v4.7.2-stable_linux.arm64.zip da Release 4.7.2-stable
# (github.com/godotengine/godot), descompactar em ~/.local/share/godot/ e:
ln -sf ~/.local/share/godot/Godot_v4.7.2-stable_linux.arm64 ~/.local/bin/godot
apt-get install -y xvfb libgl1-mesa-dri
```

A versão do Godot é a MESMA aqui e no CI (`GODOT_VERSION` no `ci.yml`): subir
uma exige subir a outra no mesmo lote.
