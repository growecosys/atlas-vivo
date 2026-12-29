# Atlas Vivo

Aplicação de ciência cidadã em português. O acervo recebe ocorrências de biodiversidade, devolve pareceres a quem contribuiu e exporta os registros aprovados em CSV com termos Darwin Core. O painel mostra registros aprovados por período, país, célula geográfica e protocolo, além de participantes e nomes científicos distintos. Esses totais descrevem a atividade registrada.

## Arquitetura

- Worker, SQLite/D1 e cliente sem framework. O cadastro utiliza a carteira integrada WaaP da human.tech. O servidor verifica uma assinatura vinculada a domínio, carteira e desafio único antes de emitir a sessão.
- Após entrar, o participante autoriza o compartilhamento do e-mail da carteira. O servidor trata o dado recebido do navegador como uma solicitação. Em **Sua conta**, o participante solicita o código pelo botão **Enviar código por e-mail**. O Resend recebe o pedido quando o remetente está configurado. A equipe também pode gerar e entregar um código manual. O primeiro administrador vincula a carteira usando a sessão autenticada do provedor de hospedagem, cujo e-mail precisa coincidir com `ADMIN_EMAIL`. Depois pode autorizar revisores entre as contas confirmadas. O revisor precisa ser uma pessoa diferente da autora da observação.
- A projeção pública exclui coordenadas exatas, autoria, notas e evidências. A proteção padrão reduz data ao mês e localização ao país. A equipe pode ativar a proteção na revisão. O código Rust do Burin Core calcula as células não sensíveis no perfil OGC rHEALPix, nível 3. As coordenadas permanecem no armazenamento privado do app.
- Os metadados de projeto, acervo e observação estão em `/api/metadata`. A estrutura usa PPSR Core como referência. `/api/darwin-core.csv` exporta o acervo aberto. Os domínios do CSIAF e metas dos ODS podem orientar futuras avaliações de impacto com dados específicos.
- O Ethereum Attestation Service na Ethereum Sepolia registra uma prova revogável do resumo da versão pública de cada observação, quando o revisor decide atestar. O verificador usa o recibo, contrato, esquema, emissor, destinatário e conteúdo esperados. A decisão científica continua registrada no banco. O esquema de revisão usa endereço nulo como destinatário.
- O selo voluntário de primeira contribuição usa o modelo de consentimento e autoridade do projeto [ZBadges](https://github.com/starling-foundries/ZBadges), adaptado para EAS. O endereço do participante fica público na emissão do selo. O emissor pode revogar. Cada operação na rede requer autorização na carteira e gás Sepolia.

## Executar e testar

Com Node.js 24 e npm, rode `npm ci`, `npm run build` e `npm test`. `npm run dev` inicia uma instância local com SQLite em memória. A promoção inicial de administrador usa a identidade injetada pela hospedagem. Os testes representam essa identidade no ambiente isolado.

A compilação usa o módulo proveniente de [Burin Core](https://github.com/starling-foundries/burin-core), fixado em `aba299df3828666098ade4da5bc805e0bc0b5079`. Para recompilá-lo, instale Rust e o alvo `wasm32-unknown-unknown` e execute `bash scripts/geo.sh`. O build traduz WebAssembly para JavaScript antes da implantação. A licença segue em `geo/LICENSE-burin`.

## Configurar na hospedagem

Configure `ADMIN_EMAIL` como variável protegida. Uma instância Sites fornece D1 com a vinculação `DB`. Opcionalmente configure `SEPOLIA_RPC_URL`. Para confirmação automática, configure `RESEND_API_KEY` (ou use a chave existente `resend-api`) e `RESEND_FROM_EMAIL` com um endereço de um domínio verificado no Resend. A chave fica no servidor. Em **Área da equipe**, selecione **Primeiro acesso da administração**, entre com a conta autorizada na hospedagem e conecte a carteira human.tech. Abra **Sua conta**, autorize o e-mail e então abra **Administração**. Em **Esquemas EAS**, registre ou confira os dois esquemas. A carteira precisa de ETH de teste para assinar transações de registro, emissão ou revogação.

Imagem da capa por [José Bran](https://commons.wikimedia.org/wiki/File:Parque_Estadual_da_Serra_do_Mar_Jose_Bran_10.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), com recorte e sobreposição no layout.

## Carteira externa e patrocínio Sepolia

Em **Carteira para implantação**, escolha uma extensão detectada e clique em **Conectar carteira externa**. A conexão exibe a conta e só troca para Sepolia quando uma transação é solicitada. A conexão e a implantação podem ser feitas em uma nova aba caso a extensão não seja detectada na visualização incorporada. O painel usa essa carteira para registrar esquemas EAS e operar a tesouraria. O login, os pareceres e as atestações continuam vinculados à carteira human.tech. O registro dos esquemas é permissionless. Uma carteira externa pode implantá-los e a confirmação confere os esquemas na Sepolia.

Em **Administração**, selecione uma carteira com ETH Sepolia e implante ou vincule o contrato. A carteira que implanta é a proprietária. Depois, financie a tesouraria e a carteira da automação em campos separados, inclua contas confirmadas e ative o patrocínio. O contrato permite pausar e devolver o saldo à proprietária. Em cada rodada semanal, até 100 carteiras recebem 0,001 ETH Sepolia. São elegíveis as contas com e-mail confirmado entre as 100 primeiras registradas, ordenadas por data de cadastro. O conjunto on-chain cresce quando a administração adiciona as confirmações pendentes.

A carteira da automação tem permissão apenas para executar as rodadas. Configure sua chave como segredo `SPONSOR_RUNNER_KEY`. O endpoint `POST /api/sponsorship/weekly` é um gatilho fixo, sem argumentos. A tesouraria começa pausada, só envia para as carteiras cadastradas pelo proprietário e limita cada uma a um pagamento por semana de calendário. O contrato requer a rede Sepolia. A execução é serializada e persiste a transação assinada antes do envio para retomar uma transmissão interrompida.

## Idiomas

A rota `/` serve português brasileiro e `/en` serve inglês. O seletor mantém a página atual. Os catálogos em `src/locales/` localizam textos da interface, erros da API e descrições da exportação. O CSV preserva os nomes das colunas Darwin Core. Nomes de espécies, relatos, pareceres, identificadores e conteúdo externo ficam no idioma de origem. O texto canônico usado para calcular atestações permanece no formato em que foi registrado. A configuração de idioma do app também determina o idioma dos e-mails de confirmação e do texto de autenticação assinado.

## Dados abertos e pesquisa

A seção Pesquisa usa perguntas e especificações em `src/research-designs.js`, com as fontes e a literatura em `src/research-content.js`. As séries anuais vêm de FAO, Protected Planet e GBIF. O contexto inclui precipitação média, área terrestre e população do Banco Mundial e SoilGrids 2.0 agregado aos polígonos Natural Earth 1:50m. A junção usa códigos ISO e regiões ISO/M49. O recorte nacional pode diferir ligeiramente entre fontes, especialmente em territórios ultramarinos.

Para atualizar as séries anuais, execute `python scripts/research-data.py`. Para gerar também o contexto, instale `rasterio` e `pyshp` e execute `python scripts/research-context.py`. O segundo comando usa as edições de referência de 2021 para chuva e área terrestre e a extensão temporal do instantâneo anual para população. Compare a cobertura e execute `npm run build` e `npm test` antes de publicar.

Pearson, Spearman, regressão linear e ajustes descritivos usam a mesma amostra completa por desenho. O ajuste usa resíduos de regressões sobre os controles e a categoria continente. O R² parcial e a sensibilidade por retirada de continente não corrigem dependência espacial. O CSV inclui os valores de entrada, controles, transformações, resíduos, anos e datas de extração.


### Métodos da pesquisa

`src/research-evidence.js` registra como os artigos analisaram seus dados e quais desenhos podem ser adaptados à escala nacional. As funções em `src/research-methods.js` separam avaliação preditiva, descrição e inferência aproximada. Cada método exporta seu próprio conjunto de dados. A dispersão exploratória continua com a amostra e o CSV próprios.

- Clima usa validação deixando um continente por vez de fora, com erro calculado somente quando a chuva está no intervalo dos demais continentes.
- Solo usa mediana e quartis por faixa de uso agrícola e recalcula a mediana com maior cobertura espacial do mapa.
- Conservação exige uma série anual completa para cada país e mantém os grupos de proteção inicial fixos ao longo da trajetória.
- Uso da terra usa duas médias trienais completas e não sobrepostas. As estimativas ajustadas trazem intervalos assintóticos do tipo Conley com núcleo de Wendland C2 em distância de corda, nos alcances de 1.000 e 2.000 km. O script `python scripts/research-geography.py` atualiza os pontos aproximados usados para as distâncias. As conclusões são condicionais ao modelo e à configuração espacial.
- GBIF usa um modelo de contagens com a área terrestre como exposição e taxa de referência por continente. O painel exibe dispersão residual e mantém as razões de taxas descritivas.

### Mapas e ciclos bibliográficos

`src/research-review.js` contém as sínteses narrativas bilíngues do ciclo de 22 de dezembro de 2026. Cada tema registra estudos, termos de busca e uma pergunta de continuidade. Os resultados científicos publicados e as visualizações nacionais ficam identificados no painel. Os gráficos resumem as amostras dos métodos e podem ter menos países que as camadas de mapa.

Os mapas temáticos usam limites simplificados de unidades cartográficas 1:50m do Natural Earth, em projeção Equal Earth, cruzados por códigos ISO. As duas cores ou escalas são independentes por indicador e permanecem fixas ao mudar ano ou continente. O cinza identifica valores ausentes e delimitações sem associação com a base. Para regenerar os caminhos, instale `pyshp` e `shapely` e execute `python scripts/research-atlas.py`.

### Biomas brasileiros

O recorte Brasil expõe a Coleção 11 v1 do MapBiomas, com 41 anos de cobertura em seis biomas e 49 interseções entre biomas e estados. O mapa usa geometrias simplificadas da edição de 2025 do IBGE para a visualização. Os limites são independentes das estatísticas de área, que vêm das planilhas do MapBiomas.

Os indicadores agrupam os códigos de cobertura explícitos no script e usam a área observada como denominador. As quatro transições usam diretamente os intervalos de cinco anos ou mais das matrizes oficiais. Uma transição é o cruzamento das classes nos dois anos de referência. O painel permite baixar tanto a série de cobertura quanto os 22 intervalos de transição do recorte em CSV.

Para atualizar a base, instale `openpyxl`, `pyshp` e `shapely`, depois execute `python scripts/research-brazil.py`. A importação se apoia no esquema da Coleção 11. Execute `npm run build` e `npm test` para conferir a cobertura, as classes e o fechamento dos totais.

### Municípios da Bahia

`python scripts/research-bahia.py` importa as planilhas oficiais de cobertura e supressão (Coleção 11), área queimada por cobertura (Fogo 5.1) e superfície de água anual (Água 5). O script usa `openpyxl` e `shapely` e guarda os arquivos de origem no diretório indicado por `--input-dir`. As geometrias vêm da API de malhas simplificadas do IBGE. O cruzamento utiliza o código IBGE de sete dígitos e o ano.

A série comum vai de 1987 a 2025. Os mapas normalizam hectares pela área mapeada do município em 2025 e permitem selecionar o mesmo município nas três camadas. O CSV exporta as séries por município com os totais em hectares e esse denominador. A área queimada em cobertura nativa é derivada das classes originais no cruzamento publicado pelo MapBiomas Fogo. A água é comparada às outras variáveis em escala municipal. Valores ausentes são preservados no JSON e aparecem em branco no CSV.

### Mapa pixel a pixel da Bahia

A rota `/#bahia-pixels` mostra o recorte de 2023. O Worker serve um índice público
e blocos comprimidos da grade. As vistas afastadas usam presença por bloco,
incluindo um bit de coincidência calculado antes da agregação. A inspeção de
pixel usa somente os blocos de resolução integral.

Para atualizar os dados, execute `/usr/bin/python3 scripts/research-bahia-pixels.py DIRETORIO data`
com GDAL/OGR, NumPy e SciPy. Use os GeoTIFFs anuais do
[MapBiomas Fogo](https://drive.google.com/drive/folders/1BLt4s1qtBRYVCU4Pb_jefz3O8c-9tFrF)
e [MapBiomas Água](https://drive.google.com/drive/folders/1i3ZdRsZeJl2Oi6S77YP4nTKbZCgoC33m)
com os nomes `fire-2023.tif` e `water-{2021,2022,2024,2025}.tif`. As malhas simplificadas
do IBGE são `bahia-boundary.json` (estado 29) e `geo-ibge.json` (estado 29, intrarregião
município), em GeoJSON, com qualidade intermediária.

O recorte publicado usa PRODES. Os arquivos `prodes-{cerrado,caatinga,mata-atlantica}.json`
são os resultados GeoJSON do [WFS TerraBrasilis](https://terrabrasilis.dpi.inpe.br/servicos-disponiveis/)
para `prodes-{bioma}-nb:yearly_deforestation`, 2023, no retângulo que contém a Bahia.
A consulta pode ser dividida em janelas, deduplicadas por ID de feição. O script
mantém a classe `DESMATAMENTO` e recorta as células pelo limite estadual.
Quando disponível, `loss-2023.tif` da coleção 11 do MapBiomas Desmatamento é
uma entrada alternativa explícita que usa as classes 4 e 6.

A grade EPSG:5880 usa células de 30 m e vizinho mais próximo para os rasters.
O recuo requer água mapeada nos dois anos anteriores e ausência no mapa nos
dois anos seguintes. A distância de 1 km é medida entre centros de células.
Os hectares são estimativas da área das células na grade projetada.
