import assert from 'node:assert/strict';
import {test} from 'node:test';
import {analyze,describe} from '../src/research-stats.js';
import {adjustResearch,researchDataset,sensitivity} from '../src/research-model.js';
import {researchDesigns} from '../src/research-designs.js';
import context from '../data/research-context.json' with {type:'json'};
import snapshot from '../data/research-snapshot.json' with {type:'json'};
import worker from '../dist/server/index.js';

test('descriptive statistics, regression and rank correlation handle ties and constant values',()=>{
  const xs=[1,2,3,4], ys=[3,5,7,9];
  const result=analyze(xs.map((x,i)=>({x,y:ys[i]})));
  assert.deepEqual(result.linear,{r:1,slope:2,intercept:1,r2:1});
  assert.equal(result.spearman,1);
  assert.deepEqual(describe([1,2,3]),{mean:2,median:2,sd:1});
  assert.equal(analyze(xs.map(x=>({x,y:1}))).linear,null);
  assert.equal(analyze([{x:1,y:1},{x:2,y:2}]).spearman,null);
  const ties=analyze([{x:1,y:1},{x:1,y:2},{x:2,y:3},{x:3,y:4}]);
  assert.ok(Math.abs(ties.spearman-0.9486832980505138)<1e-10);
});

test('curated comparisons join axes and controls in the same country and required years',()=>{
  const sample={columns:['country','year','forest','protected','agriculture','gbif'],
    countries:{BRA:['BR','Americas'],KEN:['KE','Africa'],AUS:['AU','Oceania']},
    rows:[
      ['BRA',2015,60,20,14,8],['BRA',2023,58,24,18,0],
      ['KEN',2023,20,35,19,11],
      ['AUS',2015,25,38,22,9],['AUS',2023,19,43,23,19],
    ]};
  const localContext={rain:{BRA:1700},soil:{},land:{BRA:8400000},population:[['BRA',2023,200000000]]};
  const data=researchDataset(sample,localContext);
  const {pairs,missingAxes,missingControls,total}=data.select(researchDesigns.conservation,2023,'');
  assert.equal(total,3);
  assert.equal(missingAxes,1);
  assert.equal(missingControls,1);
  assert.equal(pairs.length,1);
  assert.equal(pairs[0].code,'BRA');
  assert.equal(pairs[0].x,20);
  assert.equal(pairs[0].y,-2);
  assert.deepEqual(pairs[0].controls,[60,1700]);
  assert.equal(data.select(researchDesigns.sampling,2023,'Americas').pairs[0].y,0);
  assert.equal(data.select(researchDesigns.sampling,2023,'Africa').pairs.length,0);
});

test('adjustment removes the shared control trend and reports singular designs',()=>{
  const pairs=Array.from({length:40},(_,i)=>{
    const z=Math.floor(i/4), x=i%2 ? 1 : -1, y=i%4 < 2 ? 1 : -1;
    return {x:z+x,y:-z+y,controls:[z],continent:'Americas'};
  });
  assert.ok(analyze(pairs).linear.r < -0.8);
  const adjusted=adjustResearch(pairs);
  assert.ok(Math.abs(adjusted.fit.r)<1e-12);
  assert.equal(adjusted.degreesOfFreedom,37);
  assert.ok(adjusted.vif>5);
  assert.equal(adjustResearch(pairs.slice(0,5)).reason,'sample');
  const duplicate=pairs.map(row=>({...row,controls:[row.controls[0],row.controls[0]]}));
  assert.equal(adjustResearch(duplicate).reason,'collinear');
});

test('each curated comparison has a fit, relevant coverage and regional sensitivity at its latest available year',()=>{
  const dataset=researchDataset(snapshot,context);
  const years=[...new Set(snapshot.rows.map(row=>row[1]))].sort((a,b)=>b-a);
  for (const [key,design] of Object.entries(researchDesigns)) {
    const latest=years.find(year=>dataset.select(design,year,'').pairs.length>=30);
    const {pairs,total,missingAxes,missingControls}=dataset.select(design,latest,'');
    assert.equal(pairs.length+missingAxes+missingControls,total);
    assert.ok(pairs.length>=120,key);
    assert.ok(adjustResearch(pairs).fit,key);
    assert.equal(sensitivity(pairs).filter(row=>Number.isFinite(row.r)).length,5,key);
  }
});

test('research is discoverable in English and serves the pinned public data',async()=>{
  const home=await worker.fetch(new Request('https://atlas.test/en'),{});
  const html=await home.text();
  assert.match(html,/Open data and research/);
  assert.match(html,/Research theme/);
  assert.match(html,/Adjustment diagnostics/);
  const response=await worker.fetch(new Request('https://atlas.test/api/research/data/v2'),{});
  assert.equal(response.status,200);
  const contents=await response.json();
  assert.equal(contents.asOf,snapshot.asOf);
  assert.equal(contents.context.rainReference,2021);
  assert.ok(contents.context.soil.BRA[0]>0);
  assert.equal(contents.geography.BRA.length,2);
  const oldResponse=await worker.fetch(new Request('https://atlas.test/api/research/data'),{});
  assert.equal(oldResponse.status,200);
});

test('main methods preserve the study sample and export the transformed inputs',async()=>{
  const {createResearchMethods,distribution} = await import('../src/research-methods.js');
  const {methodCsv} = await import('../src/research-method-view.js');
  const {default: geography} = await import('../data/research-geography.json',{with:{type:'json'}});
  const evaluate=createResearchMethods({...snapshot,context,geography},researchDataset(snapshot,context));
  const climate=evaluate('climate',researchDesigns.climate,2025,'');
  assert.ok(climate.predictions.length>100);
  assert.ok(climate.errors.every(Number.isFinite));
  for (const row of climate.predictions) {
    const support=climate.sample.filter(test=>test.continent!==row.continent).map(test=>test.x);
    assert.ok(row.x>=Math.min(...support) && row.x<=Math.max(...support));
  }
  assert.equal(evaluate('climate',researchDesigns.climate,2025,'Europe').predictions.length,0);

  const soil=evaluate('soil',researchDesigns.soil,2023,'');
  assert.deepEqual(distribution([3,5,1]),{n:3,q1:2,median:3,q3:4});
  assert.equal(soil.groups.reduce((n,group)=>n+group.all.n,0),soil.sample.length);
  assert.ok(soil.groups.every(group=>group.strict.n<=group.all.n));

  const conservation=evaluate('conservation',researchDesigns.conservation,2025,'');
  for (const row of conservation.trajectory) {
    assert.deepEqual(row.groups.map(group=>group.n),conservation.groups.map(group=>group.length));
  }
  assert.ok(conservation.trajectory[0].groups.every(group=>group.median===0));

  const land=evaluate('landUse',researchDesigns.landUse,2023,'');
  assert.deepEqual(land.initial,[2015,2016,2017]);
  assert.deepEqual(land.final,[2021,2022,2023]);
  assert.ok(land.sample.every(row=>geography[row.code].length===2 && row.x===row.endX-row.startX));
  const point=land.adjusted.fit.slope*10;
  assert.ok(land.intervals.every(row=>row.low<=point && point<=row.high && row.neighbors>0));

  const sampling=evaluate('sampling',researchDesigns.sampling,2025,'');
  for (const group of Map.groupBy(sampling.sample,row=>row.continent).values()) {
    const observed=group.reduce((a,row)=>a+row.rawY,0);
    const expected=group.reduce((a,row)=>a+sampling.predicts.get(row.code),0);
    assert.ok(Math.abs(expected-observed)<1e-7*observed);
  }
  assert.ok(sampling.dispersion>1);

  for (const [key,result,year] of [['climate',climate,2025],['soil',soil,2023],
    ['conservation',conservation,2025],['landUse',land,2023],['sampling',sampling,2025]]) {
    const csv=methodCsv(key,result,year,'',geography);
    assert.ok(csv.length>100);
    assert.ok(csv.every(row=>row.length===csv[0].length));
  }
});

test('territory maps preserve missing values, report the correct periods and serve joined shapes',async()=>{
  const {mapValues}=await import('../src/research-maps.js');
  const atlas=await worker.fetch(new Request('https://atlas.test/api/research/atlas/v1'),{});
  assert.equal(atlas.status,200);
  const geography=await atlas.json();
  const codes=geography.features.map(([code])=>code);
  assert.ok(codes.includes('BRA') && codes.includes('FJI') && codes.length>200);
  assert.equal(new Set(codes).size,codes.length);
  assert.ok(geography.features.every(([code,path,bounds])=>
    (!code || Object.hasOwn(snapshot.countries,code)) && path.startsWith('M') && bounds.every(Number.isFinite)));

  const enriched={...snapshot,context};
  const climate=mapValues(enriched,'climate',2025,researchDesigns.climate);
  assert.equal(climate.get('BRA')[0],context.rain.BRA);
  const conservation=mapValues(enriched,'conservation',2025,researchDesigns.conservation);
  const [base,year]=[2015,2025].map(year=>snapshot.rows.find(row=>row[0]==='BRA' && row[1]===year));
  assert.deepEqual(conservation.get('BRA'),[base[snapshot.columns.indexOf('protected')],
    year[snapshot.columns.indexOf('forest')]-base[snapshot.columns.indexOf('forest')]]);
  const soil=mapValues(enriched,'soil',2025,researchDesigns.soil);
  assert.equal(Number.isFinite(soil.get('BRA')[0]),false);
  assert.equal(soil.get('BRA')[1],context.soil.BRA[0]);
});

test('the Brazilian atlas serves full series, multi-year transitions and additive state slices',async()=>{
  const response=await worker.fetch(new Request('https://atlas.test/api/research/brazil/v1'),{});
  assert.equal(response.status,200);
  const brazil=await response.json();
  assert.equal(Object.keys(brazil.paths).length,6);
  assert.equal(Object.keys(brazil.coverage).length,55);
  assert.equal(brazil.years.length,41);
  assert.equal(brazil.periods.length,22);
  assert.ok(brazil.periods.every(period=>Number(period.slice(-4))-Number(period.slice(0,4))>=5));

  for (const [biome,states] of Object.entries(brazil.states)) {
    for (const field of ['coverage','transitions']) {
      const total=brazil[field][biome];
      const parts=states.map(state=>brazil[field][biome+'|'+state]);
      for (const [year,cells] of total.entries()) {
        for (const [metric,area] of cells.entries()) {
          const sum=parts.reduce((acc,part)=>acc+part[year][metric],0);
          assert.ok(Math.abs(area-sum)<.02);
        }
      }
    }
  }
  assert.ok(brazil.transitions.cerrado[brazil.periods.indexOf('1985–2025')][0]>30000000);
  const ending=brazil.coverage.cerrado.at(-1);
  assert.ok(ending[0]/ending[3]>.48 && ending[0]/ending[3]<.50);
  const english=await worker.fetch(new Request('https://atlas.test/en'),{});
  assert.match(await english.text(),/Brazil · land cover and land use/);
});

test('Bahia joins three annual sources by IBGE code and keeps missing fire data distinct from zero',async()=>{
  const response=await worker.fetch(new Request('https://atlas.test/api/research/bahia/v1'),{});
  assert.equal(response.status,200);
  const {years,cities,fields,complete}=await response.json();
  assert.equal(Object.keys(cities).length,417);
  assert.equal(complete,415);
  assert.equal(years.length,39);
  assert.equal(years[0],1987);
  assert.equal(years.at(-1),2025);
  for (const [code,city] of Object.entries(cities)) {
    assert.match(code,/^29\d{5}$/);
    assert.ok(city.area>0);
    assert.match(city.path,/^M/);
    assert.equal(city.series.length,years.length);
    assert.ok(city.series.every(row=>row.length===fields.length));
    assert.ok(city.series.every(row=>row[6]===null || row[6]<=row[4]));
  }

  const missing=Object.values(cities).filter(city=>city.series[0][4]===null);
  assert.deepEqual(missing.map(city=>city.name).sort(),['Lauro de Freitas','Madre de Deus']);
  assert.ok(missing.every(city=>city.series.every(row=>row[4]===null && row[5]!==null)));
  assert.ok(Object.values(cities).some(city=>city.series.some(row=>row[4]===0)));
  const saoDesiderio=cities['2928901'].series.at(-1);
  assert.deepEqual(saoDesiderio.slice(3),[15215.28,93862.67,518.47,84102.87]);
  const english=await worker.fetch(new Request('https://atlas.test/en'),{});
  assert.match(await english.text(),/Bahia · land, fire and water/);
});
