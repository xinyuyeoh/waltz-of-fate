// Layouts are starting points, never certificates. Validate the observations
// after changing the cast, orientation, published arrows or choreography.
(function(root){
  const I=root.WaltzInference,S=root.WaltzShort;
  const indices=n=>Array.from({length:n},(_,i)=>i);
  function check(p,cells,level,deadline){
    const signature=t=>[t.points.join('/'),t.points.slice().reverse().join('/')].sort()[0];
    if(new Set(p.dancers.map(signature)).size!==I.maxTeams)return {error:'有舞队路线完全重合。'};
    const full=I.prepare(p.size,p.dancers.map(t=>t.points),p.dancers.map(t=>t.split));
    if(full.error)return full;
    return I.verify({size:p.size,dots:p.dots,dancers:full.dancers,givens:cells.map(i=>[i,p.arrows[i]])},level,deadline);
  }
  function defaultPuzzle(){
    const options=root.WaltzLevelLayouts.filter(l=>l.size===5&&l.requiredCells.length===1);
    const layout=options.find(l=>l.level==='intro')??options.find(l=>l.level==='medium')??options[0];
    const p=S.transform(layout,0,false),result=check(p,p.requiredCells,'',Infinity);
    if(!result.puzzle)throw Error(result.error);
    return result.puzzle;
  }
  // Always retain a certified fallback. Changing even one unused early
  // move can change the difficulty, so regrade each improved choreography.
  function improve(p,deadline){
    let best=p,score=S.spread(p).score;
    for(const limits of [null,p.grade&&root.WaltzDifficulty.lastUsed(p.grade)]){
      if(Date.now()>=deadline)break;
      const next=S.diversify(best,limits,deadline);
      if(S.spread(next).score>=score)continue;
      const result=check(next,p.givens.map(([i])=>i),p.difficulty,deadline);
      if(!result.puzzle)continue;
      const cost=S.spread(result.puzzle).score;
      if(cost<score){best=result.puzzle;score=cost;}
    }
    return best;
  }
  function generate({size,centerDir,clueCount,avoid,difficulty,retry}){
    const center=I.centerIndex(size),all=indices(size*size),layouts=root.WaltzLevelLayouts.filter(l=>l.size===size);
    if(!layouts.length)return {error:'暂未找到这个尺寸的自动编排，可手动编排并校验。原题已保留。'};
    const key=a=>a.slice().sort((a,b)=>a-b).join(','),previous=key(avoid??[]);
    const options=[];
    for(const l of layouts)for(let k=0;k<8;k++){
      const p=S.transform(l,k%4,k>=4);
      if(clueCount&&centerDir!==undefined&&p.arrows[center]!==centerDir)continue;
      const base=[...new Set([center,...p.requiredCells])];
      const exact=p.requiredCells.length===clueCount&&(!clueCount||base.length===clueCount);
      const score=(l.balanced?-1:0)+(!difficulty&&l.level==='free'?25:0)+(difficulty&&l.level!==difficulty?50:0)+(exact?0:5)+Math.abs(p.requiredCells.length-clueCount)+(key(p.dots)===previous?100:0);
      options.push({p,base,score,layout:l,level:l.level,required:p.requiredCells});
    }
    S.shuffle(options).sort((a,b)=>a.score-b.score);
    const deadline=Date.now()+(retry?14000:6500);
    // A board with cells never triggered in the prefix needs those cells given.
    // Exclude such candidates before expensive grading.
    for(const o of options){
      const {p}=o,seen=new Set(),r=createWaltzRules(size);
      for(const t of p.dancers.map(I.observed)){
        for(const [x,y] of t.points.slice(1))seen.add(x+y*size);
        t.split.forEach((axis,j)=>r.splitFeet(t.points[3*j+3],axis).forEach(([x,y])=>seen.add(x+y*size)));
      }
      o.must=[...new Set([...(clueCount?[center]:[]),...all.filter(i=>!seen.has(i))])];
    }
    const possible=options.filter(o=>o.must.length<=clueCount);
    const tried=new Set(),qualified=[];
    let compareUntil=deadline;
    for(let pass=0;pass<(clueCount>1?4:1);pass++){
      for(const {p,base,must,layout} of possible){
        if(Date.now()>=compareUntil||qualified.length>=7)break;
        // Sample different choreographies before comparing rotated copies.
        if(qualified.length&&tried.has(layout))continue;
        const cells=[...new Set([...must,...S.shuffle(base.slice()),...S.shuffle(all.slice())])].slice(0,clueCount);
        const candidate={...p,dancers:p.dancers.map(t=>({...t}))};
        S.shuffle(candidate.dancers);
        const result=check(candidate,cells,difficulty,compareUntil);
        if(result.puzzle){
          if(!qualified.length)compareUntil=Math.min(deadline,Date.now()+1200);
          tried.add(layout);qualified.push(result.puzzle);
        }
      }
    }
    if(qualified.length){
      const rank=(a,b)=>S.spread(a).score-S.spread(b).score;
      const until=Date.now()+1800;
      const finalists=qualified.sort(rank).slice(0,4).map(p=>improve(p,until));
      return {puzzle:finalists.sort(rank)[0]};
    }
    const failure={error:'本次未找到同时满足当前设置、每格最多 5 组和前 6 步唯一解的题。当前题目已保留。',retry:true};
    // Never change the requested settings silently. Offer a verified alternative.
    const until=Date.now()+3500;
    const alternatives=options.filter(o=>(!difficulty||o.level===difficulty)&&o.required.length&&
      o.required.includes(center)&&o.required.length!==clueCount).sort((a,b)=>Math.abs(a.required.length-clueCount)-Math.abs(b.required.length-clueCount));
    for(const {p,required} of alternatives){
      if(Date.now()>=until)break;
      const result=check(p,required,difficulty,until);
      if(result.puzzle){
        failure.alternative=improve(result.puzzle,Date.now()+800);
        failure.error+=' 同尺寸、同难度设置下，已验证一题公开 '+required.length+' 格的备选题。';
        break;
      }
    }
    return failure;
  }
  root.WaltzGraded={generate,defaultPuzzle};
})(globalThis);
