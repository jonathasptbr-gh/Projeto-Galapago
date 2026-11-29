extends "res://testes/caso.gd"
## A ÁGUA DO RIACHO DENTRO DO JOGO (Fase B): o `main` monta o campo de
## sim/agua.gd, entrega o desenho ao mapa (`AguaRio` sob o nó `Agua`), liga a
## umidade no solo e avança o campo em passos fixos. O rio de nível fixo não
## muda; um depósito (`adicionar_agua`, a bola da Fase C) muda `versao` e a
## textura; a cena continua de pé.
const Main := preload("res://jogo/main.gd")
const Natureza := preload("res://sim/natureza.gd")


func _criar() -> Node:
	var main := Main.new()
	Engine.get_main_loop().root.add_child(main)
	return main


func test_agua_montada_no_mapa_e_no_solo() -> void:
	var m := _criar()
	checar(m.agua != null, "o campo de água do jogo existe")
	checar(m.mata._agua_rio != null, "o mapa monta o nó da água")
	var no: Node = m.mata.get_node_or_null("Agua")
	checar(no != null, "o nó Agua está sob o mapa")
	if no != null:
		checar(no.get_node_or_null("Riacho") != null, "a fita Riacho sob Agua")
		checar(no.get_node_or_null("Pocas") != null, "as poças sob Agua")
		for filho in no.get_children():
			if filho is MeshInstance3D:
				igual(filho.cast_shadow, GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,
					"%s não projeta sombra" % filho.name)
	# a textura do campo é a grade do mapa (1 texel por célula)
	var tex: Texture2D = m.mata._agua_rio.textura
	checar(tex != null, "a textura do campo existe")
	igual(tex.get_width(), Natureza.LARGURA, "textura com a largura da grade")
	igual(tex.get_height(), Natureza.ALTURA, "textura com a altura da grade")
	# o solo lê a umidade na MESMA afim do campo
	var solo: ShaderMaterial = m.mata._mat_solo
	checar(bool(solo.get_shader_parameter("usar_umidade")), "o solo escurece/molha")
	checar(solo.get_shader_parameter("campo_agua") != null, "o solo recebe a textura do campo")
	igual(solo.get_shader_parameter("campo_ret"), m.mata._agua_rio.ret,
		"o solo usa a mesma afim do AguaRio")
	# o desenho usa as duas formas do shader (fita e poças)
	igual(m.mata._agua_rio.material.get_shader_parameter("lamina"), false, "material das poças")
	igual(m.mata._agua_rio.material_rio.get_shader_parameter("lamina"), true, "material da fita")
	# sem água dinâmica a malha de poças é VAZIA (só a fita do rio): nenhum
	# fragmento de poça é desenhado até alguém depositar água.
	var pocas: MeshInstance3D = no.get_node("Pocas") if no != null else null
	if pocas != null:
		igual(pocas.mesh.get_surface_count(), 0, "sem depósito não há malha de poças")
	# o campo nasce com o rio de nível fixo
	checar(not m.agua.rios.is_empty(), "o riacho está no campo")
	perto(float(m.agua.total()), m.agua.rios.size() * 0.36, 0.001, "total = rios × 0,36")
	# o vento do mapa chega ao material da água
	m._process(1.0 / 30.0)
	perto(float(m.mata._mat_agua.get_shader_parameter("vento_forca")),
		float(m.vento.uniformizar()["forca"]), 0.0001, "a força do vento chega à água")
	perto(float(m.mata._mat_agua.get_shader_parameter("vento_tempo")), m.vento.tempo, 0.0001,
		"o relógio do vento chega à água")
	_limpar(m)


func test_passo_nao_muda_o_rio_e_o_deposito_muda_a_textura() -> void:
	var m := _criar()
	var agua: RefCounted = m.agua
	var no_agua: Node3D = m.mata._agua_rio
	# em headless a textura não devolve o pixel atualizado (`get_image` fica na
	# criação): a fonte da textura é o `_imagem` do nó, é ele que se compara.
	var image0: PackedByteArray = no_agua._imagem.get_data()
	var niveis := {}
	var fluxos := {}
	for chave in agua.rios:
		niveis[chave] = float(agua.agua[chave])
		fluxos[chave] = agua.fluxo[chave]
	var total0: float = agua.total()
	var versao0: int = agua.versao
	# sessenta quadros do jogo: o rio de nível fixo não muda
	for _i in range(60):
		m._process(1.0 / 30.0)
	for chave in agua.rios:
		igual(float(agua.agua[chave]), float(niveis[chave]), "o nível do rio não muda no jogo")
		igual(agua.fluxo[chave], fluxos[chave], "o fluxo do rio não muda no jogo")
	perto(agua.total(), total0, 0.000001, "o rio não cria nem consome água")
	igual(agua.versao, versao0, "sem depósito o campo não muda")
	igual(no_agua._imagem.get_data(), image0, "sem depósito a textura não é reenviada")
	igual(no_agua._versao, agua.versao, "a textura está sincronizada com o campo")
	# um depósito em terra (a bola da Fase C): versao e textura mudam
	var c: Vector2i = Natureza.celula_local(Natureza.INICIO.x, Natureza.INICIO.y)
	var i: int = agua.indice(c)
	checar(not agua.rios.has(i), "o início é terra firme")
	var aplicado: float = agua.adicionar_agua(c, 0.35, 0.9)
	perto(aplicado, 0.35, 0.000001, "o volume depositado é o pedido")
	checar(agua.versao > versao0, "adicionar_agua muda versao")
	checar(float(agua.agua[i]) > 0.0, "a célula do início recebeu água")
	m._process(1.0 / 30.0)
	checar(no_agua._imagem.get_data() != image0,
		"a textura é reenviada quando o campo muda")
	igual(no_agua._versao, agua.versao, "a textura reenviada é a do campo atual")
	checar(agua.total() > total0, "o depósito entra no campo")
	# a malha de poças é RECONSTRUÍDA com as células molhadas (a fita cobre o
	# rio fixo; a margem úmida é do solo)
	var molhadas := 0
	for cz in range(int(agua.altura)):
		for cx in range(int(agua.largura)):
			var ind: int = agua.indice(Vector2i(cx, cz))
			if not agua.rios.has(ind) and float(agua.agua[ind]) > 0.0:
				molhadas += 1
	checar(molhadas > 0, "há células com água dinâmica")
	var pocas: MeshInstance3D = m.mata._agua_rio.get_node("Pocas")
	checar(pocas.mesh.get_surface_count() > 0, "a malha de poças é reconstruída com o depósito")
	# o patch contínuo usa 0,5 unidade (4 quadras por célula) + 1 célula de
	# folga; ele cobre as células molhadas e sobra para a borda orgânica.
	checar(pocas.mesh.surface_get_array_len(0) >= molhadas * 6,
		"o patch de poças cobre as células molhadas")
	checar(pocas.mesh.get_aabb().size.x > 0.0 and pocas.mesh.get_aabb().size.z > 0.0,
		"o patch de poças tem área")
	# a cena continua inteira
	checar(is_instance_valid(m.mata), "a mata continua na cena")
	checar(m.mata.get_child_count() > 0, "a mata não perdeu os filhos")
	_limpar(m)


func _limpar(m: Node) -> void:
	m.free()
