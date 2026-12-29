import {axisMeasures,indicators,studies} from './research-content.js';
import {researchDesigns} from './research-designs.js';
import {adjustResearch,researchDataset,sensitivity} from './research-model.js';
import {analyze} from './research-stats.js';
import {createResearchMethods} from './research-methods.js';
import {methodCsv,methodView} from './research-method-view.js';
import {createResearchMaps} from './research-maps.js';
import {coreTopics,resultChart,reviewView} from './research-review.js';

const labels = {
  pt:{
    globe:'Todos os continentes', regions:{Africa:'África',Americas:'Américas',Asia:'Ásia',Europe:'Europa',Oceania:'Oceania'},
    sample:'Países na análise', scope:'países e territórios no recorte', no:'Indisponível',
    missingAxes:'sem pelo menos um dos eixos', missingControls:'com ambos os eixos e sem pelo menos um controle',
    sourceDate:'Extração das séries anuais', contextDate:'Extração de clima, solo e contexto',
    measure:'Indicador', average:'Média', median:'Mediana', deviation:'Desvio-padrão amostral',
    scatter:'Dispersão e tendência linear', description:'Cada ponto representa um país ou território.',
    empty:'Nenhum país tem a combinação completa neste recorte.',
    insufficient:'A análise bruta precisa de pelo menos três países com variação nos dois eixos.',
    fitSmall:'O ajuste requer no mínimo dez graus de liberdade residuais.',
    fitCollinear:'O ajuste ficou indeterminado por falta de variação independente nos eixos ou nos controles.',
    fitNote:'O Pearson parcial usa os resíduos dos dois eixos depois de remover a associação linear com os controles. O R² parcial mede a fração da variação residual de Y associada a X.',
    vif:'VIF de X', vifHigh:'A forte associação entre X e os controles torna o coeficiente ajustado sensível à especificação.',
    adjustmentSlope:'Inclinação ajustada', residualDf:'Graus de liberdade residuais', partialR2:'R² parcial',
    onlyRegion:'Neste recorte, o continente é constante e sai do ajuste.',
    sampleNote:'O gráfico e as duas análises usam os mesmos países.',
    regionOmitted:'Continente retirado', sensitivityTitle:'Sensibilidade ao retirar um continente por vez',
    sensitivityNote:'Cada linha recalcula o Pearson parcial incluindo os continentes restantes.',
    plotLine:'Tendência linear', plotAdjusted:'Tendência linear dos resíduos', residual:'Resíduo de',
    country:'País ou território', viewPaper:'Ler artigo', xHelp:'Eixo X', yHelp:'Eixo Y', controls:'Controles',
    initial:'Ano inicial', endYear:'Ano final', researchYears:'Período',
  },
  en:{
    globe:'All continents', regions:{Africa:'Africa',Americas:'Americas',Asia:'Asia',Europe:'Europe',Oceania:'Oceania'},
    sample:'Countries in analysis', scope:'countries and territories in scope', no:'Unavailable',
    missingAxes:'missing at least one axis', missingControls:'with both axes and missing at least one control',
    sourceDate:'Annual series retrieved', contextDate:'Climate, soil and context retrieved',
    measure:'Indicator', average:'Mean', median:'Median', deviation:'Sample standard deviation',
    scatter:'Scatter plot and linear trend', description:'Each point represents a country or territory.',
    empty:'No country has the complete set of inputs in this selection.',
    insufficient:'The raw analysis requires at least three countries with variation in both axes.',
    fitSmall:'Adjustment requires ten or more residual degrees of freedom.',
    fitCollinear:'The adjusted fit is undefined because the axes or controls have insufficient independent variation.',
    fitNote:'Partial Pearson r compares axis residuals after removing linear associations with the controls. Partial R² measures the share of residual variation in Y associated with X.',
    vif:'X VIF', vifHigh:'Strong association between X and the controls makes the adjusted coefficient sensitive to model specification.',
    adjustmentSlope:'Adjusted slope', residualDf:'Residual degrees of freedom', partialR2:'Partial R²',
    onlyRegion:'Continent is constant within this selection and drops out of the adjustment.',
    sampleNote:'The plot and both analyses use the same countries.',
    regionOmitted:'Continent omitted', sensitivityTitle:'Sensitivity to dropping one continent at a time',
    sensitivityNote:'Each row recomputes partial Pearson r using the remaining continents.',
    plotLine:'Linear trend', plotAdjusted:'Linear trend of residuals', residual:'Residual of',
    country:'Country or territory', viewPaper:'Read paper', xHelp:'X axis', yHelp:'Y axis', controls:'Controls',
    initial:'Baseline year', endYear:'End year', researchYears:'Period',
  },
};

const $ = id=>document.getElementById(id);
const escape = value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
let initialized=false;

function table(headers,rows) {
  return '<table><thead><tr>'+headers.map(title=>'<th scope="col">'+escape(title)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(([title,...cells])=>'<tr><th scope="row">'+escape(title)+'</th>'+
      cells.map(cell=>'<td>'+escape(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}

export async function loadResearch() {
  if (initialized) return;
  const response=await fetch('/api/research/data/v2');
  if (!response.ok) throw new Error('Research dataset unavailable');
  const snapshot=await response.json();
  if (!snapshot.context || !snapshot.geography) throw new Error('Research dataset version mismatch');
  if (initialized) return;

  const locale=document.documentElement.lang;
  const lang=locale==='en'?'en':'pt';
  const t=labels[lang];
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:3});
  const date=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'});
  const names=new Intl.DisplayNames([locale],{type:'region'});
  const name=code=>names.of(snapshot.countries[code][0]);
  const years=[...new Set(snapshot.rows.map(row=>row[1]))].sort((a,b)=>b-a);
  const dataset=researchDataset(snapshot,snapshot.context);
  const method=createResearchMethods(snapshot,dataset);
  const axis=key=>axisMeasures[key][lang];
  const format=value=>Number.isFinite(value)?number.format(value):t.no;
  const question=$('research-question'), yearInput=$('research-year'), regionInput=$('research-region');
  const plot=$('research-plot');

  const optionGroup=(title,keys)=>{
    const group=document.createElement('optgroup');
    group.label=title;
    group.append(...keys.map(key=>new Option(researchDesigns[key][lang].label,key)));
    return group;
  };
  question.replaceChildren(optionGroup(lang==='en'?'Literature review':'Revisão bibliográfica',coreTopics),
    optionGroup(lang==='en'?'Further analyses':'Outras análises',Object.keys(researchDesigns).filter(key=>!coreTopics.includes(key))));
  const updateMaps=createResearchMaps($('research-map'),snapshot,{lang,locale,name,format,escape});
  regionInput.replaceChildren(new Option(t.globe,''),...Object.entries(t.regions).map(([key,label])=>new Option(label,key)));
  $('research-source-date').textContent=t.sourceDate+' '+date.format(new Date(snapshot.asOf))+' · '+
    t.contextDate+' '+date.format(new Date(snapshot.context.asOf));
  $('research-sources').innerHTML=Object.values(indicators).map(indicator=>
    `<div><strong><a href="${indicator.url}">${escape(indicator[lang])}</a></strong>
      <p>${escape(indicator.source)}</p><p>${escape(indicator[lang+'Note'])}</p></div>`).join('');

  function changeDesign() {
    const design=researchDesigns[question.value], copy=design[lang];
    const possible=years.filter(year=>(!design.baseline || year>=design.baseline+design.minSpan) &&
      dataset.select(design,year,'').pairs.length>=3);
    yearInput.replaceChildren(...possible.map(year=>new Option(design.baseline ? design.baseline+'–'+year : year,year)));
    yearInput.setAttribute('aria-label',design.baseline?t.researchYears:(lang==='en'?'Analysis year':'Ano do recorte'));
    plot.value='raw';
    $('research-question-heading').textContent=copy.question;
    $('research-review').innerHTML=reviewView(question.value,lang,escape);
    $('research-plot-rationale').innerHTML=`<dl><div><dt>${t.xHelp} · ${escape(axis(design.x))}</dt><dd>${escape(copy.x)}</dd></div>
      <div><dt>${t.yHelp} · ${escape(axis(design.y))}</dt><dd>${escape(copy.y)}</dd></div></dl>
      <p><strong>${t.controls}</strong> · ${escape(design.controls.map(axis).join(' · '))} · ${lang==='en'?'continent':'continente'}</p>
      <p>${escape(copy.controls)}</p><p class="muted">${escape(copy.limit)}</p>`;

    $('research-studies').innerHTML=design.papers.map(id=>studies.find(study=>study.id===id)).map(study=>`<article>
      <p class="lab-citation">${escape(study.citation)}</p>
      <h3 lang="en">${escape(study.title)}</h3><p>${escape(study[lang])}</p>
      <a href="${study.url}">${t.viewPaper}</a></article>`).join('');
  }

  let current;
  function renderPlot() {
    const {pairs,design,raw,adjusted} = current;
    const showAdjusted=plot.value==='adjusted' && adjusted.fit;
    const renderPairs=showAdjusted?adjusted.pairs:pairs;
    const fit=showAdjusted?adjusted.fit:raw.linear;
    const chart=$('research-chart');
    chart.hidden=!renderPairs.length;
    chart.innerHTML=renderPairs.length?scatter(renderPairs,fit,{
      t:{...t,plotLine:showAdjusted?t.plotAdjusted:t.plotLine}, format, name,
      x:design.x,y:design.y,axis:key=>showAdjusted?t.residual+' '+axis(key):axis(key),
    }):'';
  }

  function update() {
    const design=researchDesigns[question.value];
    const year=Number(yearInput.value), region=regionInput.value;
    const {pairs,total,missingAxes,missingControls}=dataset.select(design,year,region);
    const raw=analyze(pairs), adjusted=adjustResearch(pairs);
    const result=method(question.value,design,year,region);
    current={pairs,design,year,region,raw,adjusted,result};
    updateMaps(question.value,design,year,region,result);
    const chart=resultChart(question.value,result,lang,format,escape);
    $('research-visual').hidden=!chart;
    $('research-visual').innerHTML=chart;
    $('research-method').innerHTML=methodView(question.value,result,{lang,regions:t.regions,table,format,escape});
    $('research-method-download').disabled=!(result.sample?.length ?? result.n);
    plot.options[1].disabled=!adjusted.fit;
    if (!adjusted.fit) plot.value='raw';

    const kpis=[
      [t.sample,format(pairs.length)], ['Pearson r',format(raw.linear?.r)], ['Spearman ρ',format(raw.spearman)],
      [lang==='en'?'Partial Pearson r':'Pearson parcial',format(adjusted.fit?.r)],
      [t.partialR2,format(adjusted.fit?.r2)], [t.adjustmentSlope,format(adjusted.fit?.slope)],
    ];
    $('research-summary').innerHTML=kpis.map(([title,value])=>`<div class="lab-stat"><span>${escape(title)}</span><strong>${escape(value)}</strong></div>`).join('');
    const coverage=[format(total)+' '+t.scope,format(missingAxes)+' '+t.missingAxes,
      format(missingControls)+' '+t.missingControls].join(' · ')+'.';
    const note=!pairs.length?t.empty:!raw.linear?t.insufficient:t.sampleNote;
    $('research-status').textContent=coverage+' '+note;
    $('research-download').disabled=!pairs.length;
    $('research-detail').hidden=!pairs.length;
    renderPlot();
    if (!pairs.length) return;

    const messages=adjusted.fit?
      [t.fitNote,t.vif+' '+format(adjusted.vif)+' · '+t.residualDf+' '+format(adjusted.degreesOfFreedom)+'.']:
      [adjusted.reason==='sample'?t.fitSmall:t.fitCollinear];
    if (adjusted.fit && !adjusted.regionalAdjustment) messages.push(t.onlyRegion);
    if (adjusted.vif>=5) messages.push(t.vifHigh);
    $('research-model-note').innerHTML=messages.map(message=>'<p>'+escape(message)+'</p>').join('');
    const checks=adjusted.fit ? sensitivity(pairs) : null;
    $('research-sensitivity').innerHTML=checks?
      '<h4>'+t.sensitivityTitle+'</h4><p>'+t.sensitivityNote+'</p>'+
      table([t.regionOmitted,'n','r'],checks.map(row=>[t.regions[row.region],format(row.n),format(row.r)])):'';
    $('research-describe').innerHTML=table([t.measure,t.average,t.median,t.deviation],
      [[design.x,raw.x],[design.y,raw.y]].map(([key,summary])=>[
        axis(key),format(summary.mean),format(summary.median),format(summary.sd),
      ]));
    $('research-points').innerHTML=table([t.country,axis(design.x),axis(design.y),...design.controls.map(axis)],
      [...pairs].sort((a,b)=>name(a.code).localeCompare(name(b.code),locale)).map(row=>[
        name(row.code),format(row.x),format(row.y),...row.controls.map(format),
      ]));
  }

  $('research-filters').addEventListener('change',event=>{
    if (event.target===question) changeDesign();
    update();
  });
  plot.addEventListener('change',renderPlot);
  $('research-download').addEventListener('click',()=>{
    const {pairs,design,year,region,adjusted}=current;
    if (!pairs.length) return;
    const columns=['iso3','continent','selected_region','question','baseline_year','analysis_year','x_indicator','y_indicator',
      'x_original','y_original','x_model','y_model','x_baseline','y_baseline','x_end','y_end','x_residual','y_residual',
      ...design.controls.map(key=>key+'_model'),...design.controls.map(key=>key+'_original'),
      'soil_valid_area_fraction','annual_snapshot_utc','context_snapshot_utc'];
    const rows=pairs.map((row,i)=>[row.code,row.continent,region,question.value,design.baseline,year,design.x,design.y,
      row.rawX,row.rawY,row.x,row.y,row.originalX,row.originalY,row.endX,row.endY,
      adjusted.pairs?.[i].x,adjusted.pairs?.[i].y,...row.controls,...row.rawControls,row.soilCoverage,
      snapshot.asOf,snapshot.context.asOf]);
    downloadCsv('atlas-vivo-dispersao-'+question.value+'-'+year,[columns,...rows]);
  });
  $('research-method-download').addEventListener('click',()=>{
    const {result,year,region}=current;
    const rows=methodCsv(question.value,result,year,region,snapshot.geography);
    rows[0].push('annual_snapshot_utc','context_snapshot_utc');
    for (const row of rows.slice(1)) row.push(snapshot.asOf,snapshot.context.asOf);
    downloadCsv('atlas-vivo-'+question.value+'-'+year,rows);
  });
  changeDesign();
  update();
  initialized=true;
  $('research-loading').hidden=true;
  $('research-workspace').hidden=false;
}
function downloadCsv(filename,rows) {
  const contents=rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
  const url=URL.createObjectURL(new Blob([contents],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=filename+'.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function scatter(pairs,fit,{t,axis,format,x,y,name}) {
  const width=682,height=352, left=67,right=width-23,top=19,bottom=height-65;
  const scale=(key,a,b)=>{
    const values=pairs.map(row=>row[key]);
    const min=Math.min(...values), max=Math.max(...values);
    const low=min===max?min-1:min, high=min===max?max+1:max;
    return {low,high,point:value=>a+(value-low)/(high-low)*(b-a)};
  };
  const sx=scale('x',left,right), sy=scale('y',bottom,top);
  const ticks=[0,.25,.5,.75,1].map(part=>{
    const xv=sx.low+part*(sx.high-sx.low), yv=sy.low+part*(sy.high-sy.low);
    const px=sx.point(xv), py=sy.point(yv);
    return `<path class="lab-grid" d="M ${px} ${top} V ${bottom} M ${left} ${py} H ${right}"/>
      <text x="${px}" y="${bottom+20}" text-anchor="middle">${escape(format(xv,x))}</text>
      <text x="${left-8}" y="${py+4}" text-anchor="end">${escape(format(yv,y))}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="lab-scatter-title lab-scatter-desc">
    <title id="lab-scatter-title">${escape(t.scatter)}</title>
    <desc id="lab-scatter-desc">${escape(t.description+' '+t.xHelp+': '+axis(x)+'. '+t.yHelp+': '+axis(y)+'.')}</desc>
    <defs><clipPath id="lab-plot-area"><rect x="${left-5}" y="${top-5}" width="${right-left+10}" height="${bottom-top+10}"/></clipPath></defs>
    ${ticks}<path class="lab-axis" d="M ${left} ${top} V ${bottom} H ${right}"/>
    <g clip-path="url(#lab-plot-area)">
      ${pairs.map(row=>`<circle class="lab-dot" cx="${sx.point(row.x)}" cy="${sy.point(row.y)}" r="3.5"><title>${escape(name(row.code)+' · '+format(row.x,x)+' / '+format(row.y,y))}</title></circle>`).join('')}
      ${fit?`<path class="lab-fit" d="M ${left} ${sy.point(fit.intercept+fit.slope*sx.low)} L ${right} ${sy.point(fit.intercept+fit.slope*sx.high)}"><title>${t.plotLine}</title></path>`:''}
    </g><text x="${(left+right)/2}" y="${height-13}" text-anchor="middle">${escape(axis(x))}</text>
    <text transform="translate(15 ${(top+bottom)/2}) rotate(-90)" text-anchor="middle">${escape(axis(y))}</text></svg>${fit?`<p class="lab-legend"><span aria-hidden="true"></span>${t.plotLine}</p>`:''}`;
}
