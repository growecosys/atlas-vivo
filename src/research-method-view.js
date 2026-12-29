import {researchEvidence} from './research-evidence.js';
import {distribution} from './research-methods.js';

const words = {
  pt:{
    coverage:(n,total)=>n+' de '+total+' países e territórios no método principal.',
    method:'Como foi calculado', evidence:'O que os estudos fizeram', transfer:'O que o Atlas consegue medir',
    range:'Faixa', model:'Modelo', rmse:'Erro fora da amostra (RMSE, p.p.)',
    fit:['Média do treino','Regressão linear em chuva','Regressão em log(1 + chuva/100)'],
    holdout:(n)=>n+' países avaliados com chuva dentro da faixa do treino.',
    noHoldout:'A validação entre continentes requer pelo menos três continentes e faixa de chuva em comum.',
    rain:'Chuva (mm/ano)', forest:'Cobertura florestal (%)', soil:'Carbono (g/kg)',
    q1:'Q1', med:'Mediana', q3:'Q3', strictMed:'Mediana com cobertura ≥95%', strictN:'n com cobertura ≥95%',
    conservation:'Mudança florestal mediana (p.p.) por grupo fixo', endSpread:'Distribuição da mudança no ano final (p.p.)',
    year:'Ano', startWindow:'Período inicial', endWindow:'Período final',
    slope:'Mudança florestal por +10 p.p. agrícolas', raw:'Estimativa bruta (p.p.)', adjusted:'Estimativa ajustada (p.p.)',
    distance:'Alcance espacial (km)', near:'Pares a menos do alcance', lower:'Limite inferior (p.p.)', upper:'Limite superior (p.p.)',
    intervals:'Intervalos aproximados de 95%', zeroSensitive:'A inclusão de zero muda entre os dois alcances. A conclusão inferencial é sensível à hipótese espacial.', noInterval:'Os intervalos exigem pelo menos 30 países e variação residual suficiente.',
    coords:'Os pontos aproximados por país são do repositório World Countries.',
    rate:'Registros por 1.000 km²', rateRatio:'Razão de taxas ao dobrar (1 + hab./km²)', dispersion:'Dispersão de Pearson',
    countryUnit:'Continente', noFit:'O modelo requer mais países com variação suficiente.',
    high:'A dispersão acima de 1 indica que a variabilidade observada supera a escala esperada pelo Poisson.',
  },
  en:{
    coverage:(n,total)=>n+' of '+total+' countries and territories in the main analysis.',
    method:'How it was calculated', evidence:'What the studies did', transfer:'What Atlas can measure',
    range:'Band', model:'Model', rmse:'Out-of-sample error (RMSE, pp)',
    fit:['Training mean','Linear regression on rainfall','Regression on log(1 + rainfall/100)'],
    holdout:(n)=>n+' countries assessed within the training rainfall range.',
    noHoldout:'Cross-continent validation requires at least three continents and an overlapping rainfall range.',
    rain:'Rainfall (mm/year)', forest:'Forest cover (%)', soil:'Carbon (g/kg)',
    q1:'Q1', med:'Median', q3:'Q3', strictMed:'Median at ≥95% coverage', strictN:'n at ≥95% coverage',
    conservation:'Median forest change (pp), by fixed group', endSpread:'End-year distribution of change (pp)',
    year:'Year', startWindow:'Baseline window', endWindow:'End window',
    slope:'Forest change per +10 pp of agriculture', raw:'Raw estimate (pp)', adjusted:'Adjusted estimate (pp)',
    distance:'Spatial range (km)', near:'Pairs within range', lower:'Lower bound (pp)', upper:'Upper bound (pp)',
    intervals:'Approximate 95% intervals', zeroSensitive:'Whether zero is included changes with the spatial range. The inference is sensitive to the spatial assumption.', noInterval:'Intervals require at least 30 countries and sufficient residual variation.',
    coords:'Approximate national reference points come from World Countries.',
    rate:'Records per 1,000 km²', rateRatio:'Rate ratio for doubling (1 + people/km²)', dispersion:'Pearson dispersion',
    countryUnit:'Continent', noFit:'The model requires more countries with sufficient variation.',
    high:'Dispersion above 1 indicates more observed variation than the Poisson model expects.',
  },
};

const agricultureBands = ['<25%','25–<50%','≥50%'];
const protectionBands = ['<10%','10–<30%','≥30%'];
const rainBands = ['<500','500–<1.500','≥1.500'];

export function methodView(key,result,{lang,regions,table,format,escape}) {
  const copy = researchEvidence[key], t = words[lang], labels = copy[lang];
  const spread = stats=>[format(stats.n),format(stats.q1),format(stats.median),format(stats.q3)];
  const headings = [t.range,'n',t.q1,t.med,t.q3];
  const paragraph = text=>'<p>'+escape(text)+'</p>';
  const section = (title,body)=>'<section><h3>'+escape(title)+'</h3>'+body+'</section>';
  const draws = (columns,data)=>'<div class="lab-table">'+table(columns,data)+'</div>';
  let body;
  if (key==='climate') {
    const bands=[[],[],[]];
    for (const row of result.sample) bands[row.x<500?0:row.x<1500?1:2].push(row.y);
    body=section(t.forest,draws([t.rain,...headings.slice(1)],bands.map((values,i)=>[
      lang==='en'?rainBands[i].replace('.',','):rainBands[i],...spread(distribution(values)),
    ])));
    if (result.errors.length) {
      body+=paragraph(t.holdout(format(result.predictions.length)))+
        draws([t.model,t.rmse],t.fit.map((name,i)=>[name,format(result.errors[i])]));
    } else body+=paragraph(t.noHoldout);
  } else if (key==='soil') {
    body=section(t.soil,draws([...headings,t.strictN,t.strictMed],result.groups.map(({all,strict},i)=>[
      agricultureBands[i],...spread(all),format(strict.n),format(strict.median),
    ])));
  } else if (key==='conservation') {
    const latest=result.trajectory.at(-1);
    body=section(t.conservation,draws([t.year,...protectionBands.map((name,i)=>name+' (n='+result.groups[i].length+')')],
      result.trajectory.map(row=>[row.year,...row.groups.map(group=>format(group.median))])))+
      section(t.endSpread,draws(headings,latest.groups.map((group,i)=>[protectionBands[i],...spread(group)])));
  } else if (key==='landUse') {
    body=paragraph(t.startWindow+' '+result.initial[0]+'–'+result.initial.at(-1)+' · '+
      t.endWindow+' '+result.final.at(0)+'–'+result.final.at(-1))+
      draws([t.slope,lang==='en'?'Value':'Valor'],[
        [t.raw,format(result.raw.linear?.slope*10)],[t.adjusted,format(result.adjusted.fit?.slope*10)],
      ]);
    const intervals=result.intervals.filter(row=>Number.isFinite(row.low));
    body+=intervals.length?section(t.intervals,draws([t.distance,t.near,t.lower,t.upper],intervals.map(row=>[
      format(row.cutoff),format(row.neighbors),format(row.low),format(row.high),
    ]))):paragraph(result.adjusted.fit?t.noInterval:t.noFit);
    const crossesZero=bound=>bound.low<=0 && bound.high>=0;
    if (intervals.length===2 && crossesZero(intervals[0])!==crossesZero(intervals[1])) body+=paragraph(t.zeroSensitive);
    body+=`<p><a href="https://mledoze.github.io/countries/">${escape(t.coords)}</a></p>`;
  } else {
    const groups=Map.groupBy(result.sample,row=>row.continent);
    body=section(t.rate,draws([t.countryUnit,...headings.slice(1)],[...groups].map(([region,group])=>[
      regions[region],...spread(distribution(group.map(row=>1000*row.rawY/row.rawControls[0]))),
    ])));
    body+=Number.isFinite(result.ratio)?draws([t.model,lang==='en'?'Value':'Valor'],[
      [t.rateRatio,format(result.ratio)],[t.dispersion,format(result.dispersion)],
     ])+(result.dispersion>1?paragraph(t.high):''):paragraph(t.noFit);
  }
  const sources=copy.sources.map(([label,url])=>`<li><a href="${url}">${escape(label)}</a></li>`).join('');
  return '<h2>'+escape(labels.title)+'</h2>'+
    '<p role="status">'+escape(t.coverage(format(result.sample?.length??result.n),format(result.total)))+'</p>'+
    body+'<details class="lab-details"><summary>'+t.method+'</summary>'+paragraph(labels.method)+'</details>'+
    '<details class="lab-details" open><summary>'+t.evidence+'</summary>'+paragraph(labels.paper)+
    '<h3>'+t.transfer+'</h3>'+paragraph(labels.transfer)+'<ul>'+sources+'</ul></details>';
}

export function methodCsv(key,result,year,region,coordinates={}) {
  const meta=['selected_region','end_year'];
  let headers,rows;
  if (key==='conservation') {
    headers=['country','year','initial_protection_pct','group','forest_pct','change_pp'];
    rows=result.groups.flatMap((group,i)=>group.flatMap(row=>result.years.map((year,j)=>[
      row.code,year,row.baseline,['under_10','10_to_under_30','30_or_more'][i],row.forest[j],row.forest[j]-row.forest[0],
    ])));
  } else if (key==='climate') {
    headers=['country','continent','rain_mm_year','forest_pct','tested_in_held_out_continent',
      'predicted_mean','predicted_linear','predicted_logarithmic'];
    const predictions=new Map(result.predictions.map(row=>[row.code,row.predictions]));
    rows=result.sample.map(row=>[row.code,row.continent,row.x,row.y,predictions.has(row.code),...(predictions.get(row.code)??['','',''])]);
  } else if (key==='soil') {
    headers=['country','continent','agriculture_pct','SOC_0_5cm_g_per_kg','soil_valid_area_fraction','used_in_95pct_sensitivity'];
    rows=result.sample.map(row=>[row.code,row.continent,row.x,row.y,row.soilCoverage,row.soilCoverage>=.95]);
  } else if (key==='landUse') {
    headers=['country','continent','initial_start','initial_end','final_start','final_end','agriculture_initial_pct','agriculture_final_pct',
      'forest_initial_pct','forest_final_pct','agriculture_change_pp','forest_change_pp','rain_mm_year','latitude','longitude'];
    rows=result.sample.map(row=>[row.code,row.continent,result.initial[0],result.initial.at(-1),result.final[0],result.final.at(-1),
      row.startX,row.endX,row.startY,row.endY,row.x,row.y,row.controls[1],...coordinates[row.code]]);
  } else {
    headers=['country','continent','density_people_km2','land_km2','observed_records','expected_records'];
    rows=result.sample.map(row=>[row.code,row.continent,row.rawX,row.rawControls[0],row.rawY,result.predicts?.get(row.code)]);
  }
  return [[...headers,...meta],...rows.map(row=>[...row,region,year])];
}
