const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','graded','proof-engine','move-notes'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,D=WaltzDifficulty;
const config=p=>({size:p.size,routes:p.dancers.map(t=>t.points),initialDots:p.dots,observedSplits:p.dancers.map(t=>t.split),givens:p.givens,difficulty:p.difficulty});
function audit(p){
  assert.equal(p.dancers.length,20);
  const r=createWaltzRules(p.size),prefix=I.observations(p);
  for(const t of p.dancers){
    assert.equal(t.moves.length,15);
    assert.equal(t.split.length,5);
    assert.equal(r.submissionTrace(p,t).failure,null);
    const edges=t.moves.map((_,i)=>t.points.slice(i,i+2).map(String).sort().join('/'));
    assert.equal(new Set(edges).size,15);
    const notes=WaltzMoveNotes.describe(p,t);
    assert.deepEqual(notes.map(a=>a.step),[1,2,3,3,4,5,6,6]);
    assert.deepEqual(notes,WaltzMoveNotes.describe(p,I.observed(t)));
  }
  assert.deepEqual(D.certify(prefix,p.grade),p.arrows);
  assert.ok(Math.max(...D.lastUsed(p.grade).values())<=6);
  const c=config(prefix),v=I.validate(c.size,c.routes,c.initialDots,Date.now()+10000,c.observedSplits,c.givens);
  assert.deepEqual(v.arrows,p.arrows,v.error);
}
const original=I.defaultPuzzle();audit(original);
assert.ok(I.createRound({teamCount:10}).error);
const short=config(structuredClone(original));short.routes[0].pop();
assert.equal(I.build(short).code,'length');
for(const size of [5,6,7])for(const difficulty of ['intro','easy','medium','hard'])for(const clueCount of [0,1]){
  const result=I.createRound({size,difficulty,clueCount});
  assert.ok(result.puzzle,[size,difficulty,clueCount,result.error].join(' '));
  assert.equal(result.puzzle.grade.level,difficulty);
  assert.equal(result.puzzle.givens.length,clueCount);
  audit(result.puzzle);
}
const r=createWaltzRules(5);
let longer=false,unsafe=false;
for(const t of original.dancers){
  for(const [dx,dy] of r.deltas){
    const [x,y]=t.points.at(-1),p=[x+dx,y+dy];
    if(p.some(v=>v<0||v>=5))continue;
    const c=config(structuredClone(original));c.routes[t.id-1].push(p);
    const result=I.build(c);
    if(result.puzzle){assert.equal(result.puzzle.dancers[t.id-1].moves.length,16);longer=true;}
    if(result.code==='performance'&&result.step===16)unsafe=true;
  }
}
// Two boards differing at A1 both fit all prefixes of this fixture. A later
// collision distinguishes them, but it must never rescue an ambiguous puzzle.
const other={...original,arrows:original.arrows.slice()};
other.arrows[0]=0;
const safe=original.dancers.filter(t=>!r.submissionTrace(other,I.observed(t)).failure);
assert.ok(safe.some(t=>r.submissionTrace(other,t).failure?.step>6));
const ambiguous={...original,dancers:original.dancers.map(t=>safe.includes(t)?t:safe[0])};
assert.equal(I.build(config(ambiguous)).code,'multiple');
assert.ok(longer&&unsafe,JSON.stringify({longer,unsafe}));
console.log('Default, 24 graded rounds, independent six-step solutions, full replay and length boundaries passed.');
