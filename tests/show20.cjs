const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','dot-search','graded','proof-engine','move-notes'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,D=WaltzDifficulty;
const config=p=>({size:p.size,maxSteps:p.maxSteps,routes:p.dancers.map(t=>t.points),initialDots:p.dots,observedSplits:p.dancers.map(t=>t.split),givens:p.givens,difficulty:p.difficulty});
function audit(p){
  assert.equal(p.dancers.length,20);
  const cells=Array.from({length:p.size**2},()=>new Set());
  for(const t of p.dancers){
    const feet=t.split.flatMap((axis,i)=>createWaltzRules(p.size).splitFeet(t.points[3*i+3],axis));
    for(const [x,y] of [...t.points.slice(1),...feet])cells[x+p.size*y].add(t.id);
  }
  assert.ok(cells.every(c=>c.size>=1&&c.size<=5));
  const r=createWaltzRules(p.size),prefix=I.observations(p);
  const early=WaltzGraded.opening(p);
  const two=p.dancers.map(t=>({id:t.id,points:t.points.slice(0,3),moves:t.moves.slice(0,2),split:[]}));
  assert.deepEqual(D.openingTests({...p,dancers:two})(p.givens),early);
  const known=new Set(p.givens.map(([i])=>i));
  for(const step of p.grade?.path??[]){
    assert.ok((step.parents??[]).every(i=>known.has(i)));
    known.add(step.cell);
  }
  for(const s of early.direct){
    assert.ok(!new Map(p.givens).has(s.cell));
    assert.equal(s.dir,p.arrows[s.cell]);
    for(const {dir,tree} of s.rejected){
      const arrows=Array(p.size**2).fill(-1);
      for(const [i,d] of p.givens)arrows[i]=d;
      arrows[s.cell]=dir;
      const hit=r.submissionTrace({dots:p.dots,arrows},two[tree.team-1]).failure;
      assert.ok(hit&&['blocked','sweep'].includes(hit.type));
      assert.equal(hit.step,tree.step);
      assert.ok(hit.step<=2);
    }
  }
  if(p.grade)assert.deepEqual(p.grade.path.slice(0,early.direct.length).map(s=>s.cell),early.direct.map(s=>s.cell));
  for(const t of p.dancers){
    assert.ok(t.moves.length>=5&&t.moves.length<=p.maxSteps);
    assert.equal(t.split.length,Math.floor(t.moves.length/3));
    const trace=r.submissionTrace(p,t),last=trace.steps.at(-1);
    assert.equal(trace.failure,null);
    assert.ok(r.isEntry(t.points));
    assert.equal(I.observed(t).exitDir,undefined);
    assert.equal(I.observed(t).moves.length,5);
    const [x,y]=t.points[1],d=p.arrows[x+y*p.size];
    assert.deepEqual(new Set(trace.steps[0].land.dots),r.shift(new Set(p.dots),d));
    assert.ok(r.ports(t.points.at(-1),new Set(last.exit.dots)).includes(t.exitDir));
    assert.deepEqual(last.exit.dots,(last.split??last.land).dots);
    assert.deepEqual(last.exit.motions,[]);
    const edges=t.moves.map((_,i)=>t.points.slice(i,i+2).map(String).sort().join('/'));
    assert.equal(new Set(edges).size,t.moves.length);
    const notes=WaltzMoveNotes.describe(p,t);
    assert.deepEqual(notes.map(a=>a.step),[1,2,3,3,4,5].filter(i=>i<=t.moves.length));
    assert.deepEqual(notes,WaltzMoveNotes.describe(p,I.observed(t)));
  }
  if(p.grade)assert.deepEqual(D.certify(prefix,p.grade),p.arrows);
  if(p.grade)assert.ok(Math.max(...D.lastUsed(p.grade).values())<=5);
  const c=config(prefix),v=I.validatePrefix(c.size,c.routes,c.initialDots,Date.now()+10000,c.observedSplits,c.givens);
  assert.deepEqual(v.arrows,p.arrows,v.error);
}
const original=I.defaultPuzzle();audit(original);
assert.deepEqual(WaltzGraded.opening(original).teams,[1,2]);
assert.equal(WaltzGraded.opening(original).one,0);
assert.equal(WaltzGraded.opening(original).direct.length,2);
assert.deepEqual(new Set(original.grade.path[2].parents),new Set([22,23]));
assert.equal(WaltzGraded.planner(original).unlocked([7]),5);
const ungraded=I.explain(original);
assert.deepEqual(ungraded.path.slice(0,2).map(s=>s.openingRound),[1,1]);
assert.ok(I.createRound({teamCount:10}).error);
const short=config(structuredClone(original));short.routes[0].length=5;
assert.equal(I.build(short).code,'length');
assert.ok(I.createRound({maxSteps:4}).error);
const wrong=config(structuredClone(original));wrong.routes[0][0]=wrong.routes[0][1];
assert.match(I.build(wrong).error,/盘外/);
const badEnd=config(structuredClone(original));badEnd.routes[0][5]=[2,2];
assert.match(I.build(badEnd).error,/边缘/);
for(const [size,clueCount,difficulty,maxSteps] of [[5,8,'intro',5],[5,2,'easy',10],[6,9,'medium',12],[5,0,'hard',5]]){
  const result=I.createRound({size,clueCount,difficulty,maxSteps});
  assert.ok(result.puzzle,result.error);
  assert.equal(result.puzzle.grade.level,difficulty);
  assert.equal(result.puzzle.givens.length,clueCount);
  assert.equal(result.puzzle.maxSteps,maxSteps);
  audit(result.puzzle);
  console.log(size,difficulty,clueCount,I.travel(result.puzzle.dancers).max,result.puzzle.dots.length);
}
const before=JSON.stringify(original);
const auto=I.reduceDots({puzzle:original,count:14});
assert.ok(auto.puzzle,auto.error);
assert.equal(auto.puzzle.dots.length,14);
assert.ok(auto.puzzle.dots.every(i=>original.dots.includes(i)));
const reduced=I.reduceDots({puzzle:original,count:14,remove:[21]});
assert.ok(reduced.puzzle,reduced.error);
assert.deepEqual(reduced.puzzle.arrows,original.arrows);
assert.deepEqual(reduced.puzzle.givens,original.givens);
assert.deepEqual(reduced.puzzle.dots,original.dots.filter(i=>i!==21));
assert.ok(I.reduceDots({puzzle:original,count:15}).error);
assert.equal(JSON.stringify(original),before);
// A repeated visit counts once. A split alone can put a sixth team over the cap.
const sample=Array.from({length:5},(_,i)=>({id:i+1,points:[[0,1],[0,1]],split:[]}));
assert.equal(I.traffic(5,sample).peak,5);
sample.push({id:6,points:[[2,2],[2,1],[1,2],[1,1]],split:[0]});
assert.equal(I.traffic(5,sample).code,'crowded');
const crowded=config(structuredClone(original));
for(let i=1;i<6;i++){crowded.routes[i]=crowded.routes[0];crowded.observedSplits[i]=crowded.observedSplits[0];}
assert.equal(I.build(crowded).code,'crowded');
console.log('Passed physical replay, team cap, entry, exit, dot reduction and independent prefix uniqueness checks.');
// Same arrows, dots and dances. Changing the sole public cell removes
// every triple assumption on this fixture without revealing an extra cell.
const center=I.centerIndex(original.size);
const old=I.verify({...original,givens:[[center,original.arrows[center]]]},'hard',Date.now()+5000).puzzle;
assert.ok(old.grade.counts[3]>0);
const optimized=WaltzGraded.optimize({...old,difficulty:''},undefined,Date.now()+5500);
assert.equal(optimized.givens.length,1);
assert.equal(optimized.grade.counts[3],0);
assert.deepEqual(optimized.arrows,old.arrows);
assert.deepEqual(optimized.dots,old.dots);
assert.deepEqual(optimized.dancers,old.dancers);
audit(optimized);
const locked=WaltzGraded.optimize(old,center,Date.now()+1000);
assert.deepEqual(locked.givens,old.givens);
const pinned=I.createRound({size:5,clueCount:2,centerDir:1,maxSteps:5}).puzzle;
assert.equal(new Map(pinned.givens).get(center),1);
assert.equal(pinned.givens.length,2);
const plan=WaltzGraded.planner(optimized);
assert.equal(plan.readilyRecovered(optimized.givens.map(([i])=>i)),0);
console.log('Same-board clue optimization, fixed center and public count passed.');
