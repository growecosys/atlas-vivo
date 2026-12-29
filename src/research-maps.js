const green = ['#e0ead7','#b7d5a9','#7fba91','#4d9976','#237656','#115743'];
const blue = ['#d9ecef','#b7d9e4','#76bcca','#4696b7','#236a96','#124776'];
const gold = ['#f6e8c5','#eed08a','#deb154','#c2873e','#a45d39','#763e28'];
const change = ['#aa4c39','#cf785a','#efae8d','#e3e7d8','#a1d3ac','#4fa57f','#247250'];
const percent = [10,25,50,70,85];

const metrics = {
  rain:{pt:'Precipitação de longo prazo',en:'Long-term precipitation',unit:{pt:'mm/ano',en:'mm/year'},limits:[250,500,1000,1600,2400],colors:blue},
  forest:{pt:'Cobertura florestal',en:'Forest cover',unit:'%',limits:percent,colors:green},
  agriculture:{pt:'Área agrícola',en:'Agricultural land',unit:'%',limits:percent,colors:gold},
  soil:{pt:'Carbono orgânico do solo',en:'Soil organic carbon',unit:'g/kg',limits:[10,25,40,60,100],colors:gold},
  protected:{pt:'Área protegida inicial',en:'Initial protected area',unit:'%',limits:[5,10,20,30,50],colors:blue},
  forestNet:{pt:'Mudança florestal',en:'Forest cover change',unit:{pt:'p.p.',en:'pp'},limits:[-10,-5,-1,1,5,10],colors:change},
  agChange:{pt:'Mudança da área agrícola',en:'Agricultural land change',unit:{pt:'p.p.',en:'pp'},limits:[-10,-5,-1,1,5,10],colors:change},
  density:{pt:'Densidade populacional',en:'Population density',unit:{pt:'hab./km²',en:'people/km²'},limits:[5,20,50,100,250],colors:blue},
  rate:{pt:'Registros disponíveis do GBIF',en:'Available GBIF records',unit:{pt:'registros/1.000 km²',en:'records/1,000 km²'},limits:[10,100,1000,10000,100000],colors:green},
};

const layers = {
  climate:['rain','forest'], soil:['agriculture','soil'], conservation:['protected','forestNet'],
  landUse:['agChange','forestNet'], sampling:['density','rate'],
};
const words = {
  pt:{both:'Comparar mapas', none:'Sem dado', loading:'Carregando mapas…',
    error:'Os mapas ficaram indisponíveis. Os resultados da análise continuam abaixo.',
    coverage:n=>n+' territórios com dados no mapa', depth:'0–5 cm · estimativa SoilGrids',
    rainRef:'Média de longo prazo · referência 2021'},
  en:{both:'Compare maps',none:'No data',loading:'Loading maps…',
    error:'Maps are unavailable. Analysis results are available below.',
    coverage:n=>n+' territories with mapped data', depth:'0–5 cm · SoilGrids estimate',
    rainRef:'Long-term mean · 2021 reference'},
};

export function mapValues(snapshot,key,year,design,result) {
  const index = name=>snapshot.columns.indexOf(name);
  const annual = new Map(snapshot.rows.filter(row=>row[1]===year).map(row=>[row[0],row]));
  const initial = new Map(snapshot.rows.filter(row=>row[1]===design.baseline).map(row=>[row[0],row]));
  const locations = [...new Set(snapshot.rows.map(row=>row[0]))];
  const read = (rows,code,name)=>rows.get(code)?.[index(name)];
  const data = new Map();
  if (key==='landUse') {
    return new Map(result.sample.map(row=>[row.code,[row.x,row.y]]));
  }
  if (key==='sampling') {
    return new Map(result.sample.map(row=>[row.code,[row.rawX,1000*row.rawY/row.rawControls[0]]]));
  }
  for (const code of locations) {
    const forest=read(annual,code,'forest');
    const start=read(initial,code,'forest');
    if (key==='climate') data.set(code,[snapshot.context.rain[code],forest]);
    if (key==='soil') data.set(code,[read(annual,code,'agriculture'),snapshot.context.soil[code]?.[0]]);
    if (key==='conservation') data.set(code,[read(initial,code,'protected'),
      Number.isFinite(forest) && Number.isFinite(start) ? forest-start : null]);
  }
  return data;
}

function viewBox(features,fit) {
  if (!fit || !features.length) return '0 20 930 415';
  const edges=features.map(feature=>feature[2]);
  const left=Math.min(...edges.map(edge=>edge[0])), top=Math.min(...edges.map(edge=>edge[1]));
  const width=Math.max(...edges.map(edge=>edge[2]))-left, height=Math.max(...edges.map(edge=>edge[3]))-top;
  if (width>740) return '0 20 930 415';
  const pad=Math.max(12,Math.max(width,height)*.095);
  return [left-pad,top-pad,width+2*pad,height+2*pad].join(' ');
}

export function createResearchMaps(root,snapshot,{lang,locale,name,format,escape}) {
  const t=words[lang], choices=root.querySelector('[data-map-choices]');
  const country=root.querySelector('[data-map-country]'), canvas=root.querySelector('[data-map-canvas]');
  const summary=root.querySelector('[data-map-summary]'), status=root.querySelector('[data-map-status]');
  const number = new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  const label = key=>metrics[key][lang];
  const unit = key=>metrics[key].unit[lang]??metrics[key].unit;
  let shape, session, lastKey, lastRegion;
  const get = code=>session.values.get(code)??[];
  const read = (value,key)=>Number.isFinite(value)?format(value)+(unit(key)==='%'?'':' ')+unit(key):t.none;

  function updateSelection() {
    const code=country.value;
    for (const path of canvas.querySelectorAll('[data-code]')) path.classList.toggle('chosen',path.dataset.code===code);
    summary.innerHTML=code?'<strong>'+escape(name(code))+'</strong><dl>'+session.keys.map((key,i)=>
      '<div><dt>'+escape(label(key))+'</dt><dd>'+escape(read(get(code)[i],key))+'</dd></div>').join('')+'</dl>':'';
  }

  function render() {
    if (!session || !shape) return;
    const {keys,region,year,design,result}=session;
    const visible = choices.value==='both'?[0,1]:[keys.indexOf(choices.value)];
    const admitted = shape.features.filter(([code])=>code && snapshot.countries[code] &&
      (!region || snapshot.countries[code][1]===region));
    const box=viewBox(admitted,region);
    canvas.classList.toggle('comparison',visible.length===2);
    canvas.innerHTML=visible.map(i=>{
      const key=keys[i], measure=metrics[key];
      const title=label(key);
      let period=String(year);
      if (key==='rain') period=t.rainRef;
      if (key==='soil') period=t.depth;
      if (key==='protected') period=String(design.baseline);
      if (session.key==='landUse') period=result.initial[0]+'–'+result.initial.at(-1)+' / '+result.final[0]+'–'+result.final.at(-1);
      if (session.key==='conservation' && key==='forestNet') period=design.baseline+'–'+year;
      const colors=measure.limits.map(number.format);
      const legend=measure.colors.map((color,j)=>{
        const rule = j===0 ? '<'+colors[0] : j===colors.length ? '≥'+colors.at(-1) : colors[j-1]+'–<'+colors[j];
        return '<span><i style="background:'+color+'"></i>'+escape(rule)+'</span>';
      }).join('');
      const paths=shape.features.map(([code,path])=>{
        const known=code && snapshot.countries[code];
        const target=known && (!region || snapshot.countries[code][1]===region);
        const value=target?get(code)[i]:null;
        let fill=target?'#778b91':'#3b525a';
        if (Number.isFinite(value)) {
          const bin=measure.limits.findIndex(limit=>value<limit);
          fill=measure.colors[bin===-1?measure.colors.length-1:bin];
        }
        const attrs=target?' class="map-hit" data-code="'+escape(code)+'"':'';
        const tip=target?'<title>'+escape(name(code)+' · '+read(value,key))+'</title>':'';
        return '<path'+attrs+' fill="'+fill+'" d="'+path+'">'+tip+'</path>';
      }).join('');
      const count=admitted.filter(([code])=>Number.isFinite(get(code)[i])).length;
      return `<figure class="lab-map"><figcaption><strong>${escape(title)}</strong>
        <span>${escape(period+' · '+unit(key))}</span></figcaption>
        <svg viewBox="${box}" role="img" aria-label="${escape(title+' · '+t.coverage(count))}">
          <path class="map-grid" d="${shape.grid}"></path><g fill-rule="evenodd">${paths}</g></svg>
        <div class="map-legend" aria-label="${escape(title)}">${legend}<span><i class="missing"></i>${t.none}</span></div>
        <span class="map-count">${escape(t.coverage(count))}</span></figure>`;
    }).join('');
    updateSelection();
  }

  canvas.addEventListener('click',event=>{
    const path=event.target.closest('[data-code]');
    if (!path) return;
    country.value=path.dataset.code;
    updateSelection();
  });
  country.addEventListener('change',updateSelection);
  choices.addEventListener('change',render);
  status.textContent=t.loading;
  fetch('/api/research/atlas/v1').then(response=>{
    if (!response.ok) throw new Error('Map data unavailable');
    return response.json();
  }).then(data=>{
    if (!Array.isArray(data.features) || !data.grid) throw new Error('Invalid map data');
    shape=data;
    render();
    status.textContent='';
  }).catch(()=>{
    status.textContent=t.error;
  });

  return function update(key,design,year,region,result) {
    const keys=layers[key], values=mapValues(snapshot,key,year,design,result);
    session={key,keys,values,region,year,design,result};
    if (lastKey!==key) {
      choices.replaceChildren(new Option(t.both,'both'),...keys.map(key=>new Option(label(key),key)));
    }
    if (lastRegion!==region) {
      const previous=country.value;
      const options=Object.keys(snapshot.countries).filter(code=>!region || snapshot.countries[code][1]===region)
        .sort((a,b)=>name(a).localeCompare(name(b),locale));
      country.replaceChildren(...options.map(code=>new Option(name(code),code)));
      const suggested=options.find(code=>get(code).every(Number.isFinite) && get(code).length===2)??options[0];
      country.value=options.includes(previous)?previous:options.includes('BRA')?'BRA':suggested;
    }
    lastKey=key;
    lastRegion=region;
    render();
  };
}
