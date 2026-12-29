export const researchEvidence = {
  climate: {
    sources:[
      ['Sankaran et al. · Nature · 2005','https://www.zoology.ubc.ca/~metzger/Sankaran%20et%20al%202005.pdf'],
      ['Roberts et al. · Ecography · 2017','https://doi.org/10.1111/ecog.02881'],
    ],
    pt:{
      title:'Validação em continentes deixados de fora',
      method:'Compare três previsões de cobertura florestal: média do treino, reta em função da chuva e regressão em log(1 + chuva/100). A curva permite que a associação com a chuva diminua em climas mais úmidos. Cada continente é avaliado com modelos treinados nos demais, apenas onde a chuva está dentro da faixa do treino. Menor RMSE indica menor erro de previsão.',
      paper:'Sankaran et al. aplicaram regressão quantílica segmentada do percentil 99 a 854 locais de savana africana para estimar o limite superior da cobertura lenhosa. Roberts et al. comparam validação aleatória e por blocos quando há estrutura espacial.',
      transfer:'O Atlas compara formas da média nacional e testa a capacidade de generalizar entre continentes. Replicar o limite da savana exigiria cobertura lenhosa, chuva e distúrbios por sítio ou célula.',
    },
    en:{
      title:'Validation on held-out continents',
      method:'Compare three predictions of forest cover: the training mean, a straight line in rainfall and a regression on log(1 + rainfall/100). The curve allows the association with rainfall to weaken in wetter climates. Each continent is assessed using models trained on the others, only within the training rainfall range. A lower RMSE means lower prediction error.',
      paper:'Sankaran et al. fitted a segmented 99th-quantile regression to 854 African savanna sites to estimate the upper limit of woody cover. Roberts et al. compare random and blocked validation for spatially structured data.',
      transfer:'Atlas compares forms of the national mean and tests transfer across continents. Replicating the savanna limit would require site- or grid-level woody cover, rainfall and disturbance data.',
    },
  },
  soil: {
    sources:[
      ['Sanderman et al. · PNAS · 2017','https://pmc.ncbi.nlm.nih.gov/articles/PMC5594668/'],
      ['Poggio et al. · SOIL · 2021','https://soil.copernicus.org/articles/7/217/2021/'],
    ],
    pt:{
      title:'Distribuição do carbono por faixa de uso agrícola',
      method:'Compare mediana e quartis da concentração nacional de carbono em três faixas de área agrícola. Cada país tem o mesmo peso. A coluna de sensibilidade repete a mediana em países com pelo menos 95% da área representada por pixels válidos, em vez dos 80% exigidos na base.',
      paper:'Sanderman et al. combinaram perfis de solo, densidade aparente, fragmentos grosseiros e cenários históricos de uso da terra. Treinaram random forest e gradient boosting para estimar estoque até 2 m. Poggio et al. usaram perfis, covariáveis ambientais e validação estratificada no espaço para construir o SoilGrids.',
      transfer:'O Atlas descreve a concentração prevista nos primeiros 5 cm de todos os solos mapeados em cada país. Estimar perda de estoque em áreas agrícolas exige máscaras de uso, densidade aparente, fragmentos, profundidade e uma comparação temporal ou contrafactual. Cobertura dos pixels não mede a incerteza das previsões.',
    },
    en:{
      title:'Soil carbon distribution by agricultural land band',
      method:'Compare the median and quartiles of national carbon concentration across three agricultural land bands. Each country has equal weight. The sensitivity column recomputes the median among countries with at least 95% valid grid coverage, up from the dataset’s 80% requirement.',
      paper:'Sanderman et al. combined soil profiles, bulk density, coarse fragments and historical land-use scenarios. They trained random forest and gradient boosting models to estimate stocks down to 2 m. Poggio et al. used soil profiles, environmental covariates and spatially stratified validation to produce SoilGrids.',
      transfer:'Atlas describes predicted concentration in the upper 5 cm of all mapped soils in a country. Estimating stock loss on agricultural land requires land-use masks, bulk density, coarse fragments, depth and a time comparison or counterfactual. Valid cell coverage does not measure prediction uncertainty.',
    },
  },
  conservation: {
    sources:[['Li et al. · Nature Communications · 2024','https://pmc.ncbi.nlm.nih.gov/articles/PMC11437083/']],
    pt:{
      title:'Trajetória florestal por faixa de proteção inicial',
      method:'Separe os países pela área protegida em 2015 e acompanhe a mudança de cobertura florestal em cada ano. A amostra exige uma série completa de 2015 ao ano final e permanece fixa ao longo da comparação. As faixas e os quartis são descritivos.',
      paper:'Li et al. aplicaram pareamento por escore de propensão a pixels de 1 km² dentro e fora de áreas protegidas, usando relevo, pegada humana inicial, tempo de acesso a cidades e cobertura arbórea inicial.',
      transfer:'O painel descreve trajetórias nacionais. Para estimar eficácia, seriam necessários limites e datas de designação, séries de habitat por pixel e comparadores fora das reservas. As três faixas da tabela não são grupos de tratamento.',
    },
    en:{
      title:'Forest trajectory by initial protection band',
      method:'Group countries by protected land in 2015 and track forest cover change each year. The same countries remain in the comparison, with complete forest data from 2015 through the end year. The bands and quartiles are descriptive.',
      paper:'Li et al. used propensity score matching on 1 km² pixels inside and outside protected areas, using terrain, initial human footprint, travel time to cities and initial tree cover.',
      transfer:'The explorer describes national trajectories. Estimating effectiveness requires boundaries and designation dates, pixel-level habitat series and comparison units outside reserves. The three table bands are not treatment groups.',
    },
  },
  landUse: {
    sources:[
      ['Curtis et al. · Science · 2018','https://doi.org/10.1126/science.aau3445'],
      ['Kuschnig et al. · Scientific Reports · 2021','https://pmc.ncbi.nlm.nih.gov/articles/PMC8575964/'],
      ['Burke & Emerick · AEJ: Economic Policy · 2016','https://web.stanford.edu/~mburke/papers/Burke%20and%20Emerick%202016.pdf'],
      ['Conley · Journal of Econometrics · 1999','https://doi.org/10.1016/S0304-4076(98)00084-0'],
    ],
    pt:{
      title:'Diferenças de longo prazo e incerteza espacial',
      method:'Calcule as mudanças entre duas médias trienais completas e sem sobreposição. Estime a variação florestal associada a 10 pontos percentuais de expansão agrícola, ajustando por floresta inicial, chuva e continente quando há mais de um. Os intervalos de 95% usam erros espaciais aproximados com dois alcances de 1.000 e 2.000 km. O peso decai com a distância entre pontos de referência nacionais até zerar no alcance escolhido.',
      paper:'Curtis et al. classificaram distúrbios por imagens de satélite e validaram em células separadas. Kuschnig et al. modelaram efeitos entre municípios de Mato Grosso com um modelo espacial Durbin. Burke e Emerick ilustram o uso de diferenças entre médias de períodos em dados agrícolas.',
      transfer:'O Atlas estima uma associação entre mudanças nacionais. Os intervalos dependem da especificação linear e da hipótese de que a dependência decai com a distância. Saldos agregados não localizam conversões nem permitem estimar efeitos entre vizinhos.',
    },
    en:{
      title:'Long differences and spatial uncertainty',
      method:'Compute change between two complete, non-overlapping three-year averages. Estimate the forest-cover change associated with a 10 percentage point gain in agriculture, adjusting for initial forest cover, rainfall and continent when there is more than one. Approximate 95% intervals use spatial standard errors with 1,000 and 2,000 km ranges. Weights decay with distance between national reference points until reaching zero at the chosen range.',
      paper:'Curtis et al. classified disturbance from satellite imagery and validated on independent cells. Kuschnig et al. used a spatial Durbin model for spillovers across municipalities in Mato Grosso. Burke and Emerick illustrate differences between period averages in agricultural data.',
      transfer:'Atlas estimates an association between national changes. Intervals depend on the linear specification and on dependence decaying with distance. Aggregated totals cannot locate conversions or estimate spillover effects.',
    },
  },
  sampling: {
    sources:[
      ['Forbes et al. · Nature Communications · 2025','https://www.nature.com/articles/s41467-025-64303-3'],
      ['Meyer et al. · Nature Communications · 2015','https://pmc.ncbi.nlm.nih.gov/articles/PMC4569846/'],
    ],
    pt:{
      title:'Modelo de contagens com exposição territorial',
      method:'Ajuste a contagem de ocorrências por regressão de Poisson com ligação log e área terrestre como exposição. O tamanho do território entra proporcionalmente na contagem esperada. O modelo permite uma taxa de referência por continente. Compare a razão de taxas e a dispersão residual de Pearson.',
      paper:'Forbes et al. filtraram espécimes por táxon, instituição e ano, medindo também espécies e células de 1° registradas. Meyer et al. usaram modelos binomiais espaciais para comparar espécies com registro e espécies esperadas por célula.',
      transfer:'O Atlas modela disponibilidade de ocorrências por km². Avaliar completude exigiria registros por espécie, mapas de referência e informação sobre esforço ou instituições. A dispersão revela a limitação do Poisson para inferência e o painel não calcula intervalos para essa razão.',
    },
    en:{
      title:'Count model with land area exposure',
      method:'Fit a Poisson log-link model to occurrence counts with land area as exposure. Expected counts scale proportionally with land area. Each continent can have its own reference rate. Compare the rate ratio and Pearson residual dispersion.',
      paper:'Forbes et al. filtered specimen records by taxon, institution and year, also counting recorded species and occupied 1° cells. Meyer et al. used spatial binomial models to compare recorded and expected species in grid cells.',
      transfer:'Atlas models record availability per km². Measuring completeness needs species-level records, reference maps and effort or institution data. Dispersion flags a limitation of Poisson inference, so this panel provides no intervals for the rate ratio.',
    },
  },
};
