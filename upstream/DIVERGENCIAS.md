# Divergências com o upstream

Gerado por `npm run sync:upstream -- --aplicar`. Não edite: a próxima sincronização reescreve.

De `ec28f3b8` até `0123a64f`: 2875 registros novos, 457 atualizados.

## Os dois lados mudaram; ficou o nosso (7)

| registro | campo | nosso | upstream |
|---|---|---|---|
| racas/harpia.json | vision | visao_no_escuro | normal |
| racas/kobolds.json | vision | visao_no_escuro | normal |
| racas/nezumi.json | vision | baixa_luminosidade | normal |
| racas/pteros.json | vision | baixa_luminosidade | normal |
| racas/tengu.json | vision | visao_no_escuro | normal |
| racas/velocis.json | vision | baixa_luminosidade | normal |
| racas/voracis.json | vision | baixa_luminosidade | normal |

## Sem base comum ou por regra; ficou o do upstream (249)

| registro | campo | nosso | upstream |
|---|---|---|---|
| equipamentos/armaduras/leves/armadura_de_ossos.json | especial | {"intimidacao_bonus":1,"cd_medo_bonus":1} | {"bonus_intimidacao":1,"bonus_cd_efeitos_de_medo":1,"cumulativo_com_melhoria_macabra":true} |
| equipamentos/armaduras/leves/armadura_de_ossos.json | description | Produzida por nezumi e xamãs tribais com ossadas trabalhadas. Fornece +1 em Intimidação e na CD de seus efeitos de medo. | Os nezumi e outros povos são conhecidos por produzir estas armaduras sinistras. Combinando um aspecto assustador e energias negativas de ossadas, esta armadura … |
| equipamentos/armaduras/pesadas/armadura_de_quitina.json | description | Feita com carapaças de insetos gigantes dos povos-trovão. Mais leve que contrapartes metálicas, não reduz o deslocamento do usuário. | Feita com carapaças selecionadas de grandes insetos, esta armadura dos povos-trovão é mais leve que suas contrapartes metálicas. Embora seja uma armadura pesada… |
| equipamentos/armaduras/leves/veste_de_teia_de_aranha.json | especial | {"furtividade_bonus":5,"sem_material_especial":true} | {"bonus_furtividade":5,"nao_pode_receber_material_especial":true} |
| equipamentos/armaduras/leves/veste_de_teia_de_aranha.json | description | Feita de teia de aranha gigante, maleável, silenciosa e forte como aço. Fornece +5 em Furtividade. | Feita com teia de aranha gigante, esta veste é cinza-escura, maleável e silenciosa, mas também forte como aço. Fornece +5 em Furtividade, mas não pode receber a… |
| equipamentos/armas/exoticas/acoite_finntroll.json | description | Chicote espinhoso e pesado forjado com técnicas cruéis dos trolls nobres de Finntroll. | Feito de tiras de couro com farpas de aço nas pontas, é também um instrumento de tortura. Uma criatura que sofra dano do açoite sofre -2 em testes de perícia e … |
| equipamentos/armas/exoticas/arpao.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/exoticas/arpao.json | especial | {"fisgar":"Se causar dano, o alvo fica fisgado e preso pela corda"} | {"uso_corpo_a_corpo_com_penalidade":-5,"fica_preso_no_alvo":true,"controle_corda":{"teste_forca_oposto":true,"alcance_maximo":"9m"},"escapar":{"acao":"movimento… |
| equipamentos/armas/exoticas/arpao.json | description | Lança de pesca pesada farpada com corda presa à empunhadura, usada para fisgar e puxar criaturas marinhas e inimigos. | Instrumento de pesca convertido em arma, esta haste tem rebarbas em uma extremidade e uma corda na outra. Se causar dano com um ataque, o arpão fica preso no al… |
| equipamentos/armas/exoticas/espada_vespa.json | tipo_dano | corte ou perfuracao | ["corte","perfuracao"] |
| equipamentos/armas/exoticas/espada_vespa.json | description | Lâmina sinuosa extremamente leve e rápida com dentes de serrilha invertida, criada por duelistas e assassinos. | Esta arma estranha é feita com três ferrões de vespas gigantes, presos a uma estrutura de ossos em forma de "H". Pode-se pressionar a empunhadura para unir os f… |
| equipamentos/armas/exoticas/lanca_de_fogo.json | dano | 1d8 / 2d8 | 1d10 |
| equipamentos/armas/exoticas/lanca_de_fogo.json | critico | x3 / 19/x3 | x3 |
| equipamentos/armas/exoticas/lanca_de_fogo.json | tipo_dano | perfuracao e fogo | perfuracao |
| equipamentos/armas/exoticas/lanca_de_fogo.json | habilidades | ["alongada"] | ["alongada","hibrida"] |
| equipamentos/armas/exoticas/lanca_de_fogo.json | especial | {"disparo_acoplado":"+1d8 de fogo contra oponente adjacente; exige proficiência em armas de fogo para disparar"} | {"modo_corpo_a_corpo":{"dano":"1d10","critico":"x3","tipo_dano":"perfuracao"},"modo_distancia":{"dano":"2d8","critico":"19/x3","alcance":"medio","tipo_dano":"pe… |
| equipamentos/armas/exoticas/lanca_de_fogo.json | description | Lança longa equipada com um tubo de pólvora na ponta, capaz de desferir ataques perfurantes e rajadas flamejantes. | Esta arma é formada por um longo cano com uma coronha de madeira e uma lâmina pontiaguda em sua extremidade. A lança de fogo é uma arma híbrida que pode ser usa… |
| equipamentos/armas/exoticas/mordida_do_diabo.json | empunhadura | leve | uma_mao |
| equipamentos/armas/exoticas/mordida_do_diabo.json | habilidades | ["agil"] | ["alongada","agil","versatil"] |
| equipamentos/armas/exoticas/mordida_do_diabo.json | especial | {"prender_arma":"concede bônus em testes de desarmar e quebrar armas"} | {"alcance_corrente":"3m","bonus_manobra":{"agarrar":2,"desarmar":2}} |
| equipamentos/armas/exoticas/mordida_do_diabo.json | description | Adaga com lâminas móveis acionadas por mola que se abrem ao atingir o alvo ou para prender armas inimigas. | Esta arma é formada por um aparato em forma de mandíbula preso a uma empunhadura. A mandíbula pode ser usada para agarrar e, graças a uma longa corrente, pode s… |
| equipamentos/armas/exoticas/pistola_punhal.json | empunhadura | leve | uma_mao |
| equipamentos/armas/exoticas/pistola_punhal.json | dano | 1d4 / 2d6 | 1d6 |
| equipamentos/armas/exoticas/pistola_punhal.json | critico | 19 / 19/x3 | 18 |
| equipamentos/armas/exoticas/pistola_punhal.json | tipo_dano | perfuracao | corte |
| equipamentos/armas/exoticas/pistola_punhal.json | habilidades | ["dupla","disparo"] | ["agil","hibrida"] |
| equipamentos/armas/exoticas/pistola_punhal.json | especial | {"arma_combinada":"punhal corpo a corpo acoplado a pistola de disparo único"} | {"modo_corpo_a_corpo":{"dano":"1d6","critico":"18","tipo_dano":"corte"},"modo_distancia":{"dano":"2d6","critico":"19/x3","alcance":"curto","tipo_dano":"perfurac… |
| equipamentos/armas/exoticas/pistola_punhal.json | description | Arma híbrida engenhosa combinando a lâmina de um punhal com o cano de uma pistola. | Esta arma é formada por uma lâmina pontiaguda com um mecanismo acoplado que armazena uma bala. A pistola-punhal é uma arma híbrida que pode ser usada em dois mo… |
| equipamentos/armas/exoticas/presa_de_serpente.json | description | Lâmina curva feita da mandíbula de monstros ofídicos, afiada a níveis moleculares com margem de ameaça 17. | Espada de obsidiana, um vidro vulcânico negro formado quando a lava esfria rapidamente. Por sua origem, as voracis acreditam que esse material é uma dádiva da D… |
| equipamentos/armas/exoticas/shuriken.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/exoticas/shuriken.json | especial | {"ataque_adicional":"Uma vez por rodada ao atacar com shuriken, gaste 1 PM para um ataque adicional contra o mesmo alvo."} | {"ataque_adicional_mesmo_alvo":{"custo_pm":1,"frequencia":"1x_por_rodada","gratis_com":"arremesso_multiplo"}} |
| equipamentos/armas/exoticas/shuriken.json | description | Projéteis de arremesso em forma de estrela. Permite desferir rajadas rápidas contra o mesmo alvo. | Pequenos projéteis metálicos para arremesso, em forma de estrelas ou dardos. Uma vez por rodada, quando ataca com uma shuriken, você pode gastar 1 PM para fazer… |
| equipamentos/armas/fogo/arcabuz.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/fogo/arcabuz.json | habilidades | ["disparo"] | ["desbalanceada"] |
| equipamentos/armas/fogo/arcabuz.json | description | Arma longa de fogo primitiva, antecessora do mosquete, com cano pesado e boca alargada, disparando projéteis de alto impacto. | Versão mais pesada e mais potente do mosquete. Por seu peso e recuo, é uma arma desbalanceada. Recarregar um arcabuz é uma ação padrão. |
| equipamentos/armas/fogo/bacamarte.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/fogo/bacamarte.json | especial | {"cone_ou_dispersao":"atinge todos em cone curto de 4,5m"} | {"area_cone":"6m","ataque_unico_contra_todos_na_area":true,"recarregar":{"acao":"completa","balas":2}} |
| equipamentos/armas/fogo/bacamarte.json | description | Arma de fogo curta de cano largo que dispara estilhaços em área cônica curta, devastadora a curta distância. | Esta arma de fogo tem boca larga, capaz de espalhar a munição como um cone de 6m (seu alcance máximo). Para atacar, faça um ataque à distância e compare com a D… |
| equipamentos/armas/fogo/traque.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/fogo/traque.json | especial | {"defeito_resultado_impar":"emperra"} | {"avaria_em_falha_impar":true,"recarregar":"acao_padrao"} |
| equipamentos/armas/fogo/traque.json | description | Arma de fogo rústica feita com sucata e materiais de segunda mão, suscetível a falhar. Se errar um ataque com resultado ímpar no d20, emperra até ser desarmada. | Esta arma, feita com sucata e materiais de segunda mão, é suscetível a falhar nos piores momentos. Se errar um ataque com um resultado ímpar no d20, ela é avari… |
| equipamentos/armas/marciais/gladio.json | description | Espada curta e reta com ponta reforçada usada pelas legiões do Império de Tauron. Causa golpes penetrantes devastadores. | Espada de lâmina curta, mas pesada, sem guarda. A ponta é muito afiada, capaz de infligir ferimentos precisos e letais. É uma das armas padrão dos legionários d… |
| equipamentos/armas/marciais/neko_te.json | especial | {"esconder_bonus":5} | {"bonus_atletismo_escalar":2,"conta_como_mao_livre_para_escalar":true,"bonus_deslocamento_escalada_com_duas":"1,5m"} |
| equipamentos/armas/marciais/neko_te.json | description | Luva de couro com garras metálicas afiadas nas pontas dos dedos, típica de Tamu-ra. É uma arma ágil e pode ser escondida facilmente com +5 em testes de Ladinage… | Uma luva com garras metálicas na palma e no dorso. Fornece +2 em testes de Atletismo para escalar e conta como uma mão livre para isso. Além disso, se você esti… |
| equipamentos/armas/marciais/tetsubo.json | especial | {"derrubar_empurrar_bonus":2} | {"bonus_manobra":{"derrubar":2,"empurrar":2}} |
| equipamentos/armas/marciais/tetsubo.json | description | Versão mais pesada e sofisticada do tacape, geralmente reforçado com anéis metálicos, rebites e cravos. Fornece +2 em testes para derrubar ou empurrar. | Uma versão mais pesada e sofisticada do tacape, geralmente reforçado com anéis metálicos, com rebites e/ou cravos. É uma arma versátil, fornecendo +2 em testes … |
| equipamentos/armas/simples/porrete.json | description | Um pedaço de madeira pesado e tosco, comum entre bandidos, capangas e povos rústicos. | Um pedaço sólido de madeira, coberto por uma camada grossa de lã. Um porrete causa dano não letal. |
| equipamentos/armas/simples/zarabatana.json | proposito | ataque_a_distancia | distancia |
| equipamentos/armas/simples/zarabatana.json | especial | {"inoculacao_veneno_bonus_cd":2} | {"bonus_cd_veneno_inoculado":2,"pacote_municao":{"quantidade":20,"preco":2,"espacos":0.5}} |
| equipamentos/armas/simples/zarabatana.json | description | Tubo longo através do qual pequenos dardos são soprados. Ideal para inocular venenos; a CD para resistir ao veneno dos dardos aumenta em +2. | Pequeno tubo oco usado para disparar dardos. Causa dano mínimo, mas é excelente para inocular venenos; a CD para resistir ao veneno dos dardos aumenta em +2. Um… |
| equipamentos/escudos/escudo_de_couro.json | especial | {"bonus_defesa_ataques_distancia":2,"nao_pode_atacar":true} | {"bonus_defesa_contra_distancia":2,"nao_pode_ser_usado_como_arma":true} |
| equipamentos/escudos/escudo_de_couro.json | description | Armação de madeira esticando couro flexível amarrado ao braço. Contra ataques à distância seu bônus na Defesa aumenta em +2. | Por sua leveza, este escudo é popular entre velocis e ubaneri. É feito com uma armação de madeira esticando uma membrana de couro (ou outro material flexível) e… |
| equipamentos/itens/alimentacao/algravia.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/banquete_de_canceronte.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/coc_au_triz.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/coc_au_triz.json | description | Ovos de cocatriz são ingredientes mágicos poderosos, e esta guloseima reflete esse poder; é um ninho de fios de ovos assados e gratinados. Ao consumir, escolha … | Ovos de cocatriz são ingredientes mágicos poderosos, e esta guloseima reflete esse poder; é um ninho de fios de ovos assados e gratinados. Ao consumir, escolha … |
| equipamentos/itens/alimentacao/cozido_de_serpe.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/cozido_de_serpe.json | description | Quando cozida por várias horas em uma sopa específica, a carne da serpe fica livre de seu veneno natural. Diferente de outros alimentos, preparar este cozido é … | Quando cozida por várias horas em uma sopa específica, a carne da serpe fica livre de seu veneno natural. Diferente de outros alimentos, preparar este cozido é … |
| equipamentos/itens/alimentacao/gorlogg_ensopado.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/gorlogg_ensopado.json | description | Ensopado altamente nutritivo criado em Yuvalin. Em sua próxima noite de sono, aumenta a recuperação de PV e PM em +1 por nível. | Criado nas cozinhas de Yuvalin por Rizzelena, chef élfica de grande talento, este é um ensopado altamente nutritivo. Em sua próxima noite de sono, você aumenta … |
| equipamentos/itens/alimentacao/omelete_monstruosa.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/omelete_monstruosa.json | description | É feita com ovos de qualquer praga monstruosa, mas variações mais refinadas usam ovos de corcel de Kally e outras feras dracônicas menores. Você recebe +2 em ro… | Dizem que este prato foi inventado por aventureiros presos em uma caverna cheia de ovos. Desde então, tornou-se popular entre aqueles de baixa seletividade alim… |
| equipamentos/itens/alimentacao/sashimi_de_kraken.json | espacos | 0 | 0.5 |
| equipamentos/itens/alimentacao/sashimi_de_kraken.json | description | Iguaria de Tamu-ra servida crua. Concede +2 em Diplomacia (cumulativo) e 5 PM temporários. | Esta iguaria exótica foi criada pelos maiores chefs de Tamu-ra. Você recebe +2 em Diplomacia, cumulativo com outros itens, e 5 PM temporários. Dificilmente enco… |
| equipamentos/itens/alquimicos/catalisadores/pedaco_de_lingua.json | description | Glândulas que podem ser usadas como catalisador que fornece +1 na CD dos testes de Fortitude para resistir a suas magias. | Glândulas que podem ser usadas como um catalisador que fornece +1 na CD dos testes de Fortitude para resistir a suas magias. |
| equipamentos/itens/alquimicos/preparados/balsamo_de_drogadora.json | description | Pasta gosmenta dos povos-trovão. Aplicá-la é uma ação completa e cura 4d6+4 PV. | Produzido por curandeiras dos povos-trovão, este pote de cerâmica contém uma pasta gosmenta. Aplicá-la é uma ação completa e cura 4d6+4 PV. |
| equipamentos/itens/alquimicos/preparados/bomba_de_fumaca.json | description | Emite nuvem de fumaça espessa de 6m de raio que obscurece a visão até o fim da cena (camuflagem leve até 1,5m e total a partir de 3m). | Saco de estopa com pavio, contendo uma pólvora especial que produz mais fumaça do que fogo. Segue as mesmas regras da bomba, mas, em vez de causar dano, emite u… |
| equipamentos/itens/alquimicos/preparados/elixir_quimerico.json | description | Beber concede arma natural de mordida (1d6, x2, perfuração) até o fim da cena e permite ataque extra de mordida por 1 PM na ação agredir. | Beber este elixir é uma ação padrão; até o fim da cena, você ganha uma arma natural de mordida (dano 1d6, crítico x2, perfuração). Uma vez por rodada, quando us… |
| equipamentos/itens/alquimicos/preparados/eter_elemental.json | description | Extraído de elementais. Beber concede resistência 10 contra o elemento do preparado até o fim da cena. | Extraído de elementais, este líquido viscoso tem cor e textura relacionados ao elemento de origem. Uma dose é suficiente para cobrir uma arma corpo a corpo ou 2… |
| equipamentos/itens/alquimicos/preparados/isca_putrefata.json | description | Frasco de restos mortais diluídos arremessável em alcance médio. Atrai mortos-vivos e predadores que priorizam o alvo atingido. | Frasco de restos mortais diluídos em uma solução macabra. Você pode gastar uma ação padrão para arremessar a isca em um local ou criatura em alcance médio. A is… |
| equipamentos/itens/alquimicos/preparados/lagrima_petrea.json | description | Substância mineral que ao ser ingerida endurece a pele, fornecendo +2 na Defesa por 1 hora. | Este líquido cristalino tem o poder de devolver criaturas à sua forma original. Você pode gastar uma ação padrão para aplicá-lo em uma criatura adjacente ou arr… |
| equipamentos/itens/alquimicos/preparados/oleo_de_baleia.json | description | Óleo isolante térmico que protege contra frio intenso e concede resistência a frio 5 por 1 hora. | Este antigo preparado é um destilado de gordura de baleia. Você pode usar uma ação padrão para aplicar o óleo em uma arma ou pacote de munições para ignorar pen… |
| equipamentos/itens/alquimicos/preparados/oleo_de_besouro.json | description | Substância luminescente que reage ao calor, iluminando áreas escuras sem gerar fumaça por 4 horas. | O líquido do terrível besouro-do-óleo pode ser usado em lampiões (dobro da duração e área de iluminação) e explosivos. Para usar um frasco, você precisa empunhá… |
| equipamentos/itens/alquimicos/preparados/po_azul.json | description | Composto estimulante de mana que permite recuperar 1d4 PM quando consumido. | Saquinho de couro com pó feito a partir de uma planta exótica de Galrasia, capaz de absorver energia mágica ambiente. Inalar o pó é uma ação completa e recupera… |
| equipamentos/itens/alquimicos/venenos/esporos_de_cogumelo.json | description | Veneno inalável (Fortitude CD 18). Causa alucinações e a condição confuso por 1d4 rodadas. | Extraído de certos cogumelos e criaturas aparentadas, causa breve mas perigosa paralisia. Inalação, vítima fica paralisada (lenta) por 1 rodada, depois imune a … |
| equipamentos/itens/alquimicos/venenos/peconha_ancia.json | description | Extraída de vermes e monstros milenares (Fortitude CD 25). Causa 4d12 pontos de dano de veneno e a condição paralisado por 1 rodada. | Veneno poderoso, extraído de serpes anciãs, capaz de afetar até criaturas imunes. Contato, perde 3d12 PV por rodada durante 3 rodadas e ignora imunidade a venen… |
| equipamentos/itens/alquimicos/venenos/peconha_irritante.json | description | Veneno de contato leve (Fortitude CD 12). Causa coceira e distração severa, impondo a condição vulnerável por 1 rodada. | Este veneno leve, produzido por diversas criaturas, tem efeito brando mas que não pode ser resistido. Contato, perde 1d6 PV. |
| equipamentos/itens/alquimicos/venenos/veneno_batraquio.json | description | Secretado por sapos atrozes (Fortitude CD 16). Causa 2d6 pontos de dano de veneno e a condição lento por 1 rodada. | Produzida a partir da saliva de sapos gigantes, esta gosma machuca e enjoa. Contato, perde 1d12 PV e fica enjoado por 1 rodada (perde 1d6 PV). |
| equipamentos/itens/animais/bulette.json | description | O tubarão-da-terra domesticado como montaria Grande pesada capaz de escavar o solo. | Preço de referência para adquirir um bulette. Veja a ficha completa da ameaça para estatísticas de combate. |
| equipamentos/itens/animais/capivara.json | description | Grande roedor semiaquático pacífico e resistente. Pode ser usado como parceiro montaria Médio com excelente capacidade de natação. | Preço de referência para adquirir uma capivara. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/corcel_do_deserto.json | description | Cavalo adaptado ao calor causticante do Deserto da Perdição. Parceiro montaria Grande veloz em climas áridos. | Preço de referência para adquirir um corcel do deserto. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/dromedario.json | description | Animal de tração e montaria resistente que aguenta dias sem água no deserto. | Preço de referência para adquirir um dromedário. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/elefante.json | description | Paquiderme gigantesco treinado para guerra e transporte pesado. | Preço de referência para adquirir um elefante. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/hiena.json | description | Predador das savanas com mordida trituradora e risada inquietante. | Preço de referência para adquirir uma hiena. Veja a ficha completa da ameaça (grupo ermos) para estatísticas de combate. |
| equipamentos/itens/animais/leao.json | description | Grande felino de juba majestosa treinado como montaria de combate. | Preço de referência para adquirir um leão. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/rinoceronte.json | description | Besta encouraçada das savanas com chifre frontal intimidador. | Preço de referência para adquirir um rinoceronte. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/animais/urso_pardo.json | description | Predador corpulento das florestas e colinas do norte, treinado para montaria pesada. | Preço de referência para adquirir um urso pardo. Veja a ficha completa da ameaça (grupo montarias) para estatísticas de combate e benefícios de parceiro. |
| equipamentos/itens/aventura/caixa_de_voz.json | categoria | equipamento_de_aventura | aventura |
| equipamentos/itens/aventura/caixa_de_voz.json | description | Complexo mecanismo da Supremacia com 1d4 cargas. Permite aumentar o alcance de uma habilidade de bardo ou nobre em um passo ao gastar uma carga. | Este complexo mecanismo tem 1d4 cargas: quando usa uma habilidade de bardo ou nobre com alcance curto ou médio, você pode gastar uma carga para aumentar seu alc… |
| equipamentos/itens/aventura/corda_de_teia.json | categoria | equipamento_de_aventura | aventura |
| equipamentos/itens/aventura/corda_de_teia.json | description | Feita de teia de aranha gigante (10m). Funciona como corda normal, mas arrebentá-la exige 5 pontos de dano de corte ou teste de Força (CD 28). | Feita de teia de aranha gigante, esta corda de 10m funciona como uma corda normal, mas é mais resistente. Arrebentá-la exige 5 pontos de dano de corte ou um tes… |
| equipamentos/itens/aventura/dente_de_wisphago.json | categoria | equipamento_de_aventura | aventura |
| equipamentos/itens/aventura/dente_de_wisphago.json | description | Vestido como amuleto. Em teste de resistência contra magia arcana, pode ser gasto para rolar novamente com +2 de bônus (se desfaz após o uso). | Um dente de wisphago pode ser vestido como um amuleto. Quando faz um teste de resistência contra uma magia arcana, você pode gastar o amuleto para rolar novamen… |
| equipamentos/itens/aventura/gema_de_forca.json | categoria | equipamento_de_aventura | aventura |
| equipamentos/itens/aventura/gema_de_forca.json | description | Engenho da Supremacia com 1d4 cargas. Permite produzir domo como o efeito básico de Campo de Força ou reduzir em -2 PM o custo dessa magia. | Parte de certos engenhos da Supremacia, esta gema tem 1d4 cargas. Empunhando a gema, você pode gastar uma ação padrão e uma carga para produzir um domo semelhan… |
| equipamentos/itens/esotericos/ankh_solar.json | description | Pode ser usado como arma leve simples (1d6, 19, corte). Suas magias com teste de resistência ganham o aprimoramento (+2 PM: alvos que falham não podem recuperar… | Este item raro é encontrado em corpos embalsamados no Deserto da Perdição. Pode ser usado como arma leve simples corpo a corpo (dano 1d6, crítico 19, corte). Su… |
| equipamentos/itens/esotericos/tomo_do_rancor.json | description | Suas magias de dano recebem aprimoramento (+2 PM: causa +2d8+2 pontos de dano de corte, impacto ou perfuração a sua escolha). | Suas magias de dano recebem o seguinte aprimoramento: +2 PM. Além do normal, quando lança uma magia de dano, ela causa +2d8+2 pontos de dano de corte, impacto o… |
| equipamentos/itens/vestuario/garra_feroz.json | description | Pinças de insetos gigantes presas com tiras de couro. Funciona como manopla e seus benefícios se aplicam a armas naturais ou garras de Forma Selvagem. | Estas pinças de insetos gigantes, presas com tiras de couro, funcionam como uma manopla, mas seus benefícios também se aplicam a uma garra ou a uma arma natural… |
| equipamentos/itens/vestuario/manto_do_mantor.json | description | Manto feito com couro de mantor. Na escuridão completa, fornece camuflagem total mesmo contra criaturas que vejam no escuro. | Este manto, feito a partir do couro de um mantor, oferece parte de sua furtividade. Na escuridão completa fornece camuflagem total, mesmo contra criaturas que v… |
| equipamentos/itens/vestuario/manto_pesado.json | description | Veste pesada com capuz que protege contra sol e claridade em excesso. Concede imunidade à condição ofuscado e desconsidera luz solar. | Estas vestes pesadas com um grande capuz oferecem proteção contra o sol e contra claridade em excesso. Você recebe imunidade à condição ofuscado e, mesmo durant… |
| equipamentos/itens/vestuario/sombreiro.json | description | Chapéu com abas muito largas comum perto de Smokestone. Fornece resistência a efeitos de sentidos +2. | Tipo de chapéu com abas muito largas, comum nas proximidades de Smokestone. Fornece resistência a efeitos de sentidos +2. |
| equipamentos/itens/vestuario/traje_selako.json | description | Feito de couro de selako. Fornece +2 em testes de Atletismo para nadar e +3m no deslocamento de natação. | Feito com couro de selako, este traje fornece parte das capacidades desses predadores. Você recebe +2 em testes de Atletismo para nadar e +3m em seu deslocament… |
| itens_magicos/acessorios/chifre_de_unicornio.json | description | Poderoso item de cura. Se estiver empunhando, pode lançar Curar Ferimentos e Purificação (-1 PM caso já conheça). Permite lançar Segunda Chance uma única vez (p… | Um poderoso item mágico de cura. Se estiver empunhando o chifre, você pode lançar Curar Ferimentos e Purificação; caso já conheça essas magias, seu custo diminu… |
| itens_magicos/acessorios/fragmento_de_filacterio.json | description | Fragmento do receptáculo da alma de um lich. Concede +2 na CD para resistir a magias de necromancia e permite lançar Toque Vampírico como reação ao sofrer dano … | Mesmo após a destruição do filactério de um lich, uma parte do poder mágico da criatura pode permanecer, geralmente em seu maior fragmento. Um fragmento de fila… |
| itens_magicos/acessorios/pilao_conspurcado.json | preco | 24000 | 21000 |
| itens_magicos/acessorios/pilao_conspurcado.json | description | Pequeno pilão de madeira com símbolos místicos e fragmentos de ossos. Conta como uma costela de lich para magias de trevas e aumenta em +1d6 o dano de preparado… | Este pequeno pilão de madeira de aparência sinistra é decorado com símbolos místicos entalhados e fragmentos de ossos encravados. Conta como uma costela de lich… |
| itens_magicos/armaduras_especificas/grilhao_de_descrenca.json | preco | 50000 | 24000 |
| itens_magicos/armaduras_especificas/grilhao_de_descrenca.json | description | Corrente pesada forjada por hereges puristas. Uma criatura presa pelos grilhões não pode lançar magias divinas, canalizar energia ou usar poderes concedidos de … | Esta armadura completa reforçada e selada contém uma forte maldição divina: uma vez vestida, não pode ser retirada. Qualquer criatura que chegue a 0 PV vestindo… |
| itens_magicos/armas_especificas/pistola_demoniaca.json | preco | 75000 | 72250 |
| itens_magicos/armas_especificas/pistola_demoniaca.json | description | Pistola forjada em pacto com um demônio da pólvora. Está sempre carregada e não precisa de munição. Dispara chamas sulfurosas (2d6 perfuração + 2d6 fogo). Exige… | Esta pistola ameaçadora, formidável e profana não pode ser fabricada por nenhum meio conhecido por mortais e só pode ser obtida através de um pacto com um demôn… |
| itens_magicos/armas_especificas/uyzrrak_daukthra.json | name | Uyzrrak da'Ukthra | Uyzrrak Da'Ukthra |
| itens_magicos/armas_especificas/uyzrrak_daukthra.json | preco | 80000 | 78050 |
| itens_magicos/armas_especificas/uyzrrak_daukthra.json | description | Cetro ancestral dos sacerdotes lefeu feito de quitina avermelhada pulsante. Suas magias causam +1d8 de dano de matéria vermelha e concedem 1 ponto de Tormenta t… | Este machado de guerra magnífico, aumentado, atroz, de adamante, é marcado com escrita goblinoide em sua lâmina e aparenta já ter visto inúmeras batalhas. Quand… |
| itens_magicos/artefatos/amuleto_do_abutre.json | description | Artefato do Arquilich Ferren Asloth. Concede +50 PM (após 1 dia de uso), +5 na CD de magias arcanas e a habilidade Conhecimento Sequestrado. Funciona como segun… | Este pingente de ouro em formato de abutre é um poderoso amuleto arcano, cuja origem sombria é cercada de mistério. Sabe-se que ele surgiu na mesma época em que… |
| itens_magicos/artefatos/rompedor_da_realidade.json | description | Este artefato lefeu é um machado de guerra gigante atroz pungente anticriatura (não lefeu) magnífico de matéria vermelha. Ataques com ele ignoram redução de dan… | Este artefato lefeu é um machado de guerra gigante, atroz, pungente, anticriatura (não lefeu), magnífico, de matéria vermelha. Ataques com ele ignoram redução d… |
| itens_superiores/materiais_especiais/lanajuste.json | description | Também chamado de coral-de-ferro, é encontrado em paredões afiados banhados pelo mar em Khubar. Mais conhecido por seu uso em lâminas afiadas, o lanajuste també… | Também chamado de coral-de-ferro, é encontrado em paredões afiados banhados pelo mar em Khubar. Mais conhecido por seu uso em lâminas afiadas, o lanajuste també… |
| itens_superiores/materiais_especiais/pena_de_kraken.json | description | Este material vítreo extraído da concha interna de um kraken é extremamente afiado. Em seu estado bruto, é quebradiço e difícil de transportar sem equipamento a… | Esse material vítreo extraído da concha interna de um kraken é extremamente afiado. Em seu estado bruto, é quebradiço e difícil de transportar sem equipamento a… |
| itens_superiores/materiais_especiais/quitina_razza.json | description | Quitina ultrarresistente do temível razza'kham, troféu supremo de caçadores de monstros. | Cobiçada por caçadores de monstros, que a consideram um grande troféu, esta quitina raramente é encontrada à venda; a única forma de obter este material é abate… |
| itens_superiores/melhorias/armas/penetrante.json | effects | {"ignora_reducao_dano":5} | [{"type":"ignora_reducao_de_dano","value":5}] |
| itens_superiores/melhorias/armas/penetrante.json | description | A arma ignora 5 pontos da redução de dano. Pré-requisito: cruel. | A arma ignora 5 pontos da redução de dano. |
| itens_superiores/melhorias/ferramentas_vestuario/multifuncional.json | effects | {"requisito":"Item que modifica uma perícia (fornecendo bônus ou reduzindo penalidade). Escolha outra perícia que usa o mesmo atributo-chave; o item passa a fun… | [{"type":"estende_bonus_pericia","condicao":"segunda perícia escolhida deve usar o mesmo atributo-chave da perícia original","excecao":"não se aplica a testes d… |
| itens_superiores/melhorias/ferramentas_vestuario/multifuncional.json | description | Esta melhoria só pode ser aplicada em um item que modifica uma perícia (fornecendo bônus ou reduzindo penalidade). Escolha outra perícia que usa o mesmo atribut… | Escolha outra perícia que usa o mesmo atributo-chave; o item passa a funcionar também para a segunda perícia escolhida (mas não se aplica a testes de ataque). |
| magias/acoite_flamejante.json | resistance | {"effect":"Reflexos reduz parcial","skill":"reflexos"} | {"effect":"reduz_parcial","skill":"reflexos"} |
| magias/acoite_flamejante.json | description | Um açoite de fogo surge em sua mão. Como ação padrão causa 2d6 pontos de dano de fogo em alcance curto e deixa o alvo em chamas e enredado enquanto durarem as c… | Um açoite de fogo surge em uma de suas mãos com a qual possa empunhar uma arma (essa mão fica ocupada pela duração da magia). Você pode usar uma ação padrão par… |
| magias/acoite_flamejante.json | enhancements | [{"cost":2,"type":"muda","description":"muda a execução para movimento."},{"cost":2,"type":"muda","description":"muda o dano para 4d6. Requer 2º círculo."},{"co… | [{"cost":2,"type":"muda","description":"muda a execução para movimento.","extra_details":null},{"cost":2,"type":"muda","description":"muda o dano para 4d6. Requ… |
| magias/acoite_flamejante.json | effects | [{"type":"dano","amount":"2d6","damage_type":"fogo"}] | [{"type":"dano","attribute":"pv","amount":"2d6","resistance_requirement":"reflexos","extra_requirements":"deixa em chamas e enredada"}] |
| magias/dardo_gelido.json | target | {"amount":1,"type":"criatura"} | {"amount":1,"up_to":false,"type":"criatura"} |
| magias/dardo_gelido.json | resistance | {"effect":"Fortitude parcial","skill":"fortitude"} | {"effect":"reduz_parcial","skill":"fortitude"} |
| magias/dardo_gelido.json | description | Você dispara um dardo de gelo que causa 2d6 pontos de dano de frio e deixa o alvo lento por 1 rodada (Fortitude reduz dano à metade e evita a condição). | Você dispara um dardo de gelo contra o alvo, que sofre 2d6 pontos de dano de frio e fica lento por 1 rodada. Passar no teste de resistência reduz o dano à metad… |
| magias/dardo_gelido.json | enhancements | [{"cost":1,"type":"aumenta","description":"aumenta o dano em +1d6."},{"cost":1,"type":"aumenta","description":"aumenta o número de alvos em +1 (limitado pelo cí… | [{"cost":1,"type":"aumenta","description":"aumenta o dano em +1d6.","extra_details":null},{"cost":1,"type":"aumenta","description":"aumenta o número de alvos em… |
| magias/dardo_gelido.json | effects | [{"type":"dano","amount":"2d6","damage_type":"frio"}] | [{"type":"dano","attribute":"pv","amount":"2d6","resistance_requirement":"fortitude","extra_requirements":"fica lento por 1 rodada"}] |
| magias/invocar_fagulha_elemental.json | description | Transforma porção inerte de elemento em elemental Pequeno (ar, água, fogo ou terra) que funciona como familiar comum ou elemental, auxiliando apenas você sem co… | Você transforma uma porção de um elemento inerte em uma criatura elemental Pequena do tipo do elemento alvo. Por exemplo, lançar esta magia em um copo de água c… |
| magias/invocar_fagulha_elemental.json | enhancements | [{"cost":1,"type":"especial","description":"além do normal, fornece redução 10 contra o dano correspondente."},{"cost":2,"type":"especial","description":"recebe… | [{"cost":1,"type":"outro","description":"além do normal, o elemental fornece redução 10 contra o dano correspondente a seu tipo.","extra_details":null},{"cost":… |
| magias/jato_corrosivo.json | resistance | {"effect":"Reflexos reduz à metade","skill":"reflexos"} | {"effect":"reduz_à_metade","skill":"reflexos"} |
| magias/jato_corrosivo.json | description | Dispara jato que causa 2d6 pontos de dano de ácido a criaturas na área (+1 por dado contra construtos e objetos soltos). | Você dispara um jato, que causa 2d6 pontos de dano de ácido às criaturas na área. Contra construtos e objetos soltos, a magia causa +1 ponto de dano por dado. |
| magias/jato_corrosivo.json | enhancements | [{"cost":1,"type":"aumenta","description":"aumenta o dano em +1d6."},{"cost":1,"type":"muda","description":"muda resistência para Reflexos parcial (se falhar, f… | [{"cost":1,"type":"aumenta","description":"aumenta o dano em +1d6.","extra_details":null},{"cost":1,"type":"muda","description":"muda a resistência para Reflexo… |
| magias/jato_corrosivo.json | effects | [{"type":"dano","amount":"2d6","damage_type":"acido"}] | [{"type":"dano","attribute":"pv","amount":"2d6","resistance_requirement":"reflexos","extra_requirements":"+1 ponto de dano por dado contra construtos e objetos … |
| magias/katana_celestial.json | resistance | {"effect":"Reflexos parcial","skill":"reflexos"} | {"effect":"reduz_parcial","skill":"reflexos"} |
| magias/katana_celestial.json | description | Golpe sagrado dos céus. Causa 12d8 pontos de dano de luz (12d12 em mortos-vivos) e deixa os alvos cegos e surdos até o fim da cena (Reflexos reduz à metade e ev… | Um golpe vindo dos céus risca o campo de batalha. Se escolher duas linhas, cada uma deve seguir em uma direção diferente, criando um corte em "V". Criaturas na … |
| magias/katana_celestial.json | enhancements | [{"cost":3,"type":"aumenta","description":"aumenta o dano em +2d8 (+2d12 contra mortos-vivos)."},{"cost":6,"type":"muda","description":"muda a área para linha d… | [{"cost":3,"type":"aumenta","description":"aumenta o dano em +2d8 (ou +2d12 contra mortos-vivos).","extra_details":null},{"cost":6,"type":"muda","description":"… |
| magias/katana_celestial.json | effects | [{"type":"dano","amount":"12d8","damage_type":"luz"}] | [{"type":"dano","attribute":"pv","amount":"12d8","resistance_requirement":"reflexos","extra_requirements":"12d12 contra mortos-vivos; cega e surda até o fim da … |
| magias/momento_de_tormenta.json | description | Nuvem rubra surge acima do conjurador. Como ação de movimento a cada turno manifesta chuva ácida (6d4 ácido), neblina venenosa (2d12 perda PV), raios escarlates… | Uma nuvem rubra surge acima do conjurador. Uma vez por turno, você pode gastar uma ação de movimento para fazer a nuvem manifestar um dos fenômenos a seguir: Ch… |
| magias/momento_de_tormenta.json | enhancements | [{"cost":3,"type":"aumenta","description":"aumenta o dano em +1 dado do mesmo tipo."},{"cost":5,"type":"especial","description":"criaturas na área ficam alquebr… | [{"cost":3,"type":"aumenta","description":"aumenta o dano em +1 dado do mesmo tipo.","extra_details":null},{"cost":5,"type":"outro","description":"além do norma… |
| magias/transformacao_em_dragao.json | target | {"type":"voce"} | {"amount":1,"up_to":false,"type":"você"} |
| magias/transformacao_em_dragao.json | description | Invoca o poder de um dragão. Recebe +2 em Força, Constituição, Inteligência e Carisma, +5 na Defesa, redução 30 contra o elemento do sopro e pode exalar cone de… | Esta magia invoca o poder de um dragão, causando mutações no conjurador que o tornam semelhante a uma criatura dracônica. Você recebe +2 em Força, Constituição,… |
| magias/transformacao_em_dragao.json | enhancements | [{"cost":3,"type":"aumenta","description":"aumenta o bônus nos atributos para +4, a Defesa para +10 e o dano do sopro para 12d6+12. Requer 5º círculo."}] | [{"cost":2,"type":"aumenta","description":"aumenta o dano do sopro em +1d6+1.","extra_details":null},{"cost":2,"type":"aumenta","description":"aumenta o bônus n… |
| magias/transformacao_em_dragao.json | effects | [{"type":"modificador_atributo","amount":2},{"type":"defesa","amount":5}] | [{"type":"aumenta","attribute":"for","amount":"+2","resistance_requirement":null,"extra_requirements":null},{"type":"aumenta","attribute":"con","amount":"+2","r… |
| poderes/habilidades_de_classe/guerreiro/golpe_pessoal.json | effects.options | [{"id":"preciso","name":"Preciso","cost":1,"description":"+2 no ataque"},{"id":"penetrante","name":"Penetrante","cost":1,"description":"Ignora resistência"},{"i… | [{"id":"amplo","name":"Amplo","cost":3,"description":"Seu ataque atinge todas as criaturas em alcance curto (incluindo aliados, mas não você mesmo). Faça um úni… |
| poderes/habilidades_de_raca/centauro/ginete_natural.json | description | Você é considerado montado para efeito de fazer investidas e para benefícios das armas que empunha, e pode escolher o poder Carga de Cavalaria mesmo sem cumprir… | Você é considerado montado para efeito de fazer investidas e para benefícios das armas que empunha, e pode escolher o poder Carga de Cavalaria mesmo sem cumprir… |
| poderes/habilidades_de_raca/ceratops/medo_de_altura.json | description | Se estiver adjacente a uma queda de 3m ou mais (como um buraco ou penhasco), você fica abalado. | Se estiver adjacente a uma queda de 3m ou mais de altura (como um buraco ou penhasco), você fica abalado. |
| poderes/habilidades_de_raca/elfo_do_mar/cria_das_aguas.json | description | Você possui deslocamento de natação igual a seu deslocamento em terra e visão na penumbra. Quando dentro d’água, você recebe percepção às cegas e +2 na Defesa e… | Você possui deslocamento de natação igual a seu deslocamento em terra e visão na penumbra. Quando dentro d'água, você recebe percepção às cegas e +2 na Defesa, … |
| poderes/habilidades_de_raca/elfo_do_mar/dependencia_de_agua.json | description | Se permanecer mais de um dia sem contato com água, você não recupera PM com descanso até voltar para a água (ou, pelo menos, tomar um bom banho!). | Se permanecer mais de um dia sem contato com água, você não recupera PM com descanso até voltar para a água (ou, pelo menos, tomar um bom banho). |
| poderes/habilidades_de_raca/finntroll/intolerancia_a_luz.json | description | Você recebe sensibilidade a luz e, quando exposto à luz do sol ou similar, não consegue ativar sua Regeneração | Você recebe sensibilidade a luz e, quando exposto à luz do sol ou similar, não consegue ativar sua Regeneração Vegetal. |
| poderes/habilidades_de_raca/harpia/grito_aterrorizante.json | description | Você pode gastar uma ação padrão e 1 PM para emitir um grito estridente. Criaturas em alcance curto ficam abaladas (Von CD Car evita). | Você pode gastar uma ação padrão e 1 PM para emitir um grito estridente. Criaturas em alcance curto ficam abaladas (Vontade CD Carisma evita). |
| poderes/habilidades_de_raca/hobgoblin/metalurgia_hobgoblin.json | description | Você recebe +2 em Ofício (armeiro) e, se for treinado nesta perícia, pode fabricar armas e armaduras superiores com uma melhoria. Se aprender a fabricar itens s… | Você recebe +2 em Ofício (armeiro) e, se for treinado nesta perícia, pode fabricar armas e armaduras superiores com uma melhoria. Se aprender a fabricar itens s… |
| poderes/habilidades_de_raca/kallyanach/bencao_de_kallyadranoch.json | description | Escolha dois dos poderes a seguir. Uma vez por patamar, você pode escolher uma bênção no lugar de um poder de classe. | Escolha dois dos poderes a seguir: Armamento Kallyanach, Asas Dracônicas, Escamas Elementais, Prática Arcana, Sentidos Dracônicos ou Sopro de Dragão. Uma vez po… |
| poderes/habilidades_de_raca/kallyanach/escamas_elementais.json | description | Sua pele é recoberta de escamas resistentes e brilhantes, que fornecem +2 na Defesa e aumentam a RD de sua Herança Dracônica para 10. | Sua pele é recoberta de escamas resistentes e brilhantes, que fornecem +2 na Defesa e aumentam a redução de dano de sua Herança Dracônica para 10. |
| poderes/habilidades_de_raca/kallyanach/heranca_draconica.json | description | Você pode lançar essa magia (atributo-chave Inteligência). Caso aprenda novamente essa magia, seu custo diminui em –1 PM. Você pode escolher esta bênção mais de… | Você é uma criatura do tipo monstro e recebe redução 5 contra um tipo de dano a sua escolha entre ácido, eletricidade, fogo, frio, luz ou trevas. |
| poderes/habilidades_de_raca/kallyanach/pratica_arcana.json | description | Escolha uma magia arcana de 1º círculo que cause dano do mesmo tipo de sua | Escolha uma magia arcana de 1º círculo que cause dano do mesmo tipo de sua Herança Dracônica. Você pode lançar essa magia (atributo-chave Inteligência). Caso ap… |
| poderes/habilidades_de_raca/kallyanach/sopro_de_dragao.json | description | Você pode gastar uma ação padrão e 1 PM para soprar um cone de 6m que causa 1d12 pontos de dano do tipo de sua Herança Dracônica (Ref CD Constituição reduz à me… | Você pode gastar uma ação padrão e 1 PM para soprar um cone de 6m que causa 1d12 pontos de dano do tipo de sua Herança Dracônica (Reflexos CD Constituição reduz… |
| poderes/habilidades_de_raca/kappa/cura_das_aguas.json | description | Você pode lançar a magia Curar Ferimentos (atributo-chave Sabedoria). Caso aprenda novamente essa magia, seu custo diminui em –1 PM. Você não pode usar esta hab… | Você pode lançar a magia Curar Ferimentos (atributo-chave Sabedoria). Caso aprenda novamente essa magia, seu custo diminui em –1 PM. Você não pode usar esta hab… |
| poderes/habilidades_de_raca/kappa/tigela_dagua.json | name | Tigela D’água | Tigela D'água |
| poderes/habilidades_de_raca/kobolds/ajuntamento_escamoso.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/amontoados.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/amontoados.json | description | Vocês são considerados uma criatura Grande para efeitos de espaço ocupado e modificadores de manobras de combate. Além disso, podem se organizar em qualquer for… | Vocês são considerados uma criatura Grande para efeitos de espaço ocupado e modificadores de manobras de combate. Além disso, podem se organizar em qualquer for… |
| poderes/habilidades_de_raca/kobolds/armadilha_terrivel.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/armadilha_terrivel.json | description | Escolham uma magia de 1º círculo que tenha como alvo uma criatura ou que tenha um efeito em área e que cause dano ou um efeito negativo (como uma condição ou pe… | Escolham uma magia de 1º círculo que tenha como alvo uma criatura ou que tenha um efeito em área e que cause dano ou um efeito negativo (como uma condição ou pe… |
| poderes/habilidades_de_raca/kobolds/diferentao.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/exfamiliar.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/exfamiliar.json | description | Vocês recebem +2 PM e os benefícios de um tipo de familiar, escolhidos entre os familiares básicos de arcanista (veja Tormenta20, p. 38). Se não tiverem um atri… | Vocês recebem +2 PM e os benefícios de um tipo de familiar, escolhidos entre os familiares básicos de arcanista (Tormenta20, p.38). Se não tiverem um atributo-c… |
| poderes/habilidades_de_raca/kobolds/o_ousado.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/o_ousado.json | description | Uma vez por cena, vocês podem gastar 1 PM e uma ação de movimento para que um membro do bando se afaste e aja sozinho. Ele age a partir da sua próxima rodada, t… | Uma vez por cena, vocês podem gastar 1 PM e uma ação de movimento para que um membro do bando se afaste e aja sozinho. Ele age a partir da sua próxima rodada, t… |
| poderes/habilidades_de_raca/kobolds/organizadinhos.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/os_do_fundo.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/pestes_oportunistas.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/praga_monstruosa.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/praga_monstruosa.json | description | Vocês são criaturas do tipo monstro e recebem visão no escuro e +2 em | Vocês são criaturas do tipo monstro e recebem visão no escuro e +2 em Sobrevivência. |
| poderes/habilidades_de_raca/kobolds/somos_explosivos.json | race | kobolds | kobold |
| poderes/habilidades_de_raca/kobolds/somos_explosivos.json | description | Vocês podem gastar uma ação completa, 1 PM e uma quantidade de PV (limitado pelo seu nível) para arremessar um kobold explosivo em um ponto em alcance curto. Cr… | Vocês podem gastar uma ação completa, 1 PM e uma quantidade de PV (limitado pelo seu nível) para arremessar um kobold explosivo em um ponto em alcance curto. Cr… |
| poderes/habilidades_de_raca/minauro/mente_aberta.json | description | Você recebe +2 em | Você recebe +2 em Diplomacia e Investigação. |
| poderes/habilidades_de_raca/nagah/fraquezas_ofidicas.json | description | Você sofre 1 ponto de dano adicional para cada dado de dano de frio e –5 em testes de resistência contra Músicas de bardo. | Você sofre 1 ponto de dano adicional para cada dado de dano de frio e -5 em testes de resistência contra Músicas de bardo. |
| poderes/habilidades_de_raca/nagah/inocencia_dissimulada.json | description | Você recebe +2 em Enganação e pode gastar 2 PM para substituir um teste de perícia originalmente baseada em Inteligência, Sabedoria ou | Uma vez por cena, você pode substituir um teste de perícia por um teste de Enganação. |
| poderes/habilidades_de_raca/nezumi/empunhadura_poderosa.json | description | Ao usar uma arma feita para uma categoria de tamanho maior que a sua (por exemplo, uma arma aumentada para uma criatura Pequena ou Média), a penalidade que você… | Ao usar uma arma feita para uma categoria de tamanho maior que a sua (por exemplo, uma arma aumentada para uma criatura Pequena ou Média), a penalidade que você… |
| poderes/habilidades_de_raca/ogro/camada_de_ingenuidade.json | description | Você sofre –5 em | Você sofre –5 em Intuição e Vontade. |
| poderes/habilidades_de_raca/pteros/ligacao_natural.json | description | Você possui uma ligação mental com uma criatura inteligente (Int –3 ou mais). Vocês podem se comunicar mentalmente em alcance longo e sempre sabem em que direçã… | Você possui uma ligação mental com uma criatura inteligente (Inteligência –3 ou mais). Vocês podem se comunicar mentalmente em alcance longo e sempre sabem em q… |
| poderes/habilidades_de_raca/pteros/sentidos_rapinantes.json | description | Você recebe visão na penumbra e +2 em Percepção e | Você recebe visão na penumbra e +2 em Percepção e Sobrevivência. |
| poderes/habilidades_de_raca/soterrado/esquife_de_gelo.json | description | Você recebe redução de corte e perfuração 5 e redução de frio 10. Entretanto, sofre 1 ponto de dano adicional por dado de dano de fogo. Soterrado | Você recebe redução de corte e perfuração 5 e redução de frio 10. Entretanto, sofre 1 ponto de dano adicional por dado de dano de fogo. |
| poderes/habilidades_de_raca/tabrachi/saltador.json | description | Você recebe +10 em testes de | Você recebe +10 em testes de Atletismo para saltar. |
| poderes/habilidades_de_raca/tengu/asas_desorientadoras.json | description | Quando estão livres, suas asas podem ser usadas para distrair seus oponentes. Se não estiver usando-as para voar, você recebe os benefícios de Finta | Quando estão livres, suas asas podem ser usadas para distrair seus oponentes. Se não estiver usando-as para voar, você recebe os benefícios de Finta Aprimorada.… |
| poderes/habilidades_de_raca/tengu/caminhante_do_ceu.json | description | Você pode pairar a 1,5m do chão com deslocamento 9m. Isso permite que você ignore terreno difícil e o torna imune a dano por queda (a menos que esteja inconscie… | Você pode pairar a 1,5m do chão com deslocamento 9m. Isso permite que você ignore terreno difícil e o torna imune a dano por queda (a menos que esteja inconscie… |
| poderes/habilidades_de_raca/trog_anao/quase_anao.json | description | Você é uma criatura do tipo monstro e recebe visão no escuro e +1 PV por nível. Além disso, seu deslocamento é 6m (em vez de 9m), mas não é reduzido por uso de … | Você é uma criatura do tipo monstro e recebe visão no escuro e +1 ponto de vida por nível. Além disso, seu deslocamento é 6m (em vez de 9m), mas não é reduzido … |
| poderes/habilidades_de_raca/yidishan/natureza_organica.json | description | Você se torna treinado em uma perícia (que não precisa ser da sua classe) ou recebe um poder geral a sua escolha. Como alternativa, você pode ser um yidishan de… | Você se torna treinado em uma perícia (que não precisa ser da sua classe) ou recebe um poder geral a sua escolha. Como alternativa, você pode ser um yidishan de… |
| poderes/habilidades_de_raca/yidishan/pecas_metalicas.json | description | As partes mecânicas que complementam seu corpo fornecem +2 na Defesa, mas impõem uma penalidade de armadura de –2. Longevidade x5. | As partes mecânicas que complementam seu corpo fornecem +2 na Defesa, mas impõem uma penalidade de armadura de –2. |
| racas/bugbear.json | description | Grandes goblinoides brutais e peludos, com sentidos predatórios aguçados e apetite pelo terror de suas presas. | Goblins gigantes, de corpos imensos e pernas desproporcionalmente curtas que fazem parecer desajeitados e lentos — uma imagem enganosa, pois são mais rápidos e … |
| racas/centauro.json | description | Nômades orgulhosos com tronco humanoide e corpo inferior de cavalo, mestres da cavalaria e das planícies. | Vivem em pequenas comunidades silvestres, ocultas em florestas, planícies e savanas — gregários entre si, mas reservados com estranhos. Em suas comunidades, caç… |
| racas/ceratops.json | description | Povo-trovão robusto com gola óssea e chifres frontais imponentes, leais e defensores inabaláveis de suas tribos. | Thera (povo-trovão) alto e forte como um ogro, descendente de enormes quadrúpedes com cabeças blindadas repletas de chifres. Guerreiros truculentos, orgulhosos … |
| racas/ceratops.json | racial_abilities | ["chifres_ceratops","papel_tribal","paquidermico","medo_de_altura_ceratops","devocao_ceratops"] | ["chifres_ceratops","papel_tribal","paquidermico","medo_de_altura_ceratops"] |
| racas/elfo_do_mar.json | description | Primos aquáticos dos elfos terrestres adaptados às profundezas do Grande Oceano, com brânquias e pele em tons oceânicos. | Ser que lembra um elfo terrestre, embora mais baixo e corpulento, de ombros largos, com pele lustrosa perolada azul-acinzentada, grandes orelhas com raios como … |
| racas/finntroll.json | description | Trolls nobres cultos e cruéis com fisiologia vegetal regenerativa, mestres de magia e escravagistas temidos. | Troll nobre, monstro degenerado e arrogante que governa um vasto império subterrâneo, convencido de ser a criatura mais perfeita da existência e de que todos os… |
| racas/finntroll.json | racial_abilities | ["corpo_vegetal","presenca_arcana","regeneracao_vegetal","intolerancia_a_luz","vegetal"] | ["corpo_vegetal","presenca_arcana","regeneracao_vegetal","intolerancia_a_luz"] |
| racas/gnoll.json | description | Humanoides hienídeos agressivos e gregários que caçam em matilhas implacáveis e respeitam a força. | Humanoides com traços de hiena que vivem em regiões ermas, caçando e salteando rotas comerciais menos protegidas. Embora perigosos, são considerados um problema… |
| racas/harpia.json | description | Criaturas aladas predadoras com asas emplumadas e garras rapinantes nos pés, capazes de voar e aterrorizar com seus gritos estridentes. | Monstro que lembra uma mulher humana, velha e sinistra como uma bruxa, com cabelo emaranhado e sujo de sangue, mas com a parte inferior do corpo, pernas e asas … |
| racas/hobgoblin.json | description | Goblinoides disciplinados e militaristas da Aliança Negra, criados para a guerra, estratégia e lealdade hierárquica. | Entre os duyshidakk, hobgoblins são os mais disciplinados: enquanto goblins são caóticos e engenhosos, e bugbears são assassinos brutais, hobgoblins se organiza… |
| racas/kaijin.json | description | Nascidos da contaminação da Tormenta em Tamu-ra, com couraças avermelhadas e força monstruosa, buscando honra ou redenção. | Como os meios-demônios da Tormenta são chamados em Tamu-ra. Por sua terra ter sido corrompida pela tempestade por tantos anos, estes seres são ainda mais fortes… |
| racas/kaijin.json | racial_abilities | ["couraca_rubra","cria_da_tormenta_kaijin","disforme","terror_vivo"] | ["couraca_rubra","cria_da_tormenta_lefou","disforme","terror_vivo"] |
| racas/kallyanach.json | description | Humanoides abençoados com sangue dracônico direto de Kallyadranoch, ostentando escamas, cauda e sopro elemental. | Meio-dragões, humanoides cobertos de escamas robustas, com cabeça adornada de chifres e presas, mãos com garras e grandes asas, nos quais os traços dracônicos p… |
| racas/kallyanach.json | racial_abilities | ["heranca_draconica","bencao_de_kallyadranoch","armamento_kallyanach","asas_draconicas","escamas_elementais","pratica_arcana","heranca_draconica","sentidos_drac… | ["ajuste_de_atributo_kallyanach","heranca_draconica","bencao_de_kallyadranoch"] |
| racas/kallyanach.json | chosen_abilities_amount | 0 | 2 |
| racas/kappa.json | description | Espíritos aquáticos anfíbios com carapaça de tartaruga e prato d'água no topo da cabeça, travessos e leais a promessas. | Demônio aquático tamuraniano com aspecto de tartaruga bípede, face reptiliana, olhos redondos e vermelhos, escamas verde-amareladas e grande carapaça às costas.… |
| racas/kobolds.json | name | Kobolds | Kobold |
| racas/kobolds.json | description | Um personagem kobolds é um ajuntamento de pequenos répteis que agem e lutam em conjunto como uma única entidade engenhosa. | Um personagem kobold é, na verdade, um pequeno grupo dessas criaturinhas tratado como um único indivíduo em termos de regras — um amontoado de kobolds que encon… |
| racas/kobolds.json | racial_abilities | ["ajuntamento_escamoso","praga_monstruosa","sobrevivencia_kobolds","talentos_do_bando","amontoados","armadilha_terrivel","diferentao","exfamiliar","o_ousado","o… | ["ajuntamento_escamoso","praga_monstruosa","sensibilidade_a_luz"] |
| racas/kobolds.json | chosen_abilities_amount | 0 | 2 |
| racas/meio_orc.json | description | Descendentes da união entre humanos e orcs, combinando a versatilidade humana com a ferocidade e resistência orc. | Meios-orcs não unem necessariamente o melhor das duas raças: são mais inteligentes e determinados que orcs, mas não tanto quanto humanos; mais fortes que humano… |
| racas/meio_orc.json | attribute_bonuses | {"forca":2,"outro":1} | {"forca":2} |
| racas/minauro.json | description | Descendentes da mistura de minotauros com humanos ou outras raças, mantendo chifres e determinação mas sem a fobia de labirintos. | Meio-minotauro, fruto da união entre um minotauro e uma fêmea humana, élfica ou qareen (filhas dessa união nascem com a forma da mãe; apenas raramente nasce um … |
| racas/minauro.json | attribute_bonuses | {"forca":1,"outros_dois":1} | {"forca":1} |
| racas/minauro.json | racial_abilities | ["faro_minauro","mente_aberta","diplomacia_e_investigacao"] | ["ajuste_de_atributo_minauro","faro_minotauro","mente_aberta","plurivalente"] |
| racas/moreau.json | description | Habitantes dos Reinos de Moreania abençoados pelos Doze Deuses Animais, com traços da herança de seu clã ancestral. | Povo humanoide-animal da Ilha Nobre (Reinos de Moreania), originado segundo o mito de Doze Animais que pediram aos Irmãos Selvagens Allihanna e Megalokk (a Dama… |
| racas/moreau.json | chosen_abilities_amount | 0 | 1 |
| racas/nagah.json | description | Povo serpentino com tronco humanoide e cauda de cobra em vez de pernas, sutis e ágeis no combate. | Ser de torso humanoide e corpo de serpente, outrora considerado uma raça de devotos de Allihanna — na verdade um elaborado e duradouro disfarce mantido por Sszz… |
| racas/nagah.json | racial_abilities | ["cauda","inocencia_dissimulada","carisma_por_enganacao","fraquezas_ofidicas"] | ["ajuste_de_atributo_nagah","cauda","inocencia_dissimulada","presentes_de_sszzaas","fraquezas_ofidicas"] |
| racas/nezumi.json | description | Humanoides ratos sobreviventes nativos das ilhas de Tamu-ra, conhecidos pela resiliência, velocidade e engenho rústico. | Pessoas-ratos de pelagem cinzenta, grandes orelhas, focinhos alongados, olhos vermelhos e garras ameaçadoras, quase todos marcados por cicatrizes e pedaços falt… |
| racas/nezumi.json | racial_abilities | ["empunhadura_poderosa_nezumi","roedor","sentidos_murideos"] | ["empunhadura_poderosa_nezumi","pequeno_mas_nao_metade","roedor","sentidos_murideos"] |
| racas/ogro.json | description | Gigantescos e musculosos habitantes das montanhas e ermos artonianos com força avassaladora e compleição intimidadora. | Alto e robusto como um antigo carvalho, uma montanha de músculos em forma humanoide encimada por uma cabeça diminuta — tão feio quanto forte, coberto de pelos d… |
| racas/ogro.json | racial_abilities | ["camada_de_ingenuidade","intuicao_e_vontade"] | ["quanto_maior_o_tamanho","maior_a_porrada","camada_de_ingenuidade"] |
| racas/orc.json | description | Guerreiros subterrâneos fortes e honrados, forjados pelas agruras das profundezas e pela tradição tribal. | Talvez o povo humanoide mais brutal e violento de Arton, orcs existem em números vastos espalhados pelo mundo, vivendo em cavernas e túneis tanto por hábito qua… |
| racas/pteros.json | description | Membros alados dos povos-trovão de Galrasia, sábios exploradores dos céus e observadores atentos da natureza. | Thera (povo-trovão) chamado "voador", o único capaz de voar entre os povos-trovão, com braços transformados em asas membranosas e mãos atrofiadas. Formam grande… |
| racas/pteros.json | racial_abilities | ["ligacao_natural","maos_rudimentares","pes_rapinantes_pteros","senhor_dos_ceus","sentidos_rapinantes","sobrevivencia_pteros","devocao_pteros"] | ["ligacao_natural","maos_rudimentares","pes_rapinantes_pteros","senhor_dos_ceus","sentidos_rapinantes"] |
| racas/soterrado.json | description | Variante da raça osteon preservada pelo gelo perpétuo das Uivantes, imbuída com o frio da morte. | Variante da raça osteon encontrada nas Uivantes, formada por esqueletos revestidos de grossas camadas de gelo eterno. Supõe-se que surgem a partir de vítimas so… |
| racas/soterrado.json | attribute_bonuses | {"constituicao":-1,"outros_tres":1} | {"constituicao":-1} |
| racas/soterrado.json | racial_abilities | ["abraco_gelido","esquife_de_gelo"] | ["natureza_esqueletica","preco_da_nao_vida","abraco_gelido","esquife_de_gelo"] |
| racas/tabrachi.json | description | Guerreiros anfibios robustos semelhantes a sapos antropomórficos, mestres da luta com salto e camuflagem pantaneira. | Humanoide com aspecto de um grande sapo, mais conhecido como 'homem-sapo'. Encontrados em pequenos bandos, sempre à procura de vítimas para roubar seus pertence… |
| racas/tabrachi.json | racial_abilities | ["batraquio","linguarudo","saltador","atletismo_para_saltar"] | ["batraquio","linguarudo","saltador"] |
| racas/tengu.json | description | Humanoides com feições e asas de corvo de Tamu-ra, esgrimistas graciosos e ilusionistas naturais. | Povo alado de homens-corvos, vulto humanoide escuro coberto de penas profundamente negras, cabeça de corvo e grandes asas às costas. Guerreiros habilidosos e or… |
| racas/tengu.json | racial_abilities | ["asas_desorientadoras","aprimorada","caminhante_do_ceu","espirito_corvino"] | ["asas_desorientadoras","caminhante_do_ceu","espirito_corvino"] |
| racas/trog_anao.json | description | Variante reptiliana menor dos trogs com a resistência obstinada dos anões e mau cheiro característico. | Uma estranha combinação entre um anão e um homem-lagarto: estatura atarracada, face reptiliana escamada e a rabugice somada de ambos. Trogs temem os deuses mais… |
| racas/trog_anao.json | racial_abilities | ["quase_anao","metade"] | ["mau_cheiro","mordida_trog","sangue_frio","quase_anao"] |
| racas/velocis.json | description | Povo-trovão velociraptor veloz e caçador implacável das savanas e florestas densas de Galrasia. | Thera (povo-trovão) parecido com um antílope, verdadeira máquina de correr e saltar, entre as criaturas terrestres mais rápidas de Arton. Nômades que vivem em c… |
| racas/velocis.json | racial_abilities | ["atraves_de_espinheiros","sentidos_selvagens_velocis","velocista_da_planicie","devocao_velocis"] | ["atraves_de_espinheiros","sentidos_selvagens_velocis","velocista_da_planicie"] |
| racas/voracis.json | description | Predadores bípedes ferozes com garras afiadas e dentes serrilhados, caçadores implacáveis de presas grandes. | Thera (povo-trovão) também conhecido como "caçadoras", entre os humanoides mais agressivos de Arton, temidas até pelos outros thera. Lembram uma mulher baixa e … |
| racas/voracis.json | racial_abilities | ["garras","rainha_da_selva","sentidos_selvagens_voracis","devocao_voracis"] | ["garras","rainha_da_selva","sentidos_selvagens_velocis"] |
| racas/yidishan.json | description | Híbridos mecânico-orgânicos que combinam carne e componentes metálicos ou mecânicos em simbiose. | Meio-golem criado pelos darash para sobreviver à própria pestilência e prolongar sua longevidade, substituindo órgãos naturais por partes mecânicas. O resultado… |
| racas/yidishan.json | attribute_bonuses | {"carisma":-2,"outros_tres":1} | {"carisma":-2} |
| regras/manobras_de_combate.json | description | Uma manobra é um ataque corpo a corpo para fazer algo diferente de causar dano — como arrancar a arma do oponente ou empurrá-lo para um abismo. Não é possível f… | Uma manobra é um ataque corpo a corpo para fazer algo diferente de causar dano. Não é possível fazer manobras com ataques à distância. Faça um teste de manobra … |
| regras/regras_adicionais_de_ameacas.json | description | Regras sobre combate, CDs, morte, ND S/S+ e magias em criaturas no papel de ameaças (Capítulo 2). | Regras que complementam e esclarecem o uso de ataques, habilidades e morte por ameaças, condições de itens, parceiros de ameaças, recompensas por vários inimigo… |
| regras/tamanhos.json | name | Tamanho de Criaturas | Categorias de Tamanho |
| regras/tamanhos.json | description | Toda criatura possui uma categoria de tamanho que define seu espaço ocupado, alcance natural e modificadores de furtividade e manobras. Esses valores são aprese… | Tabela 1-21: Tamanho de Criaturas. Criaturas têm categorias de tamanho que afetam Furtividade e testes de manobra, além do espaço que ocupam. |
| regras/tamanhos.json | categorias | [{"id":"minusculo","name":"Minúsculo","exemplos":["Falcão","rato","sílfide"],"espaco_ocupado":1.5,"modificador_furtividade":5,"modificador_manobras":-5,"ordem":… | [{"id":"minusculo","name":"Minúsculo","exemplos":["Falcão","rato","sílfide"],"espaco_ocupado_metros":1.5,"modificador_furtividade":5,"modificador_manobras":-5},… |

## Ids corrigidos pelo upstream (4)

- poderes/habilidades_de_classe/bucaneiro/amigos_do_porto.json: `amigo_do_porto` virou `amigos_do_porto`
- poderes/habilidades_de_classe/bucaneiro/esquiva_sagaz.json: `esquiva_sagz` virou `esquiva_sagaz`
- poderes/habilidades_de_classe/bucaneiro/insolencia.json: `insolenica` virou `insolencia`
- poderes/habilidades_de_classe/cacador/ponto_fraco.json: `ponto_fraco` virou `ponto_fraco_cacador`

## Só existem aqui (81)

- deuses/hippion.json
- equipamentos/itens/animais/cavalo_glacial.json
- equipamentos/itens/animais/gorlogg.json
- equipamentos/itens/animais/grifo.json
- equipamentos/itens/animais/hienodonte.json
- equipamentos/itens/animais/lobo_das_cavernas.json
- itens_superiores/materiais_especiais/casca_de_carapaca.json
- itens_superiores/materiais_especiais/concha_do_dragao_marinho.json
- itens_superiores/materiais_especiais/coral_de_namalkah.json
- itens_superiores/materiais_especiais/couro_de_lendas.json
- itens_superiores/materiais_especiais/escamas_de_wyrm.json
- itens_superiores/materiais_especiais/espada_de_coral.json
- itens_superiores/materiais_especiais/fio_de_seda_monstro.json
- itens_superiores/materiais_especiais/madeira_de_tronco_de_ferro.json
- itens_superiores/materiais_especiais/marfim_de_mamute.json
- itens_superiores/materiais_especiais/metal_meteorico.json
- itens_superiores/materiais_especiais/obsidiana_de_doherimm.json
- itens_superiores/materiais_especiais/osso_de_megalokk.json
- itens_superiores/materiais_especiais/pederneira_vulcanica.json
- itens_superiores/materiais_especiais/prata_draconica.json
- itens_superiores/melhorias/armaduras_escudos/anatomia_monstruosa.json
- itens_superiores/melhorias/armaduras_escudos/camuflada.json
- itens_superiores/melhorias/armaduras_escudos/macabra.json
- itens_superiores/melhorias/armas/envenenada.json
- itens_superiores/melhorias/armas/improvavel.json
- itens_superiores/melhorias/armas/sedenta.json
- poderes/habilidades_de_raca/ceratops/devocao.json
- poderes/habilidades_de_raca/finntroll/vegetal.json
- poderes/habilidades_de_raca/golem_desperto/barro.json
- poderes/habilidades_de_raca/golem_desperto/bronze.json
- poderes/habilidades_de_raca/golem_desperto/carne.json
- poderes/habilidades_de_raca/golem_desperto/chassi.json
- poderes/habilidades_de_raca/golem_desperto/criatura_artificial.json
- poderes/habilidades_de_raca/golem_desperto/espelhos.json
- poderes/habilidades_de_raca/golem_desperto/ferro.json
- poderes/habilidades_de_raca/golem_desperto/gelo_eterno.json
- poderes/habilidades_de_raca/golem_desperto/pedra.json
- poderes/habilidades_de_raca/golem_desperto/sucata.json
- poderes/habilidades_de_raca/kaijin/cria_da_tormenta.json
- poderes/habilidades_de_raca/kaijin/tesouro_metade.json
- poderes/habilidades_de_raca/kappa/oceano.json
- poderes/habilidades_de_raca/kobolds/sobrevivencia.json
- poderes/habilidades_de_raca/kobolds/talentos_do_bando.json
- poderes/habilidades_de_raca/mashin/adaptacao_elemental.json
- poderes/habilidades_de_raca/mashin/arma_acoplada.json
- poderes/habilidades_de_raca/mashin/arma_elemental.json
- poderes/habilidades_de_raca/mashin/auxilio_de_mira.json
- poderes/habilidades_de_raca/mashin/caminho_da_perfeicao.json
- poderes/habilidades_de_raca/mashin/canalizar_reparos.json
- poderes/habilidades_de_raca/mashin/canhao_energetico.json
- poderes/habilidades_de_raca/mashin/maravilha_mecanica.json
- poderes/habilidades_de_raca/mashin/saque_rapido_para_usala.json
- poderes/habilidades_de_raca/meio_orc/tesouro_padrao.json
- poderes/habilidades_de_raca/minauro/diplomacia_e_investigacao.json
- poderes/habilidades_de_raca/minauro/faro.json
- poderes/habilidades_de_raca/moreau/heranca.json
- poderes/habilidades_de_raca/nagah/carisma_por_enganacao.json
- poderes/habilidades_de_raca/ogro/intuicao_e_vontade.json
- poderes/habilidades_de_raca/pteros/devocao.json
- poderes/habilidades_de_raca/pteros/sobrevivencia.json
- poderes/habilidades_de_raca/pteros/wynna.json
- poderes/habilidades_de_raca/tabrachi/atletismo_para_saltar.json
- poderes/habilidades_de_raca/tengu/aprimorada.json
- poderes/habilidades_de_raca/tengu/equipamento_katana.json
- poderes/habilidades_de_raca/trog_anao/metade.json
- poderes/habilidades_de_raca/velocis/devocao.json
- poderes/habilidades_de_raca/voracis/devocao.json
- poderes/habilidades_de_raca/voracis/sentidos_selvagens.json
- poderes/habilidades_de_raca/yidishan/tesouro_metade.json
- racas/golem_desperto.json
- racas/mashin.json
- regras/acao_completa.json
- regras/acao_de_movimento.json
- regras/acao_livre.json
- regras/acao_padrao.json
- regras/habilidades_gerais_de_ameacas.json
- regras/penalidade_de_armadura.json
- regras/reacao.json
- regras/regras_de_parceiros.json
- regras/tipos_de_acoes.json
- regras/tipos_de_criaturas.json

## Removidos no upstream e mantidos aqui (1)

- poderes/habilidades_de_classe/ladino/integrante_de_guilda.json

## Índice remissivo do livro básico

O índice nunca é importado sozinho, porque a paginação dos dois projetos difere.

Termos que só o upstream tem (65):

- abalado (condição), p. 394
- acólito (origem), p. 85
- amigo dos animais (origem), p. 85
- amnésico (origem), p. 86
- apavorado (condição), p. 394
- arcanista (classe), p. 36
- aristocrata (origem), p. 86
- Arsenal (deus), p. 98
- artesão (origem), p. 86
- artista (origem), p. 86
- assistente de laboratório (origem), p. 87
- Azgher (deus), p. 98
- bárbaro (classe), p. 40
- bardo (classe), p. 43
- batedor (origem), p. 88
- bucaneiro (classe), p. 46
- caçador (classe), p. 49
- capanga (origem), p. 88
- cavaleiro (classe), p. 52
- cego (condição), p. 394
- charlatão (origem), p. 88
- circense (origem), p. 89
- clérigo (classe), p. 56
- criminoso (origem), p. 89
- curandeiro (origem), p. 89
- debilitado (condição), p. 393
- desprevenido (condição), p. 394
- druida (classe), p. 60
- enjoado (condição), p. 395
- eremita (origem), p. 89
- escravo (origem), p. 89
- esmorecido (condição), p. 394
- estudioso (origem), p. 90
- exausto (condição), p. 394
- fatigado (condição), p. 395
- fazendeiro (origem), p. 90
- forasteiro (origem), p. 90
- fraco (condição), p. 395
- frustrado (condição), p. 395
- gladiador (origem), p. 90
- guarda (origem), p. 91
- guerreiro (classe), p. 64
- herdeiro (origem), p. 91
- herói camponês (origem), p. 91
- imóvel (condição), p. 395
- inconsciente (condição), p. 395
- indefeso (condição), p. 395
- inventor (classe), p. 67
- ladino (classe), p. 72
- lento (condição), p. 395
- lutador (classe), p. 75
- marujo (origem), p. 92
- mateiro (origem), p. 92
- membro de guilda (origem), p. 92
- mercador (origem), p. 93
- minerador (origem), p. 93
- nobre (classe), p. 78
- nômade (origem), p. 93
- paladino (classe), p. 81
- pivete (origem), p. 93
- refugiado (origem), p. 93
- sangrando (condição), p. 395
- seguidor (origem), p. 94
- selvagem (origem), p. 94
- sereia, p. 29

Mesmo termo, outra página (97):

- aço-rubi: nosso 172, upstream 166
- adaga: nosso 152, upstream 146
- adamante: nosso 172, upstream 166
- Aharadak: nosso 102, upstream 96
- alabarda: nosso 152, upstream 146
- alfange: nosso 152, upstream 146
- Allihanna: nosso 103, upstream 97
- anão: nosso 26, 382, upstream 20
- arco curto: nosso 152, upstream 146
- arco longo: nosso 152, upstream 146
- armadura acolchoada: nosso 158, upstream 154
- armadura completa: nosso 160, upstream 154
- armadura de couro: nosso 158, upstream 154
- azagaia: nosso 152, upstream 146
- besta leve: nosso 152, upstream 146
- besta pesada: nosso 152, upstream 146
- bordão: nosso 153, upstream 147
- brunea: nosso 159, upstream 154
- chicote: nosso 153, upstream 147
- cimitarra: nosso 153, upstream 147
- clava: nosso 153, upstream 147
- corrente de espinhos: nosso 153, upstream 147
- cota de malha: nosso 160, upstream 154
- couraça: nosso 160, upstream 154
- couro batido: nosso 158, upstream 154
- Cura Gentil: nosso 139, upstream 133
- Curandeira Perfeita: nosso 139, upstream 133
- dahllan: nosso 27, upstream 21
- Dom da Esperança: nosso 139, upstream 133
- Dom da Ressurreição: nosso 139, upstream 133
- Dom da Verdade: nosso 139, upstream 133
- elfo: nosso 28, 383, upstream 22
- Escamas Dracônicas: nosso 139, upstream 133
- Escudo Mágico: nosso 139, upstream 133
- espada bastarda: nosso 153, upstream 147
- espada curta: nosso 154, upstream 148
- Espada Justiceira: nosso 139, upstream 133
- espada longa: nosso 154, upstream 148
- Espada Solar: nosso 139, upstream 133
- Farsa do Fingidor: nosso 139, upstream 133
- Fé Guerreira: nosso 139, upstream 133
- florete: nosso 154, upstream 148
- foice: nosso 154, upstream 148
- funda: nosso 154, upstream 148
- Forma de Macaco: nosso 140, upstream 133
- gadanho: nosso 153, upstream 148
- gelo eterno: nosso 172, upstream 166
- gibão de peles: nosso 160, upstream 154
- goblin: nosso 29, upstream 23
- golem: nosso 33, upstream 27
- Golpista Divino: nosso 140, upstream 133
- humano: nosso 25, upstream 19
- Hyninn: nosso 104, upstream 98
- hynne: nosso 33, upstream 27
- Inimigo de Tenebra: nosso 140, upstream 133
- Kallyadranoch: nosso 105, upstream 99
- katana: nosso 154, upstream 148
- Khalmyr: nosso 103, upstream 99
- Kiai Divino: nosso 140, upstream 133
- kliren: nosso 34, upstream 28
- lança: nosso 154, upstream 148
- lança montada: nosso 154, upstream 148
- lefou: nosso 30, upstream 24
- Lena: nosso 105, upstream 99
- Lin-Wu: nosso 103, upstream 100
- loriga segmentada: nosso 160, upstream 154
- maça: nosso 155, upstream 149
- machadinha: nosso 155, upstream 149
- machado anão: nosso 155, upstream 149
- machado de batalha: nosso 150, upstream 149
- machado de guerra: nosso 155, upstream 149
- machado táurico: nosso 155, upstream 149
- madeira Tollon: nosso 173, upstream 167
- mangual: nosso 155, upstream 149
- Manto da Penumbra: nosso 140, upstream 133
- Marah: nosso 103, upstream 101
- martelo de guerra: nosso 155, upstream 149
- matéria vermelha: nosso 173, upstream 167
- medusa: nosso 34, upstream 28
- Megalokk: nosso 103, upstream 101
- meia armadura: nosso 159, upstream 154
- Mente Vazia: nosso 140, upstream 133
- minotauro: nosso 31, upstream 25
- mitral: nosso 173, upstream 167
- montante: nosso 156, upstream 150
- mosquete: nosso 156, upstream 150
- Nimb: nosso 103, upstream 102
- Oceano: nosso 103, upstream 102
- Olhar Amedrontador: nosso 140, upstream 133
- osteon: nosso 35, upstream 29
- Palavras de Bondade: nosso 140, upstream 133
- picareta: nosso 154, upstream 150
- pique: nosso 156, upstream 150
- pistola: nosso 156, upstream 150
- qareen: nosso 32, upstream 26
- rede: nosso 156, upstream 150
- sílfide: nosso 36, upstream 30
