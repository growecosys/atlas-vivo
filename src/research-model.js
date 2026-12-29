import {analyze} from './research-stats.js';

export function researchDataset(snapshot, context) {
  const rows = new Map(snapshot.rows.map(([code, year, ...values]) => [
    code+':'+year, Object.fromEntries(snapshot.columns.slice(2).map((key, i) => [key, values[i]])),
  ]));
  const populations = new Map(context.population.map(([code, year, value]) => [code+':'+year, value]));
  const countries = [...new Set(snapshot.rows.map(row => row[0]))];

  function select(design, year, region) {
    const pairs = [];
    let total = 0;
    let axisCount = 0;
    for (const code of countries) {
      const continent = snapshot.countries[code][1];
      if (region && continent !== region) continue;
      total++;
      const current = rows.get(code+':'+year) ?? {};
      const baseline = rows.get(code+':'+design.baseline) ?? {};
      const land = context.land[code];
      const population = populations.get(code+':'+year);
      const density = land > 0 && population >= 0 ? population / land : null;
      const difference = key => Number.isFinite(current[key]) && Number.isFinite(baseline[key])
        ? current[key] - baseline[key] : null;
      const values = {
        ...current, rain:context.rain[code], soil:context.soil[code]?.[0],
        baselineProtected:baseline.protected, baselineForest:baseline.forest,
        forestChange:difference('forest'), agricultureChange:difference('agriculture'),
        density, land, logDensity:Number.isFinite(density) ? Math.log10(1+density) : null,
        logRecords:current.gbif >= 0 && Number.isFinite(current.gbif) ? Math.log10(1+current.gbif) : null,
        logLand:land > 0 ? Math.log10(land) : null,
      };
      const x = values[design.x], y = values[design.y];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      axisCount++;
      const controls = design.controls.map(key => values[key]);
      if (!controls.every(Number.isFinite)) continue;
      const raw = {logDensity:values.density, logRecords:values.gbif, logLand:values.land};
      pairs.push({
        code, continent, x, y, rawX:raw[design.x] ?? x, rawY:raw[design.y] ?? y,
        originalX:design.x === 'agricultureChange' ? baseline.agriculture : null,
        originalY:design.y === 'forestChange' ? baseline.forest : null,
        endX:design.x === 'agricultureChange' ? current.agriculture : null,
        endY:design.y === 'forestChange' ? current.forest : null,
        controls, rawControls:design.controls.map((key, index) => raw[key] ?? controls[index]),
        soilCoverage:design.y === 'soil' ? context.soil[code][1] : null,
      });
    }
    return {pairs, missingAxes:total-axisCount, missingControls:axisCount-pairs.length, total};
  }

  return {select};
}

const sumSquares = values => dot(values, values);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value*b[i], 0);

// Re-orthogonalize the adjustment columns to avoid forming the normal equations.
function residualize(values, basis) {
  const residual = [...values];
  for (let pass=0; pass<2; pass++) {
    for (const vector of basis) {
      const loading = dot(residual, vector);
      for (let i=0; i<residual.length; i++) residual[i] -= loading*vector[i];
    }
  }
  return residual;
}

export function adjustResearch(pairs) {
  if (!pairs.length) return {reason:'sample'};
  const n = pairs.length;
  const regions = [...new Set(pairs.map(row=>row.continent))].sort();
  const controls = pairs[0].controls.map((_,i)=>pairs.map(row=>row.controls[i]));
  const columns = [...controls, ...regions.slice(1).map(region=>pairs.map(row=>Number(row.continent===region)))];
  const degreesOfFreedom = n-columns.length-2;
  if (degreesOfFreedom < 10) return {reason:'sample'};

  const basis = [Array(n).fill(1/Math.sqrt(n))];
  for (const column of columns) {
    const residual = residualize(column,basis);
    const norm = Math.sqrt(sumSquares(residual));
    if (norm <= 1e-10 * Math.max(1,Math.sqrt(sumSquares(column)))) return {reason:'collinear'};
    basis.push(residual.map(value=>value/norm));
  }

  const xs = pairs.map(row=>row.x), ys = pairs.map(row=>row.y);
  const centeredX = residualize(xs,basis.slice(0,1));
  const centeredY = residualize(ys,basis.slice(0,1));
  const x = residualize(xs,basis), y = residualize(ys,basis);
  const xTotal = sumSquares(centeredX), yTotal = sumSquares(centeredY);
  const xResidual = sumSquares(x), yResidual = sumSquares(y);
  if (xTotal === 0 || yTotal === 0 || xResidual <= xTotal*1e-12 || yResidual <= yTotal*1e-12)
    return {reason:'collinear'};

  const adjustedPairs = pairs.map((row,i)=>({...row,x:x[i],y:y[i]}));
  return {
    pairs:adjustedPairs, fit:analyze(adjustedPairs).linear, vif:xTotal/xResidual,
    degreesOfFreedom, regionalAdjustment:regions.length>1,
  };
}

export function sensitivity(pairs) {
  if (pairs.length < 30) return null;
  const regions = [...new Set(pairs.map(row=>row.continent))].sort();
  if (regions.length < 3) return null;
  return regions.map(region => {
    const sample = pairs.filter(row=>row.continent!==region);
    return {region, n:sample.length, r:adjustResearch(sample).fit?.r ?? null};
  });
}
