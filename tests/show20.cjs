const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','graded','proof-engine','move-notes'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,D=WaltzDifficulty;
const config=p=>({size:p.size,routes:p.dancers.map(t=>t.points),initialDots:p.dots,observedSplits:p.dancers.map(t=>t.split),givens:p.givens,difficulty:p.difficulty});
function audit(p){
  assert.equal(p.dancers.length,20);
  const cells=Array.from({length:p.size**2},()=>new Set());
  for(const t of p.dancers){
    const feet=t.split.flatMap((axis,i)=>createWaltzRules(p.size).splitFeet(t.points[3*i+3],axis));
    for(const [x,y] of [...t.points,...feet])cells[x+p.size*y].add(t.id);
  }
  assert.ok(cells.every(c=>c.size>=1&&c.size<=5));
  const r=createWaltzRules(p.size),prefix=I.observations(p);
  for(const t of p.dancers){
    assert.ok(t.moves.length>=5&&t.moves.length<=10);
    assert.equal(t.split.length,Math.floor(t.moves.length/3));
    assert.equal(r.submissionTrace(p,t).failure,null);
    const edges=t.moves.map((_,i)=>t.points.slice(i,i+2).map(String).sort().join('/'));
    assert.equal(new Set(edges).size,t.moves.length);
    const notes=WaltzMoveNotes.describe(p,t);
    assert.deepEqual(notes.map(a=>a.step),[1,2,3,3,4,5,6,6].filter(i=>i<=t.moves.length));
    assert.deepEqual(notes,WaltzMoveNotes.describe(p,I.observed(t)));
  }
  assert.deepEqual(D.certify(prefix,p.grade),p.arrows);
  assert.ok(Math.max(...D.lastUsed(p.grade).values())<=6);
  const c=config(prefix),v=I.validate(c.size,c.routes,c.initialDots,Date.now()+10000,c.observedSplits,c.givens);
  assert.deepEqual(v.arrows,p.arrows,v.error);
}
const original=I.defaultPuzzle();audit(original);
assert.ok(I.createRound({teamCount:10}).error);
const short=config(structuredClone(original));short.routes[0].length=5;
assert.equal(I.build(short).code,'length');
for(const size of [5,6,7])for(const difficulty of ['intro','easy','medium','hard'])for(const clueCount of [0,1]){
  const result=I.createRound({size,difficulty,clueCount});
  if(!result.puzzle){
    assert.equal(size,5);assert.ok(['intro','easy'].includes(difficulty));
    assert.ok(result.alternative,result.error);
    assert.equal(result.alternative.grade.level,difficulty);
    assert.notEqual(result.alternative.givens.length,clueCount);
    audit(result.alternative);
    console.log('Verified optional alternative',size,difficulty,clueCount,'->',result.alternative.givens.length);
    continue;
  }
  assert.equal(result.puzzle.grade.level,difficulty);
  assert.equal(result.puzzle.givens.length,clueCount);
  audit(result.puzzle);
  const s=WaltzShort.spread(result.puzzle);
  assert.ok(s.peak<=5);
  assert.equal(new Set(result.puzzle.dancers.map(t=>[t.points.join('/'),t.points.slice().reverse().join('/')].sort()[0])).size,20);
  console.log(size,difficulty,clueCount,I.travel(result.puzzle.dancers).max,s.peak,s.steps);
}
// A repeated visit counts once. A split alone can put a sixth team over the cap.
const sample=Array.from({length:5},(_,i)=>({id:i+1,points:[[0,1],[0,1]],split:[]}));
assert.equal(I.traffic(5,sample).peak,5);
sample.push({id:6,points:[[2,2],[2,1],[1,2],[1,1]],split:[0]});
assert.equal(I.traffic(5,sample).code,'crowded');
const crowded=config(structuredClone(original));
for(let i=1;i<6;i++){crowded.routes[i]=crowded.routes[0];crowded.observedSplits[i]=crowded.observedSplits[0];}
assert.equal(I.build(crowded).code,'crowded');
const layout=WaltzLevelLayouts.find(l=>l.size===16&&l.routes.some(t=>t[1].length===10));
const full=WaltzShort.transform(layout,0,false);
full.givens=full.requiredCells.map(i=>[i,full.arrows[i]]);
assert.ok(I.build(config(full)).puzzle);
const over=config(structuredClone(full)),route=over.routes.find(t=>t.length===11);
route.push(route.at(-2));
assert.equal(I.build(over).code,'length');
// Removing a public arrow never triggered in the first six steps cannot
// be rescued by a later collision, even on a legal complete performance.
const r=createWaltzRules(full.size),prefix=I.observations(full);
const triggered=new Set(prefix.dancers.flatMap(t=>[...t.points.slice(1),
  ...t.split.flatMap((axis,i)=>r.splitFeet(t.points[3*i+3],axis))]).map(([x,y])=>x+y*full.size));
const hidden=full.givens.find(([i])=>!triggered.has(i));
assert.ok(hidden);
const ambiguous=config(full);ambiguous.givens=full.givens.filter(([i])=>i!==hidden[0]);
assert.equal(I.validate(full.size,ambiguous.routes,full.dots,Date.now()+3000,ambiguous.observedSplits,ambiguous.givens).code,'coverage');
console.log('Passed physical replay, team cap, length boundaries and independent prefix uniqueness checks.');
