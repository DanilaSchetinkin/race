export function createScoreTotals() {
  const run = [0,0,0], lap = [0,0,0];
  return {
    reset() { run.fill(0); lap.fill(0); },
    newLap() { lap.fill(0); },
    add(result, factor) {
      const parts = [result.anglePoints, result.transitionPoints, result.clipPoints];
      for (let i=0; i<3; i++) {
        const value = parts[i]*factor;
        run[i] += value;
        lap[i] += value;
      }
    },
    display(score, lapOnly=false) {
      const parts = lapOnly ? lap : run;
      // Distribute fractional carry by largest remainder, keeping the actual HUD total.
      const values = parts.map(Math.floor);
      const left = Math.floor(score) - values.reduce((a,b)=>a+b,0);
      const order = [0,1,2].sort((a,b)=>(parts[b]-values[b])-(parts[a]-values[a]));
      for (let i=0; i<left; i++) values[order[i%3]]++;
      if (left<0) values[values.indexOf(Math.max(...values))] += left;
      return values;
    }
  };
}
