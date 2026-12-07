const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','dot-search','graded','proof-engine'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,D=WaltzDifficulty,G=WaltzGraded;
let avoid;
for(const centerDir of [undefined,2]){
  const result=I.createRound({size:7,clueCount:16,maxSteps:15,difficulty:'intro',centerDir,avoid});
  assert.ok(result.puzzle,result.error);
  const p=result.puzzle,opening=G.opening(p),load=I.traffic(7,p.dancers);
  console.log({centerDir,dots:p.dots.length,opening:opening.direct.length,steps:I.travel(p.dancers),density:p.density});
  assert.ok(p.dots.length>=(centerDir===undefined?49:48));
  assert.equal(p.givens.length,16);
  if(centerDir!==undefined)assert.equal(new Map(p.givens).get(24),centerDir);
  assert.equal(p.dancers.length,20);
  assert.equal(new Set(p.dancers.map(t=>t.points.slice(1).join('/'))).size,20);
  assert.ok(load.cells.every(c=>c.size>=1&&c.size<=5));
  assert.ok(opening.direct.length>=2);
  assert.equal(p.grade.path.length,33);
  assert.ok(p.grade.path.every(s=>s.depth===1));
  assert.ok(Math.max(...D.lastUsed(p.grade).values())<=5);
  assert.deepEqual(D.certify(I.observations(p),p.grade),p.arrows);
  assert.deepEqual(I.verify(p,'intro').puzzle.arrows,p.arrows);
  assert.ok(p.dancers.every(t=>t.moves.length>=5&&t.moves.length<=15));
  avoid=p.dots;
}
