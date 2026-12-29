function mean(values) {
  return values.reduce((sum,value)=>sum+value,0)/values.length;
}

export function describe(values) {
  if (!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const middle=Math.floor(sorted.length/2);
  const average=mean(sorted);
  return {
    mean:average,
    median:sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2,
    sd:sorted.length>1?Math.sqrt(sorted.reduce((sum,value)=>sum+(value-average)**2,0)/(sorted.length-1)):null,
  };
}

function ranks(values) {
  const sorted=values.map((value,index)=>({value,index})).sort((a,b)=>a.value-b.value);
  const result=Array(values.length);
  for (let start=0;start<sorted.length;) {
    let end=start+1;
    while (end<sorted.length && sorted[end].value===sorted[start].value) end++;
    for (let i=start;i<end;i++) result[sorted[i].index]=(start+end+1)/2;
    start=end;
  }
  return result;
}

function fit(xs,ys) {
  const x=mean(xs), y=mean(ys);
  let sxx=0, syy=0, sxy=0;
  for (let i=0;i<xs.length;i++) {
    const dx=xs[i]-x, dy=ys[i]-y;
    sxx+=dx*dx;
    syy+=dy*dy;
    sxy+=dx*dy;
  }
  if (!sxx || !syy) return null;
  const r=Math.max(-1,Math.min(1,sxy/Math.sqrt(sxx*syy)));
  const slope=sxy/sxx;
  return {r,slope,intercept:y-slope*x,r2:r*r};
}

export function analyze(pairs) {
  const xs=pairs.map(row=>row.x), ys=pairs.map(row=>row.y);
  const linear=pairs.length>=3?fit(xs,ys):null;
  return {linear,spearman:linear?fit(ranks(xs),ranks(ys))?.r ?? null:null,x:describe(xs),y:describe(ys)};
}
