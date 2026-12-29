import {downloadResearchCsv} from './research-csv.js';

const $ = id=>document.getElementById(id);
const safe = value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

const names = {
  amazonia:['Amazônia','Amazon'],caatinga:['Caatinga','Caatinga'],cerrado:['Cerrado','Cerrado'],
  'mata-atlantica':['Mata Atlântica','Atlantic Forest'],pampa:['Pampa','Pampa'],pantanal:['Pantanal','Pantanal'],
};
const colors = ['#21866a','#af681e','#487eae'];
const shades = [
  ['#d6ece0','#abd4bf','#77b696','#429775','#12664f'],
  ['#fae5be','#f3c879','#e7a249','#c07532','#963e2e'],
  ['#dce7f3','#adceea','#81accf','#467faf','#245f87'],
];
const classes = ['native','pasture','crops'];
const bounds = {
  native:[20,40,60,80],
  pasture:[5,15,30,50],
  crops:[2,5,15,30],
};
const words = {
  pt:{all:'Bioma inteiro', metrics:['Cobertura nativa','Pastagem','Lavouras'],
    flows:['Nativa para pastagem','Nativa para lavouras','Pastagem para lavouras','Pastagem para nativa'],
    mapCounts:'% da área observada por bioma',
    chart:'Participação na área observada (%)', delta:'desde 1985', points:'p.p.',
    loading:'Carregando a série brasileira…', error:'Não foi possível carregar a série brasileira.',
    selectedYear:'Ano em destaque',
    transitions:'Área que mudou de classe entre os dois anos',
    under:'Menos de 1 ha', interpretation:'O gráfico compara as classes mapeadas nos dois anos do intervalo. Uma área pode ter mudado outras vezes entre essas datas.'},
  en:{all:'Entire biome', metrics:['Native cover','Pasture','Cropland'],
    flows:['Native cover to pasture','Native cover to cropland','Pasture to cropland','Pasture to native cover'],
    mapCounts:'% of observed area by biome',
    chart:'Share of observed area (%)', delta:'since 1985', points:'pp',
    loading:'Loading the Brazilian series…', error:'The Brazilian series could not be loaded.',
    selectedYear:'Highlighted year',
    transitions:'Area mapped in a different class at the two dates',
    under:'Less than 1 ha', interpretation:'The chart compares mapped classes in the two selected years. An area might have changed at other times between those dates.'},
};

function share(row,index) {
  return row[index]/row[3]*100;
}


let loaded;

export function showBrazil() {
  if (loaded) return loaded;
  $('brazil-retry').hidden=true;
  $('brazil-status').hidden=false;
  const t=words[document.documentElement.lang==='en'?'en':'pt'];
  $('brazil-status').textContent=t.loading;
  loaded=fetch('/api/research/brazil/v1').then(response=>{
    if (!response.ok) throw new Error('Brazil data unavailable');
    return response.json();
  }).then(data=>{
    renderBrazil(data);
    $('brazil-status').hidden=true;
    $('brazil-body').hidden=false;
  }).catch(()=>{
    $('brazil-status').textContent=t.error;
    $('brazil-retry').hidden=false;
    loaded=null;
  });
  return loaded;
}

function renderBrazil(data) {
  const locale=document.documentElement.lang, lang=locale==='en'?'en':'pt', l=lang==='en'?1:0;
  const t=words[lang], fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format;
  const fmtHa = new Intl.NumberFormat(locale,{maximumFractionDigits:0}).format;
  const fmtCompact = new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1}).format;
  const metric=$('brazil-metric'), year=$('brazil-year'), biome=$('brazil-biome'), state=$('brazil-state'), period=$('brazil-period');

  metric.replaceChildren(...classes.map((kind,i)=>new Option(t.metrics[i],kind)));
  year.replaceChildren(...[...data.years].reverse().map(value=>new Option(value,value)));
  biome.replaceChildren(...Object.entries(names).map(([key,label])=>new Option(label[l],key)));
  biome.value='cerrado';
  period.replaceChildren(...data.periods.map(period=>new Option(period,period)));
  const scope=()=>state.value ? biome.value+'|'+state.value : biome.value;
  const scopeName=()=>names[biome.value][l]+(state.value?' · '+state.value:'');
  function setStates() {
    const previous=state.value;
    state.replaceChildren(new Option(t.all,''),...data.states[biome.value].map(name=>new Option(name,name)));
    if (data.states[biome.value].includes(previous)) state.value=previous;
  }

  function map() {
    const index=classes.indexOf(metric.value), row=data.years.indexOf(Number(year.value));
    const scale=bounds[metric.value], palette=shades[index];
    const paths=Object.entries(data.paths).map(([key,d])=>{
      const value=share(data.coverage[key][row],index);
      const bin=scale.findIndex(max=>value<max);
      const title=names[key][l]+' · '+fmt(value)+'%';
      return '<path data-biome="'+key+'" class="'+(key===biome.value?'active':'')+'" fill="'+
        palette[bin<0?palette.length-1:bin]+'" d="'+d+'"><title>'+safe(title)+'</title></path>';
    }).join('');
    const legend=palette.map((color,i)=>{
      const text=i===0?'<'+scale[0]:i===scale.length?'≥'+scale.at(-1):scale[i-1]+'–<'+scale[i];
      return '<span><i style="background:'+color+'"></i>'+safe(text)+'%</span>';
    }).join('');
    $('brazil-map').innerHTML='<figcaption><strong>'+safe(t.metrics[index])+'</strong><span>'+year.value+
      ' · '+safe(t.mapCounts)+'</span></figcaption><svg viewBox="0 0 570 493" role="img" aria-label="'+
      safe(t.metrics[index]+' · '+year.value)+'"><g fill-rule="evenodd">'+paths+
      '</g></svg><div class="map-legend">'+legend+'</div>';
  }

  function chart() {
    const rows=data.coverage[scope()], current=data.years.indexOf(Number(year.value));
    const path=(k)=>rows.map((row,i)=>(i===0?'M':'L')+(46+i*14)+','+(192-share(row,k)*1.73)).join(' ');
    const lines=colors.map((color,k)=>'<path d="'+path(k)+'" stroke="'+color+'" fill="none" stroke-width="2.7"/>').join('');
    const ticks=[0,25,50,75,100].map(value=>{
      const y=192-value*1.73;
      return '<path d="M46 '+y+'H606" stroke="#cfddd4"/><text x="39" y="'+(y+4)+
        '" text-anchor="end">'+value+'%</text>';
    }).join('');
    const x=46+current*14;
    const label=[1985,1995,2005,2015,2025].map(value=>'<text x="'+(46+(value-1985)*14)+
      '" y="218" text-anchor="middle">'+value+'</text>').join('');
    const curr=rows[current], base=rows[0];
    const figures=t.metrics.map((title,k)=>{
      const value=share(curr,k), delta=value-share(base,k);
      return '<div class="lab-stat"><span>'+safe(title)+'</span><strong>'+fmt(value)+'%</strong><span>'+
        (delta>0?'+':'')+fmt(delta)+' '+t.points+' '+t.delta+'</span></div>';
    }).join('');
    $('brazil-series-name').textContent=scopeName()+' · '+year.value;
    $('brazil-stats').innerHTML=figures;
    $('brazil-series-chart').innerHTML='<svg viewBox="0 0 630 227" role="img" aria-label="'+safe(t.chart+' · '+scopeName())+'">'+
      ticks+'<path d="M'+x+' 13V193" stroke="#647d70" stroke-dasharray="4 3"><title>'+safe(t.selectedYear+' '+year.value)+
      '</title></path>'+lines+label+'</svg><ul class="lab-trend-legend">'+t.metrics.map((title,i)=>
      '<li><i style="background:'+colors[i]+'"></i>'+safe(title)+'</li>').join('')+'</ul>';
  }

  function transitions() {
    const index=data.periods.indexOf(period.value), values=data.transitions[scope()][index];
    const maximum=Math.max(1,...values);
    $('brazil-flow-title').textContent=scopeName()+' · '+period.value;
    $('brazil-flow-results').innerHTML='<p>'+safe(t.transitions)+'</p><ul class="lab-bars">'+values.map((area,i)=>
      '<li><span>'+safe(t.flows[i])+'</span><strong title="'+fmtHa(area)+' ha">'+(area>0&&area<1 ? t.under : fmtCompact(area)+' ha')+
      '</strong><div class="lab-bar-line" aria-hidden="true"><div style="width:'+(100*area/maximum)+
      '%"></div></div></li>').join('')+'</ul><p class="muted">'+safe(t.interpretation)+'</p>';
  }

  function updateScope() {
    map();
    chart();
    transitions();
  }
  biome.addEventListener('change',()=>{
    setStates();
    updateScope();
  });
  $('brazil-map').addEventListener('click',event=>{
    const target=event.target.closest('[data-biome]');
    if (!target) return;
    biome.value=target.dataset.biome;
    setStates();
    state.value='';
    updateScope();
  });
  state.addEventListener('change',()=>{
    chart();
    transitions();
  });
  year.addEventListener('change',()=>{
    map();
    chart();
  });
  metric.addEventListener('change',map);
  period.addEventListener('change',transitions);
  $('brazil-coverage-download').addEventListener('click',()=>downloadResearchCsv('atlas-vivo-mapbiomas-cobertura.csv',[
    ['biome','state','year',...data.coverageFields.map(field=>field+'_ha'),'collection'],
    ...data.coverage[scope()].map((row,i)=>[biome.value,state.value,data.years[i],...row,'MapBiomas 11 v1']),
  ]));
  $('brazil-transition-download').addEventListener('click',()=>downloadResearchCsv('atlas-vivo-mapbiomas-transicoes.csv',[
    ['biome','state','start_year','end_year',...data.transitionFields.map(field=>field+'_ha'),'collection'],
    ...data.transitions[scope()].map((row,i)=>[biome.value,state.value,...data.periods[i].split('–'),...row,'MapBiomas 11 v1']),
  ]));

  setStates();
  updateScope();
}

$('brazil-retry').addEventListener('click',()=>void showBrazil());
