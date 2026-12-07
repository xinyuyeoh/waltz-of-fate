const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','dot-search','graded','proof-engine'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,G=WaltzGraded,D=WaltzDifficulty;
const test=G.distribution(7,[0,1,7,8,16,24,27,42,48],16);
assert.deepEqual(test.regions,[6,1,1,1]);
assert.equal(test.limit,4);assert.equal(test.peak,5);
assert.equal(test.adjacent,4);assert.equal(test.largest,4);assert.ok(test.excess>0);
assert.equal(G.distribution(7,[6,7]).adjacent,0);
assert.equal(G.distribution(7,[6,7]).largest,1);
assert.equal(G.distribution(6,[0,3,18,21]).excess,0);
assert.equal(G.distribution(5,[]).largest,0);
for(const centerDir of [undefined,2]){
  const result=I.createRound({size:7,clueCount:16,maxSteps:15,difficulty:'intro',centerDir,disperse:true});
  assert.ok(result.puzzle,result.error);
  const p=result.puzzle,d=G.distribution(7,p.givens.map(([i])=>i));
  console.log({centerDir,dots:p.dots.length,opening:G.opening(p).direct.length,d});
  assert.equal(p.givens.length,16);
  assert.ok(d.regions.every(n=>n>=3&&n<=5));
  assert.ok(d.peak<=4&&d.largest<=4);
  assert.ok(p.dots.length>=45);
  if(centerDir!==undefined)assert.equal(new Map(p.givens).get(24),centerDir);
  assert.ok(G.opening(p).direct.length>=2);
  assert.equal(p.grade.path.length,33);assert.ok(p.grade.path.every(s=>s.depth===1));
  assert.deepEqual(D.certify(I.observations(p),p.grade),p.arrows);
  assert.deepEqual(I.verify(p,'intro').puzzle.arrows,p.arrows);
}
