import {distribution} from './research-methods.js';

export const coreTopics = ['climate','soil','conservation'];

const sources = {
  sankaran:['Sankaran et al. · Nature · 2005','https://doi.org/10.1038/nature04070'],
  flores:['Flores et al. · Nature · 2024','https://pmc.ncbi.nlm.nih.gov/articles/PMC10866695/'],
  huang:['Huang et al. · Earth’s Future · 2024','https://doi.org/10.1029/2023EF004254'],
  sanderman:['Sanderman et al. · PNAS · 2017','https://pmc.ncbi.nlm.nih.gov/articles/PMC5594668/'],
  li:['Li et al. · Nature Communications · 2024','https://pmc.ncbi.nlm.nih.gov/articles/PMC11437083/'],
  geldmann:['Geldmann et al. · PNAS · 2019','https://www.repository.cam.ac.uk/items/b4f6b90a-0fb8-4b06-b685-479e5bdf8694'],
};

const cycle = {
  climate:{
    ids:['sankaran','flores'],
    pt:{
      answer:'Onde a água é escassa, a chuva limita quanto a vegetação lenhosa consegue crescer. Fogo, estação seca e ação humana ajudam a explicar por que lugares igualmente chuvosos podem ter coberturas diferentes.',
      reading:'Compare chuva média de longo prazo com cobertura florestal. Cada cor representa a média de um território. A fronteira entre floresta e savana é estudada em escala local.',
      papers:[
        'Em 854 sítios de savana africana, estimou o teto da cobertura lenhosa por faixa de chuva.',
        'Na Amazônia, analisou chuva, seca e cobertura arbórea em grades espaciais. Investigou condições associadas a transições da floresta.',
      ],
      next:'Testar cobertura arbórea por célula dentro de um bioma, incluindo duração da estação seca e fogo.',
      query:'“rainfall woody cover savanna” · “Amazon forest rainfall dry season thresholds”',
    },
    en:{
      answer:'Where water is scarce, rainfall limits how much woody vegetation can grow. Fire, dry seasons and human activity help explain why equally wet places can have different cover.',
      reading:'Compare long-term rainfall with forest cover. Each color represents a territory-wide value. The boundary between forest and savanna is a local-scale question.',
      papers:[
        'Used 854 African savanna sites to estimate the upper limit of woody cover across rainfall levels.',
        'Analyzed rainfall, drought and tree cover in the Amazon on spatial grids to investigate conditions associated with forest transitions.',
      ],
      next:'Test grid-level tree cover within one biome, including dry-season length and fire.',
      query:'“rainfall woody cover savanna” · “Amazon forest rainfall dry season thresholds”',
    },
  },
  soil:{
    ids:['huang','sanderman'],
    pt:{
      answer:'Quando floresta ou pastagem natural vira lavoura, estudos de campo geralmente observam perda de carbono no solo. O tamanho da perda varia com profundidade, tipo de solo, clima e manejo.',
      reading:'O Atlas compara a proporção de área agrícola com a concentração de carbono prevista nos primeiros 5 cm. Para medir perda de estoque, precisamos acompanhar o uso e o solo no mesmo local.',
      papers:[
        'Reuniu observações de campo em 84 países, incluindo sítios pareados, séries temporais e áreas em diferentes estágios após a conversão.',
        'Combinou perfis de solo, densidade aparente e histórico de uso da terra para estimar mudanças de estoque até 2 m.',
      ],
      next:'Comparar solos de lavouras e remanescentes semelhantes, na mesma profundidade, usando densidade aparente e histórico de uso.',
      query:'“land use change soil organic carbon paired sites” · “soil carbon debt land use profiles”',
    },
    en:{
      answer:'When forest or natural grassland becomes cropland, field studies generally report soil carbon loss. The magnitude varies with depth, soil type, climate and management.',
      reading:'Atlas compares agricultural land share with predicted carbon concentration in the top 5 cm. Measuring stock loss requires tracking land use and soil at the same location.',
      papers:[
        'Synthesized field observations from 84 countries, including paired sites, repeated observations and areas at different stages after conversion.',
        'Combined soil profiles, bulk density and land-use history to estimate stock changes down to 2 m.',
      ],
      next:'Compare soils in similar cropland and native vegetation at consistent depths, using bulk density and land-use history.',
      query:'“land use change soil organic carbon paired sites” · “soil carbon debt land use profiles”',
    },
  },
  conservation:{
    ids:['li','geldmann'],
    pt:{
      answer:'Áreas protegidas podem reduzir a perda de habitat. Os resultados variam com o lugar e com o que se mede: cobertura florestal, habitat ou pressão humana.',
      reading:'Os mapas mostram a área protegida em 2015 e a mudança florestal no país inteiro. Uma avaliação de eficácia precisa comparar locais semelhantes dentro e fora das unidades.',
      papers:[
        'Pareou pixels de 1 km² e encontrou, em média, menor perda de habitat nas áreas protegidas, com diferenças entre regiões e tipos de perda.',
        'Comparou áreas protegidas e áreas semelhantes sem proteção. Em média, a proteção não conteve o aumento do índice composto de pressão humana.',
      ],
      next:'Usar limites e datas de criação das unidades para comparar mudanças de habitat em pixels semelhantes dentro e fora delas.',
      query:'“global protected areas habitat loss matched controls” · “protected areas anthropogenic pressure matching”',
    },
    en:{
      answer:'Protected areas can reduce habitat loss. Results vary by place and by outcome: forest cover, habitat or human pressure.',
      reading:'The maps show protected land in 2015 and subsequent forest cover change across each entire country. Evaluating effectiveness requires comparing similar sites inside and outside protected areas.',
      papers:[
        'Matched 1 km² pixels and found lower average habitat loss in protected areas, with differences across regions and loss types.',
        'Compared protected areas with similar unprotected locations. On average, protection did not curb increases in the composite index of human pressure.',
      ],
      next:'Use boundaries and designation dates to compare habitat change in similar pixels inside and outside protected areas.',
      query:'“global protected areas habitat loss matched controls” · “protected areas anthropogenic pressure matching”',
    },
  },
};

const additional = {
  landUse:{
    pt:{answer:'Saldos nacionais mostram onde área agrícola e floresta mudaram no mesmo período. Estudos de satélite acompanham as mesmas células para identificar conversões de uso.',
      reading:'Os mapas comparam duas médias de três anos. Veja os intervalos e a hipótese espacial nos detalhes da análise.'},
    en:{answer:'National totals show where agricultural land and forests changed over the same period. Satellite studies track the same cells to identify land-use conversions.',
      reading:'The maps compare two three-year means. The analysis details show intervals and the spatial assumption.'},
  },
  sampling:{
    pt:{answer:'O mapa de registros do GBIF revela onde há mais informação disponível. Esse padrão também reflete acesso, coleta e publicação de dados.',
      reading:'Compare a densidade de população e os registros por 1.000 km². A unidade ajusta o tamanho do território. Completude exige um inventário de referência.'},
    en:{answer:'The GBIF map shows where more records are available. This pattern also reflects access, sampling and data publication.',
      reading:'Compare population density with records per 1,000 km². Area normalization accounts for territory size. Completeness requires a reference inventory.'},
  },
};

const labels = {
  pt:{round:'Ciclo 1 · revisão bibliográfica', search:'Como foi feita a revisão',
    when:'Busca em 22 dez. 2026 no buscador web, com leitura das seções de métodos em periódicos e repositórios. Selecionei estudos revisados por pares com medidas e escala explícitas. Esta é uma revisão narrativa inicial.',
    next:'Próxima pergunta de revisão', med:'Mediana', n:'países e territórios',
    forest:'Cobertura florestal mediana por faixa de chuva', soc:'Carbono mediano por faixa de área agrícola',
    trajectory:'Mudança florestal por faixa de proteção inicial', series:'Cada linha mostra a trajetória mediana de um grupo fixo.',
    medians:'As barras mostram a mediana entre os países com dados nos dois indicadores.',
    no:'Sem pares no recorte', rain:['Abaixo de 500 mm/ano','500 a menos de 1.500','1.500 ou mais'],
    farms:['Abaixo de 25%','25% a menos de 50%','50% ou mais'],
    groups:['Abaixo de 10%','10% a menos de 30%','30% ou mais']},
  en:{round:'Cycle 1 · literature review', search:'How the literature was reviewed',
    when:'Web search on 22 Dec 2026, followed by reading methods in journals and repositories. Peer-reviewed studies were selected for explicit measures and scale. This is an initial narrative review.',
    next:'Next review question', med:'Median', n:'countries and territories',
    forest:'Median forest cover by rainfall band', soc:'Median soil carbon by agricultural land band',
    trajectory:'Forest change by initial protection band', series:'Each line shows the median trajectory of a fixed group.',
    medians:'Bars show the median across countries with both indicators.',
    no:'No complete pairs', rain:['Under 500 mm/year','500 to under 1,500','1,500 or more'],
    farms:['Under 25%','25% to under 50%','50% or more'],
    groups:['Under 10%','10% to under 30%','30% or more']},
};

export function reviewView(key,lang,escape) {
  const t=labels[lang], review=cycle[key], copy=(review??additional[key])[lang];
  const paragraph=value=>'<p>'+escape(value)+'</p>';
  const intro='<p class="lab-review-answer">'+escape(copy.answer)+'</p>'+paragraph(copy.reading);
  if (!review) return intro;
  const papers=review.ids.map((id,index)=>{
    const [label,url]=sources[id];
    return '<li><a href="'+url+'">'+escape(label)+'</a>'+paragraph(copy.papers[index])+'</li>';
  }).join('');
  return '<p class="lab-review-label">'+t.round+'</p>'+intro+
    '<details class="lab-details"><summary>'+t.search+'</summary>'+paragraph(t.when)+paragraph(copy.query)+
    '<ul>'+papers+'</ul><h3>'+t.next+'</h3>'+paragraph(copy.next)+'</details>';
}

function bars(key,result,t,format,escape) {
  const climate=key==='climate', groups=[[],[],[]];
  if (climate) for (const row of result.sample) groups[row.x<500?0:row.x<1500?1:2].push(row.y);
  const stats=climate?groups.map(distribution):result.groups.map(group=>group.all);
  const title=climate?t.forest:t.soc;
  const band=climate?t.rain:t.farms;
  const max=climate?100:Math.max(1,...stats.map(stat=>stat.median??0));
  const unit=climate?'%':' g/kg';
  return '<h3>'+title+'</h3><p>'+t.medians+'</p><ul class="lab-bars">'+stats.map((stat,i)=>
    '<li><span>'+escape(band[i])+'</span><strong>'+escape(stat.n?format(stat.median)+unit:t.no)+'</strong>'+
    '<div class="lab-bar-line" aria-hidden="true"><div style="width:'+100*(stat.median??0)/max+'%"></div></div>'+
    '<small>n = '+stat.n+'</small></li>').join('')+'</ul>';
}

function trajectory(result,t,lang,format,escape) {
  const timeline=result.trajectory;
  const values=timeline.flatMap(row=>row.groups.map(group=>group.median)).filter(Number.isFinite);
  if (!values.length) return '';
  const min=Math.min(-.1,...values), max=Math.max(.1,...values), colors=['#986429','#258d69','#386fa5'];
  const x=i=>52+i*500/(timeline.length-1), y=value=>12+132*(max-value)/(max-min);
  const lines=result.groups.map((group,j)=>{
    if (!group.length) return '';
    const points=timeline.map((row,i)=>x(i)+','+y(row.groups[j].median)).join(' ');
    return '<polyline points="'+points+'" fill="none" stroke="'+colors[j]+'" stroke-width="3"/>';
  }).join('');
  const ticks=[min,0,max].map(value=>'<text x="45" y="'+(y(value)+4)+'" text-anchor="end">'+escape(format(value))+'</text>').join('');
  return '<h3>'+t.trajectory+'</h3><p>'+t.series+' ('+(lang==='en'?'pp':'p.p.')+')</p>'+
    '<svg class="lab-trend" viewBox="0 0 573 176" role="img" aria-label="'+escape(t.trajectory)+'">'+
    '<path stroke="#96a9a0" stroke-dasharray="4 3" d="M52 '+y(0)+'H552"/>'+ticks+lines+
    '<text x="52" y="168">'+timeline[0].year+'</text><text x="552" y="168" text-anchor="end">'+timeline.at(-1).year+'</text></svg>'+
    '<ul class="lab-trend-legend">'+t.groups.map((label,i)=>'<li><i style="background:'+colors[i]+'"></i>'+escape(label)+
    ' (n = '+result.groups[i].length+')</li>').join('')+'</ul>';
}

export function resultChart(key,result,lang,format,escape) {
  const t=labels[lang];
  if (key==='climate'||key==='soil') return bars(key,result,t,format,escape);
  if (key==='conservation') return trajectory(result,t,lang,format,escape);
  return '';
}
