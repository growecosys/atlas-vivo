import {analyze} from './research-stats.js';
import {adjustResearch} from './research-model.js';

const mean = xs => xs.reduce((sum,x)=>sum+x,0)/xs.length;
const sum = xs => xs.reduce((total,x)=>total+x,0);
const between = (start,end) => Array.from({length:end-start+1},(_,i)=>start+i);
const by = (items,key) => Map.groupBy(items,key);

function quantile(sorted,p) {
  const index = p*(sorted.length-1);
  const low = Math.floor(index);
  return sorted[low]+(index-low)*(sorted[Math.ceil(index)]-sorted[low]);
}

export function distribution(values) {
  if (!values.length) return {n:0};
  const sorted = [...values].sort((a,b)=>a-b);
  return {n:sorted.length, q1:quantile(sorted,.25), median:quantile(sorted,.5), q3:quantile(sorted,.75)};
}

function climateModel(train, transform) {
  // A held-out fold may have constant forest cover yet still support an intercept.
  const x = train.map(row=>transform(row.x));
  const y = train.map(row=>row.y);
  const mx = mean(x), my = mean(y);
  const xx = sum(x.map(value=>(value-mx)**2));
  if (!(xx > 0)) return null;
  const beta = sum(x.map((value,i)=>(value-mx)*(y[i]-my)))/xx;
  return value=>my+beta*(transform(value)-mx);
}

function climateAssessment(sample) {
  const predictions = [];
  const groups = by(sample,row=>row.continent);
  if (groups.size >= 3) {
    for (const [continent, test] of groups) {
      const train = sample.filter(row=>row.continent!==continent);
      const linear = climateModel(train,x=>x);
      const logarithmic = climateModel(train,x=>Math.log1p(x/100));
      if (!linear || !logarithmic) continue;
      const flat = mean(train.map(row=>row.y));
      const low = Math.min(...train.map(row=>row.x)), high = Math.max(...train.map(row=>row.x));
      for (const row of test) {
        if (row.x < low || row.x > high) continue;
        predictions.push({...row, predictions:[flat,linear(row.x),logarithmic(row.x)]});
      }
    }
  }
  const errors = predictions.length ? [0,1,2].map(i=>
    Math.sqrt(mean(predictions.map(row=>(row.y-row.predictions[i])**2)))) : [];
  return {sample,predictions,errors};
}

function soilAssessment(sample) {
  const groups = [[],[],[]];
  for (const row of sample) groups[row.x<25?0:row.x<50?1:2].push(row);
  return {sample, groups:groups.map(group=>({
    all:distribution(group.map(row=>row.y)),
    strict:distribution(group.filter(row=>row.soilCoverage>=.95).map(row=>row.y)),
  }))};
}

function conservationAssessment(countries, rowAt, start, end) {
  const years = between(start,end);
  const groups = [[],[],[]];
  for (const code of countries) {
    const baseline = rowAt(code,start)?.protected;
    const forest = years.map(year=>rowAt(code,year)?.forest);
    if (!Number.isFinite(baseline) || !forest.every(Number.isFinite)) continue;
    const tier = baseline<10 ? 0 : baseline<30 ? 1 : 2;
    groups[tier].push({code,baseline,forest});
  }
  const trajectory = years.map((year,i)=>({year, groups:groups.map(group=>
    distribution(group.map(row=>row.forest[i]-row.forest[0])))}));
  return {years,groups,trajectory,n:sum(groups.map(group=>group.length))};
}

function chordKm(a,b) {
  const radians = Math.PI/180;
  const [p,q] = a.map(value=>value*radians), [r,s] = b.map(value=>value*radians);
  const square = Math.sin((p-r)/2)**2+Math.cos(p)*Math.cos(r)*Math.sin((q-s)/2)**2;
  return 12742*Math.sqrt(Math.max(0,Math.min(1,square)));
}

export function spatialIntervals(adjusted, coordinates, cutoffs = [1000,2000]) {
  if (!adjusted.fit || adjusted.pairs.length < 30) return [];
  const {pairs,fit,degreesOfFreedom} = adjusted;
  const xSquared = sum(pairs.map(row=>row.x**2));
  const score = pairs.map(row=>row.x*(row.y-fit.intercept-fit.slope*row.x));
  const diagonal = sum(score.map(value=>value**2));
  if (!(diagonal>1e-24)) return [];
  return cutoffs.map(cutoff=>{
    let meat = diagonal;
    let neighbors = 0;
    for (let i=0;i<pairs.length;i++) {
      for (let j=0;j<i;j++) {
        const d = chordKm(coordinates[pairs[i].code],coordinates[pairs[j].code])/cutoff;
        if (d>=1) continue;
        neighbors++;
        // Compact Wendland C2 kernel on the three-dimensional chord distances.
        const weight = (1-d)**4*(1+4*d);
        meat += 2*weight*score[i]*score[j];
      }
    }
    if (!(meat>0)) return {cutoff,neighbors};
    const margin = 1.95996398454*Math.sqrt(meat*pairs.length/degreesOfFreedom)/xSquared;
    return {cutoff,neighbors,low:10*(fit.slope-margin),high:10*(fit.slope+margin)};
  });
}

function longDifferences(countries,rowAt,context,coordinates,continentOf,start,end) {
  const initial = between(start,start+2), final = between(end-2,end);
  const sample = [];
  for (const code of countries) {
    const rain = context.rain[code];
    if (!(Number.isFinite(rain) && coordinates[code])) continue;
    const collect = (years,key) => years.map(year=>rowAt(code,year)?.[key]);
    const cells = [collect(initial,'agriculture'),collect(final,'agriculture'),
      collect(initial,'forest'),collect(final,'forest')];
    if (!cells.flat().every(Number.isFinite)) continue;
    const [startX,endX,startY,endY] = cells.map(mean);
    sample.push({code,continent:continentOf(code),startX,endX,startY,endY,
      x:endX-startX,y:endY-startY,controls:[startY,rain]});
  }
  const adjusted = adjustResearch(sample);
  const raw = analyze(sample);
  const intervals = spatialIntervals(adjusted,coordinates);
  return {sample,initial,final,raw,adjusted,intervals};
}

function countAssessment(sample) {
  const groups = by(sample,row=>row.continent);
  const n = sample.length;
  const center = mean(sample.map(row=>row.x));
  const logArea = row=>Math.log(row.rawControls[0]);
  const model = slope => {
    let score=0, information=0;
    const predicts = new Map();
    for (const group of groups.values()) {
      const total = sum(group.map(row=>row.rawY));
      const eta = group.map(row=>logArea(row)+slope*(row.x-center));
      const maximum = Math.max(...eta);
      const weights = eta.map(value=>Math.exp(value-maximum));
      const denominator = sum(weights);
      const expectedX = sum(group.map((row,i)=>weights[i]*row.x))/denominator;
      for (let i=0;i<group.length;i++) {
        const row = group[i], mu = total*weights[i]/denominator;
        score += (row.rawY-mu)*(row.x-expectedX);
        information += mu*(row.x-expectedX)**2;
        predicts.set(row.code,mu);
      }
    }
    return {score,information,predicts};
  };

  const left = model(-30), right = model(30);
  const df = n-groups.size-1;
  if (df<10 || !(left.score>0 && right.score<0)) return {sample};
  let low=-30,high=30;
  for (let i=0;i<45;i++) {
    const mid=(low+high)/2;
    if (model(mid).score>0) low=mid;
    else high=mid;
  }
  const beta=(low+high)/2;
  const {predicts,information}=model(beta);
  if (!(information>0)) return {sample};
  const pearson = sum(sample.map(row=>{
    const mu=predicts.get(row.code);
    return mu>0 ? (row.rawY-mu)**2/mu : 0;
  }));
  return {sample,predicts,ratio:Math.exp(beta*Math.log10(2)),dispersion:pearson/df};
}

export function createResearchMethods(snapshot,dataset) {
  const countries = [...new Set(snapshot.rows.map(row=>row[0]))];
  const values = snapshot.columns.slice(2);
  const rows = new Map(snapshot.rows.map(([code,year,...data])=>[
    code+':'+year,Object.fromEntries(values.map((key,i)=>[key,data[i]])),
  ]));
  const rowAt = (code,year)=>rows.get(code+':'+year);
  const continentOf = code=>snapshot.countries[code][1];
  return function evaluate(key,design,year,region) {
    const scope = countries.filter(code=>!region || continentOf(code)===region);
    if (key==='conservation') return {...conservationAssessment(scope,rowAt,design.baseline,year),total:scope.length};
    if (key==='landUse') return {...longDifferences(scope,rowAt,snapshot.context,snapshot.geography,continentOf,
      design.baseline,year),total:scope.length};
    const controls = key==='sampling' ? design.controls : [];
    const {pairs,total} = dataset.select({...design,controls},year,region);
    const evaluate = {climate:climateAssessment,soil:soilAssessment,sampling:countAssessment}[key];
    return {...evaluate(pairs),total};
  };
}
