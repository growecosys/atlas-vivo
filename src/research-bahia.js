import {downloadResearchCsv} from './research-csv.js';

const $ = id=>document.getElementById(id);
const escape = value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

const themes = {
  loss:{field:'loss_ha',color:'#853f39',colors:['#f5e6d7','#efbc9f','#dc8d72','#b96350','#883e39','#542a2c'],cuts:[0,.05,.2,.75,2]},
  burned:{field:'burned_ha',color:'#a66119',colors:['#f8ecd4','#f1d695','#e4af58','#c78437','#99591f','#663a17'],cuts:[0,.1,1,3,8]},
  water:{field:'water_ha',color:'#276884',colors:['#ddebee','#bae0e8','#7dbfd1','#4d9ab4','#276d8b','#154661'],cuts:[0,.05,.3,1,5]},
};

const copy = {
  pt:{
    loss:'Supressão de vegetação nativa', burned:'Área queimada', water:'Água superficial',
    compare:'Comparar três mapas', no:'Sem dado', zero:'Zero mapeado', area:'% da área de referência do município',
    loading:'Carregando os municípios…', error:'Não foi possível carregar os municípios.',
    series:'Séries anuais em hectares',
    native:'Cobertura nativa', pasture:'Pastagem', crops:'Lavouras', view:'Camadas do mapa',
    burnedNative:'da área queimada estava em cobertura nativa',
    waterDelta:'da superfície de água em relação ao ano anterior',
    previous:'em relação ao ano anterior', notApplicable:'Sem comparação com o ano anterior', under:'<0,01',
    available:(n,total)=>n+' de '+total+' municípios têm as três séries completas.',
  },
  en:{
    loss:'Native vegetation clearing', burned:'Burned area', water:'Surface water',
    compare:'Compare three maps', no:'No data', zero:'Mapped zero', area:'% of the reference municipal area',
    loading:'Loading municipalities…', error:'Could not load the municipalities.',
    series:'Annual series in hectares',
    native:'Native cover',pasture:'Pasture',crops:'Cropland',
    burnedNative:'of the burned area was on native cover',
    waterDelta:'surface water change from the previous year',
    previous:'from the previous year', notApplicable:'No comparison to a previous year', under:'<0.01',
    available:(n,total)=>n+' of '+total+' municipalities have all three full series.',
  },
};

function pctOfArea(value,area) {
  return Number.isFinite(value) && area>0 ? 100*value/area : null;
}

let ready;
export function showBahia() {
  if (ready) return ready;
  const t=copy[document.documentElement.lang==='en'?'en':'pt'];
  const status=$('bahia-status'), retry=$('bahia-retry');
  retry.hidden=true;
  status.textContent=t.loading;
  status.hidden=false;
  ready=fetch('/api/research/bahia/v1').then(response=>{
    if (!response.ok) throw new Error('Municipal data unavailable');
    return response.json();
  }).then(snapshot=>{
    initialize(snapshot,t);
    status.hidden=true;
    $('bahia-body').hidden=false;
  }).catch(()=>{
    status.textContent=t.error;
    retry.hidden=false;
    ready=null;
  });
  return ready;
}

function initialize({cities,years,fields,complete},t) {
  const locale=document.documentElement.lang;
  const decimal=new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format;
  const ha=new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format;
  const integer=new Intl.NumberFormat(locale,{maximumFractionDigits:0}).format;
  const formattedHa=value=>Number.isFinite(value) ? (value>0 && value<.01 ? t.under : ha(value))+' ha' : t.no;
  const formattedPct=value=>Number.isFinite(value)?(value>0 && value<.01 ? t.under : decimal(value))+'%':t.no;
  const entries=Object.entries(cities).sort((a,b)=>a[1].name.localeCompare(b[1].name,locale));
  const municipality=$('bahia-city'), year=$('bahia-year'), layer=$('bahia-layer'), maps=$('bahia-maps');
  const ordered=Object.keys(themes);
  $('bahia-coverage').textContent=t.available(complete,entries.length);
  const selectIndex=()=>years.indexOf(Number(year.value));
  const value=(row,field)=>row[fields.indexOf(field)];
  municipality.replaceChildren(...entries.map(([code,city])=>new Option(city.name,code)));
  municipality.value=cities['2928901']?'2928901':entries[0][0];
  year.replaceChildren(...[...years].reverse().map(y=>new Option(y,y)));
  layer.replaceChildren(new Option(t.compare,'all'),...ordered.map(key=>new Option(t[key],key)));

  function markSelection() {
    const code=municipality.value;
    for (const path of maps.querySelectorAll('[data-municipality]')) {
      path.classList.toggle('selected', path.dataset.municipality===code);
    }
  }

  function renderMaps() {
    const index=selectIndex();
    const visible=layer.value==='all'?ordered:[layer.value];
    maps.classList.toggle('bahia-multiple',visible.length===3);
    maps.innerHTML=visible.map(key=>{
      const theme=themes[key];
      const legend=theme.colors.map((color,i)=>{
        const cuts=theme.cuts;
        let caption=t.zero;
        if (i===1) caption='>0–<'+decimal(cuts[1])+'%';
        if (i>=2 && i<cuts.length) caption=decimal(cuts[i-1])+'–<'+decimal(cuts[i])+'%';
        if (i===cuts.length) caption='≥'+decimal(cuts.at(-1))+'%';
        return '<span><i style="background:'+color+'"></i>'+escape(caption)+'</span>';
      }).join('');
      const shapes=entries.map(([code,city])=>{
        const raw=value(city.series[index],theme.field), share=pctOfArea(raw,city.area);
        const bin=share===0?0:theme.cuts.findIndex(cut=>share<cut);
        const color=share===null?'#819094':theme.colors[bin<0?theme.colors.length-1:bin];
        const label=city.name+' · '+formattedHa(raw)+' · '+formattedPct(share);
        return '<path data-municipality="'+code+'" fill="'+color+'" d="'+city.path+'"><title>'+escape(label)+'</title></path>';
      }).join('');
      return `<figure class="lab-map bahia-map"><figcaption><strong>${escape(t[key])}</strong>
        <span>${year.value} · ${escape(t.area)}</span></figcaption>
        <svg role="img" aria-label="${escape(t[key]+' · '+year.value)}" viewBox="0 0 395 437">
          <g fill-rule="evenodd">${shapes}</g></svg>
        <div class="map-legend">${legend}<span><i></i>${escape(t.no)}</span></div></figure>`;
    }).join('');
    markSelection();
  }

  function chart(city,key,index) {
    const theme=themes[key];
    const ys=city.series.map(row=>value(row,theme.field));
    const maximum=Math.max(1,...ys.filter(Number.isFinite));
    const x=i=>40+i*230/(years.length-1);
    const y=v=>98-72*v/maximum;
    let pen=false;
    const line=ys.map((v,i)=>{
      if (!Number.isFinite(v)) { pen=false; return ''; }
      const command=pen?'L':'M';
      pen=true;
      return command+x(i)+','+y(v);
    }).join(' ');
    const current=ys[index];
    const dot=Number.isFinite(current)?'<circle fill="'+theme.color+'" cx="'+x(index)+'" cy="'+y(current)+'" r="3"/>':'';
    return '<figure class="bahia-series"><figcaption>'+escape(t[key])+'</figcaption><svg viewBox="0 0 281 126" role="img" aria-label="'+
      escape(t[key]+' · '+t.series)+'"><path d="M40 26H270 M40 98H270" stroke="#d1ddd6"/>'+
      '<text x="35" y="30" text-anchor="end">'+integer(maximum)+'</text><text x="35" y="102" text-anchor="end">0</text>'+
      '<path d="M'+x(index)+' 23V98" stroke="#8f9d97" stroke-dasharray="3 3"/>'+
      '<path d="'+line+'" fill="none" stroke="'+theme.color+'" stroke-width="2"/>'+dot+
      '<text x="40" y="118" text-anchor="middle">'+years[0]+'</text><text x="270" y="118" text-anchor="end">'+years.at(-1)+'</text></svg></figure>';
  }

  function renderCity() {
    const city=cities[municipality.value], index=selectIndex(), row=city.series[index];
    const burned=value(row,'burned_ha'), native=value(row,'burned_native_ha'), water=value(row,'water_ha');
    const last=index>0 ? value(city.series[index-1],'water_ha') : null;
    const noteFire=burned>0 && Number.isFinite(native)?formattedPct(100*native/burned)+' '+t.burnedNative:'';
    let noteWater=t.notApplicable;
    if (Number.isFinite(last) && Number.isFinite(water)) {
      const diff=water-last;
      noteWater=(diff>0?'+':'')+formattedHa(diff)+' '+t.waterDelta;
    }
    $('bahia-heading').textContent=city.name+' · '+year.value;
    $('bahia-stats').innerHTML=ordered.map(key=>{
      const raw=value(row,themes[key].field);
      const note=key==='burned'?noteFire:key==='water'?noteWater:'';
      return '<div class="lab-stat"><span>'+escape(t[key])+'</span><strong>'+escape(formattedHa(raw))+
        '</strong><span>'+escape(formattedPct(pctOfArea(raw,city.area)))+'</span>'+
        (note?'<small>'+escape(note)+'</small>':'')+'</div>';
    }).join('');
    $('bahia-history').innerHTML=ordered.map(key=>chart(city,key,index)).join('');
    $('bahia-cover').innerHTML=['native','pasture','crops'].map(key=>{
      const field=key+'_ha', current=value(row,field), prior=index>0?value(city.series[index-1],field):null;
      const diff=Number.isFinite(current) && Number.isFinite(prior) ? current-prior : null;
      const change=diff===null?t.notApplicable:(diff>0?'+':'')+formattedHa(diff)+' '+t.previous;
      return '<div><dt>'+escape(t[key])+'</dt><dd>'+escape(formattedHa(current))+' · '+
        escape(formattedPct(pctOfArea(current,city.area)))+'</dd><dd class="muted">'+escape(change)+'</dd></div>';
    }).join('');
    markSelection();
  }

  year.addEventListener('change',()=>{renderMaps();renderCity();});
  layer.addEventListener('change',renderMaps);
  municipality.addEventListener('change',renderCity);
  maps.addEventListener('click',event=>{
    const hit=event.target.closest('[data-municipality]');
    if (!hit) return;
    municipality.value=hit.dataset.municipality;
    renderCity();
  });
  $('bahia-export').addEventListener('click',()=>{
    const code=municipality.value, city=cities[code];
    downloadResearchCsv('atlas-vivo-bahia-'+code+'.csv',[
      ['ibge_code','municipality','year','area_reference_ha',...fields],
      ...city.series.map((row,index)=>[code,city.name,years[index],city.area,...row]),
    ]);
  });

  renderMaps();
  renderCity();
}

$('bahia-retry').addEventListener('click',()=>void showBahia());
