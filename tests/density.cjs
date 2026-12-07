const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
for(const f of ['rules','early','short-routes','propagation','generator','difficulty','level-layouts','dot-search','graded','proof-engine'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),{filename:f+'.js'});
const I=WaltzInference,G=WaltzGraded,D=WaltzDots;
function replay(p,dots){
  const r=createWaltzRules(p.size);
  return p.dancers.every(t=>{
    const points=I.withEntry(p.size,t.points.slice(1),dots);
    const d=r.deltas.findIndex(v=>v.every((x,i)=>points[0][i]+x===points[1][i]));
    const trace=r.soloTrace({dots,arrows:p.arrows},{...t,points,moves:[d,...t.moves.slice(1)],exitDir:undefined});
    if(trace.error)return false;
    const last=trace.steps.at(-1);
    return r.ports(points.at(-1),new Set((last.split??last.land).dots)).length>0;
  });
}
function metrics(p){
  const s=G.planner(p).single(p.givens.map(([i])=>i)),c=p.grade.counts;
  return [s.early.direct.length,s.rounds.size,-c[3],-c[2]-c[3]];
}
function audit(p){
  const d=p.density;
  assert.ok(d.rounds>0&&p.dots.length>=d.start);
  assert.equal(d.complete,d.unknown===0);
  assert.equal(d.blocked+d.difficulty+d.unknown,(p.size+1)**2-p.dots.length);
  let blocked=0;
  for(let i=0;i<(p.size+1)**2;i++){
    if(p.dots.includes(i))continue;
    const dots=[...p.dots,i],q=D.safe(p,dots);
    assert.equal(!!q,replay(p,dots),'physical replay disagrees at '+i);
    if(!q){blocked++;continue;}
    const next=I.verify(q,p.difficulty,Date.now()+5000).puzzle;
    if(next&&d.complete){
      const before=metrics(p);
      assert.ok(metrics(next).some((x,j)=>x<before[j]),'missed a legal addition at '+i);
    }
  }
  assert.equal(d.blocked,blocked);
  assert.ok(replay(p,p.dots));
  console.log(p.size,p.difficulty,p.dots.length,d);
}
for(const [size,clueCount,difficulty] of [[5,6,'medium'],[6,13,'intro'],[7,20,'medium']]){
  const result=I.createRound({size,clueCount,difficulty,maxSteps:12});
  assert.ok(result.puzzle,result.error);
  const p=result.puzzle;
  assert.equal(p.grade.level,difficulty);assert.equal(p.givens.length,clueCount);
  assert.ok(G.opening(p).direct.length>=2);
  audit(p);
  // A second full pass must leave an already saturated floor unchanged.
  if(p.density.complete)assert.deepEqual(D.finish(p).dots,p.dots);
}
