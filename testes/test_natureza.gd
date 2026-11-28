extends "res://testes/caso.gd"
## Construção headless: nenhuma imagem, janela ou GPU é necessária.
const Malhas := preload("res://jogo/mundo3d/natureza/malhas.gd")
const Natureza := preload("res://sim/natureza.gd")
const Mapa := preload("res://jogo/mundo3d/natureza/mapa.gd")
## lado da máscara de silhueta (ocupação das folhas)
const MASCARA := 48


func _validar(m: ArrayMesh, nome: String) -> void:
	igual(m.get_surface_count(), 1, nome + ": uma superfície")
	var a := m.surface_get_arrays(0)
	var vs: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
	var ns: PackedVector3Array = a[Mesh.ARRAY_NORMAL]
	var cs: PackedColorArray = a[Mesh.ARRAY_COLOR]
	checar(vs.size() > 0 and vs.size() % 3 == 0, nome + ": triângulos completos")
	igual(ns.size(), vs.size(), nome + ": normais completas")
	igual(cs.size(), vs.size(), nome + ": cores completas")
	var invalidos := 0
	var degenerados := 0
	var invertidos := 0
	for i in range(vs.size()):
		if not vs[i].is_finite() or not ns[i].is_finite() or absf(ns[i].length() - 1.0) > 0.001:
			invalidos += 1
		if not is_finite(cs[i].r) or not is_finite(cs[i].g) or not is_finite(cs[i].b):
			invalidos += 1
	for i in range(0, vs.size(), 3):
		var cruz := (vs[i + 1] - vs[i]).cross(vs[i + 2] - vs[i])
		if cruz.length_squared() < 1e-18:
			degenerados += 1
		if cruz.dot(ns[i] + ns[i + 1] + ns[i + 2]) >= 0.0:
			invertidos += 1
	igual(invalidos, 0, nome + ": valores finitos e normais unitárias")
	igual(degenerados, 0, nome + ": sem triângulos degenerados")
	igual(invertidos, 0, nome + ": winding horário coerente com normais")
	var indices: Variant = a[Mesh.ARRAY_INDEX]
	if indices != null:
		for indice in indices:
			checar(indice >= 0 and indice < vs.size(), nome + ": índice dentro da malha")
	var caixa := m.get_aabb()
	checar(caixa.size.x > 0.0 and caixa.size.y > 0.0 and caixa.size.z > 0.0, nome + ": AABB positivo")


func _malha(especie: String, semente: int, variante := 0) -> Dictionary:
	var s := semente + variante * 101
	match especie:
		"figueira":
			return Malhas.figueira(s)
		"emergente":
			return Malhas.emergente(s)
		"arvoreta":
			return Malhas.arvoreta(s)
		"palmeira":
			return Malhas.palmeira(s)
		_:
			return Malhas.arvore(s)


## Silhueta de ocupação 48×48 das folhas, normalizada pela altura: x ∈ [-h, h]
## e y ∈ [0, h]. Serve para medir se dois portes são o MESMO desenho ou não.
func _mascara(m: ArrayMesh) -> PackedByteArray:
	var vs: PackedVector3Array = m.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
	var h := m.get_aabb().end.y
	var out := PackedByteArray()
	out.resize(MASCARA * MASCARA)
	for v in vs:
		var u := int(floor((v.x / (2.0 * h) + 0.5) * MASCARA))
		var w := int(floor((v.y / h) * MASCARA))
		if u >= 0 and u < MASCARA and w >= 0 and w < MASCARA:
			out[w * MASCARA + u] = 1
	return out


func _iou(a: PackedByteArray, b: PackedByteArray) -> float:
	var inter := 0
	var uni := 0
	for i in range(a.size()):
		if a[i] == 1 or b[i] == 1:
			uni += 1
		if a[i] == 1 and b[i] == 1:
			inter += 1
	return float(inter) / maxf(1.0, uni)


func test_familias_geometria_valida_e_folhas_recortadas() -> void:
	for seed_local in [11, 112, 213, 314]:
		var arvore := Malhas.arvore(seed_local)
		_validar(arvore["madeira"], "ramos")
		_validar(arvore["folhas"], "folhas")
		_validar(arvore["sombra"], "proxy copa")
		checar(arvore["sombra"].surface_get_array_len(0) * 5 < arvore["folhas"].surface_get_array_len(0), "proxy <1/5 das folhas completas")
		checar(arvore["folhas"].get_aabb().grow(0.00001).encloses(arvore["sombra"].get_aabb()), "proxy dentro da copa desta variante")
		_validar(Malhas.samambaia(seed_local), "samambaia")
		_validar(Malhas.sub_bosque(seed_local), "sub-bosque")
		_validar(Malhas.capim(seed_local), "capim")
		_validar(Malhas.rocha(seed_local), "rocha")
		_validar(Malhas.tronco(seed_local), "tronco caído")
		var madeira: ArrayMesh = arvore["madeira"]
		var folhas: ArrayMesh = arvore["folhas"]
		checar(madeira.get_aabb().size.y > 8.0, "árvore com proporção esguia real")
		checar(folhas.surface_get_array_len(0) > 3000, "folhas individuais, não esfera de copa")
		# cada espécie e cada variante passam pela mesma validação de malha.
		for especie in ["figueira", "emergente", "arvoreta", "palmeira"]:
			for variante in range(int(Natureza.VARIANTES[especie])):
				var arv_e := _malha(especie, seed_local, variante)
				var etiqueta := "%s v%d s%d" % [especie, variante, seed_local]
				_validar(arv_e["madeira"], etiqueta + " madeira")
				_validar(arv_e["folhas"], etiqueta + " folhas")
				_validar(arv_e["sombra"], etiqueta + " proxy")
				checar(arv_e["sombra"].surface_get_array_len(0) * 5
					< arv_e["folhas"].surface_get_array_len(0),
					etiqueta + ": proxy <1/5 das folhas completas")
				checar(arv_e["folhas"].get_aabb().grow(0.00001).encloses(
					arv_e["sombra"].get_aabb()), etiqueta + ": proxy dentro da copa")
	# folhas opacas (sem ALPHA: nada de overdraw de cards transparentes)
	var mat := Malhas.material(true)
	igual(mat.shader, Malhas.FOLHA, "folhas com o shader de folha (duas faces)")
	checar(not mat.shader.code.contains("ALPHA"), "folhas sem canal alfa")
	checar(not Malhas.NATURAL.code.contains("ALPHA"), "sólidos sem canal alfa")
	checar(Malhas.material() != Malhas.material(), "material novo a cada chamada (foco por mapa)")


func test_proxy_tem_faces_para_fora_de_cada_massico_foliar() -> void:
	for simples in [false, true]:
		var m: ArrayMesh = Malhas.arvore(500, simples)["sombra"]
		var arr := m.surface_get_arrays(0)
		var vs: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var ns: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
		for inicio in range(0, vs.size(), 24): # 8 triângulos por octaedro
			var menor := vs[inicio]
			var maior := menor
			for i in range(inicio, inicio + 24):
				menor = menor.min(vs[i])
				maior = maior.max(vs[i])
			var centro := (menor + maior) * 0.5
			for i in range(inicio, inicio + 24, 3):
				var face := (vs[i] + vs[i + 1] + vs[i + 2]) / 3.0
				checar(ns[i].dot(face - centro) > 0.0, "face externa, não casca invertida")


func test_seed_geometria_reproduzivel_e_diversa() -> void:
	for especie in Natureza.ESPECIES:
		var a: ArrayMesh = _malha(especie, 81)["folhas"]
		var b: ArrayMesh = _malha(especie, 81)["folhas"]
		var c: ArrayMesh = _malha(especie, 82)["folhas"]
		igual(a.surface_get_arrays(0), b.surface_get_arrays(0),
			especie + ": mesma seed = geometria e cores idênticas")
		checar(a.surface_get_arrays(0) != c.surface_get_arrays(0),
			especie + ": outra seed muda silhueta")


func test_portes_da_tabela_e_silhuetas_distintas() -> void:
	# faixa da tabela do lote (altura, largura de copa), com folga de 15%.
	var faixas := {
		"mata": Vector4(8.4, 11.8, 5.5, 6.0),
		"figueira": Vector4(8.5, 10.5, 9.5, 11.5),
		"emergente": Vector4(13.0, 14.8, 4.6, 5.6),
		"arvoreta": Vector4(4.0, 6.2, 2.4, 3.4),
		# a coluna da palmeira traz 9–11 FOLHAS; a copa vem do leque de 2,0–2,8 m.
		"palmeira": Vector4(6.5, 9.0, 4.0, 5.6),
	}
	for especie in Natureza.ESPECIES:
		for variante in range(int(Natureza.VARIANTES[especie])):
			for s in [11, 112, 213, 314]:
				var arv := _malha(especie, s, variante)
				var madeira: ArrayMesh = arv["madeira"]
				var folhas: ArrayMesh = arv["folhas"]
				var altura := maxf(madeira.get_aabb().end.y, folhas.get_aabb().end.y)
				var caixa := folhas.get_aabb()
				var copa := maxf(caixa.size.x, caixa.size.z)
				var faixa: Vector4 = faixas[especie]
				checar(altura >= faixa.x * 0.85 and altura <= faixa.y * 1.15,
					"%s v%d s%d: altura %.2f fora de %.1f–%.1f" % [especie, variante, s,
						altura, faixa.x, faixa.y])
				checar(copa >= faixa.z * 0.85 and copa <= faixa.w * 1.15,
					"%s v%d s%d: copa %.2f fora de %.1f–%.1f" % [especie, variante, s,
						copa, faixa.z, faixa.w])
	# silhueta: máscara 48×48 das folhas, normalizada pela altura; cada porte
	# novo tem de ser OUTRO desenho, não um clone da mata alta.
	for s in [11, 112, 213, 314]:
		var base := _mascara(Malhas.arvore(s)["folhas"])
		for especie in ["figueira", "emergente", "arvoreta", "palmeira"]:
			var outra := _mascara(_malha(especie, s)["folhas"])
			var iou := _iou(base, outra)
			checar(iou < 0.70, "silhueta de %s distinta da mata (IoU %.2f < 0.70)" % [especie, iou])


func test_palmeira_tem_folhagem_de_leque_e_proxy_coerente() -> void:
	for s in [11, 112, 213, 314]:
		var arv := Malhas.palmeira(s)
		var folhas: ArrayMesh = arv["folhas"]
		var sombra: ArrayMesh = arv["sombra"]
		_validar(folhas, "palmeira folhas")
		_validar(sombra, "palmeira proxy")
		checar(folhas.surface_get_array_len(0) / 3 >= 900,
			"palmeira com folhagem de leque, não esqueleto")
		checar(sombra.surface_get_array_len(0) * 5 < folhas.surface_get_array_len(0),
			"proxy da palmeira <1/5 das folhas")
		checar(folhas.get_aabb().grow(0.00001).encloses(sombra.get_aabb()),
			"proxy da palmeira dentro do leque")
		checar(folhas.get_aabb().end.y > 6.0, "leque no alto do estipe")


func test_mapa_denso_batching_orcamento_e_reconstrucao() -> void:
	var mapa := Mapa.new()
	mapa.construir(500)
	# a ÁGUA DO RIACHO (Fase B) entra DEPOIS do construir, como no jogo
	mapa.montar_agua(Natureza.agua_mapa())
	var stats: Dictionary = mapa.estatisticas.duplicate()
	# o render headless não guarda as transformações da MultiMesh: o mapa as
	# registra (`registro`) e é dele que se lê a distribuição
	var registros: Dictionary = mapa.registro.duplicate(true)
	checar(stats["arvores"] >= 65, "mata densa, não meia dúzia de copas")
	checar(stats["instancias"] > 1000, "estratos com muitas plantas")
	# teto do mapa INTEIRO; com setores, a vista alta só desenha uma fração
	checar(stats["triangulos_instanciados"] < 720000, "limite de 720k triângulos instanciados")
	# o solo (passo 0,5 para a margem do riacho caber nas células) é ~68 mil
	checar(stats["vertices_armazenados"] < 200000, "malhas reutilizadas, não duplicadas por planta")
	# batching por FAMÍLIA e SETOR: poucas dezenas de famílias, cada uma em
	# setores (descarte por câmera), nunca um nó por planta
	checar(registros.size() < 30, "poucas famílias de malha")
	# 7 árvores × (tronco+folha) + moldura + 9 de sub-bosque + 3 rochas + troncos
	igual(registros.size(), 29, "29 famílias: 5 espécies em 7 variantes")
	checar(mapa.get_child_count() < 400, "batching: menos de 400 nós no mapa")
	checar(mapa.lotes.size() > registros.size(), "famílias divididas em setores")
	var por_familia := {}
	for lote in mapa.lotes:
		_validar(lote.multimesh.mesh, str(lote.name))
		var familia := str(lote.name).rsplit("_", true, 2)[0]
		checar(registros.has(familia), "%s pertence a uma família registrada" % lote.name)
		por_familia[familia] = int(por_familia.get(familia, 0)) + lote.multimesh.instance_count
	for familia in registros:
		igual(por_familia.get(familia, 0), registros[familia].size(), "%s: setores somam as instâncias" % familia)
		for t in registros[familia]:
			checar(t.origin.is_finite() and t.basis.determinant() > 0.0, "transformação válida")
	for no in mapa.get_children():
		if no is MeshInstance3D:
			_validar(no.mesh, str(no.name))
		# a água (Fase B) é um nó `Agua` com a fita (`Riacho`) e as poças
		# (`Pocas`): as malhas COM superfície passam pela MESMA validação e as
		# normais da água têm de apontar para cima (exterior físico). As poças
		# podem estar VAZIAS (nenhuma água dinâmica: só o rio), e aí não há
		# superfície para validar; a fita nunca pode estar vazia.
		if no.name == &"Agua":
			var nomes: Array[String] = []
			for filho in no.get_children():
				if filho is MeshInstance3D:
					nomes.append(str(filho.name))
					igual(filho.cast_shadow, GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,
						"%s não projeta sombra" % filho.name)
					if filho.mesh.get_surface_count() > 0:
						_validar(filho.mesh, str(filho.name))
						var ns_agua: PackedVector3Array = filho.mesh.surface_get_arrays(0)[Mesh.ARRAY_NORMAL]
						for normal_agua in ns_agua:
							checar(normal_agua.dot(Vector3.UP) > 0.999,
								"%s com exterior físico para cima" % filho.name)
					else:
						igual(filho.name, &"Pocas", "só as poças podem ficar vazias (sem água dinâmica)")
			checar("Riacho" in nomes, "a fita do riacho sob o nó Agua")
			checar("Pocas" in nomes, "as poças sob o nó Agua")
			var riacho := no.get_node_or_null("Riacho") as MeshInstance3D
			checar(riacho != null and riacho.mesh.get_surface_count() > 0, "a fita do rio nunca está vazia")
	mapa.construir(500)
	igual(mapa.estatisticas, stats, "reconstruir não acumula instâncias/triângulos")
	igual(mapa.registro, registros, "mesma seed = distribuição idêntica em TODOS os lotes")
	mapa.construir(501)
	checar(mapa.registro["Troncos_Mata_0"] != registros["Troncos_Mata_0"], "seed muda distribuição")
	print("  natureza medido (seed 500): ", JSON.stringify(stats))
	mapa.free()


func test_sombras_trocam_emissores_sem_reconstruir_nem_mudar_a_mata() -> void:
	var mapa := Mapa.new()
	mapa.construir(500)
	var reg: Dictionary = mapa.registro.duplicate(true)
	var stats: Dictionary = mapa.estatisticas.duplicate(true)
	var ids := []
	for lote in mapa.lotes:
		ids.append(lote.get_instance_id())
	igual(mapa.modo_sombras, Mapa.Sombras.COMPLETAS, "padrão preservado")
	igual(mapa.proxies.size(), mapa._copas.size(), "um proxy por lote de folhas/setor")
	checar(mapa.proxies.size() > 20, "inclui setores e moldura")
	for modo in [1, 2, 0, 1, 0]:
		mapa.definir_sombras(modo)
		igual(mapa.registro, reg, "mesmos transforms de TODAS as famílias")
		igual(mapa.estatisticas, stats, "mesma geometria visível")
		for i in mapa.lotes.size():
			igual(mapa.lotes[i].get_instance_id(), ids[i], "troca não reconstrói lote")
			checar(mapa.lotes[i].visible, "nenhum lote visível removido")
		for proxy in mapa.proxies:
			var copa: MultiMeshInstance3D = proxy.get_parent()
			igual(proxy.transform, Transform3D.IDENTITY, "proxy herda transform do lote")
			igual(proxy.multimesh.instance_count, copa.multimesh.instance_count, "mesmas instâncias do setor")
			igual(proxy.cast_shadow, GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY)
			igual(proxy.visible, modo == 1, "proxy só no modo simplificado")
			igual(copa.cast_shadow, GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if modo == 1 else GeometryInstance3D.SHADOW_CASTING_SETTING_ON)
			var tronco := mapa.get_node(str(copa.name).replace("Moldura_folhas", "Moldura_troncos").replace("Folhas_", "Troncos_")) as MultiMeshInstance3D
			igual(tronco.cast_shadow, GeometryInstance3D.SHADOW_CASTING_SETTING_ON, "madeira continua projetando")
	mapa.free()


func test_abertura_circular_maior_preserva_sombra_e_dither() -> void:
	var mapa := Mapa.new()
	mapa.construir(500)
	checar(Malhas.FOLHA.code.contains("uniform float raio_foco = 2.6;"), "folhas têm abertura maior")
	checar(Malhas.NATURAL.code.contains("uniform float raio_foco = 2.6;"), "madeira tem mesma abertura")
	for shader in [Malhas.FOLHA, Malhas.NATURAL]:
		checar(shader.code.contains("!IN_SHADOW_PASS"), "sombra permanece inteira")
		checar(shader.code.contains("BAYER[q.y * 4 + q.x]"), "borda mantém dither")
	var p := Vector3(1, 2, 3)
	for caso in [[25.0, 2.6], [16.5, 2.025], [8.0, 1.45]]:
		mapa.definir_foco(p, float(caso[1]))
		for mat in mapa._mats_foco:
			checar(mat.get_shader_parameter("usar_foco"), "foco ativo")
			igual(mat.get_shader_parameter("foco"), p, "centro acompanha criatura")
			perto(mat.get_shader_parameter("raio_foco"), float(caso[1]), 0.001,
				"raio aplicado na altura %s" % caso[0])
	# a abertura cresce em PX de tela com o zoom e é maior que a antiga (1,9) nos
	# dois extremos: ~133 px de longe (era ~97) e ~232 px no perto (era ~203).
	checar(2.6 * 1280.0 / 25.0 > 1.9 * 1280.0 / 25.0 + 1.0, "abertura de longe maior")
	checar(1.45 * 1280.0 / 8.0 > 1.9 * 1280.0 / 12.0 + 1.0, "abertura de perto maior que a antiga máxima")
	mapa.desligar_foco()
	for mat in mapa._mats_foco:
		checar(not mat.get_shader_parameter("usar_foco"), "desligar restaura árvore intacta")
	mapa.free()


func test_riacho_trilha_e_margens_coerentes() -> void:
	for z in range(-35, 20):
		var x := Mapa.rio_x(float(z))
		if Natureza.vau(z) >= 0.5:
			checar(Mapa.altura(x, z) > Mapa.AGUA_Y, "vau: cascalho acima da água em z=%d" % z)
		else:
			checar(Mapa.altura(x, z) < Mapa.AGUA_Y, "leito abaixo da água")
		# a terra andável é plana (y = 0): os pés da criatura não flutuam
		var seca := Natureza.centro_local(Natureza.celula_local(x + Mapa.largura_rio(z) + 1.6, z))
		perto(Mapa.altura(seca.x, seca.y), 0.0, 0.001, "terra firme plana em z=%d" % z)
		checar(Mapa.altura(x + Mapa.largura_rio(z) + 1.0, z) > Mapa.AGUA_Y, "margem acima da água")
		checar(Mapa.altura(Mapa.trilha_x(z), z) > Mapa.AGUA_Y, "trilha seca")
	checar(absf(Mapa.rio_x(-12.0) - Mapa.rio_x(5.0)) > 1.0, "rio sinuoso")

