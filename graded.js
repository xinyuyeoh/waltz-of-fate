// Layouts are starting points, never certificates. Validate the observations
// after changing the cast, orientation, published arrows or choreography.
(function(root){
  const I=root.WaltzInference,S=root.WaltzShort;
  const indices=n=>Array.from({length:n},(_,i)=>i);
  function check(p,cells,level,deadline){
    const full=I.prepare(p.size,p.dancers.map(t=>t.points),p.dancers.map(t=>t.split));
    if(full.error)return full;
    return I.verify({size:p.size,dots:p.dots,dancers:full.dancers,givens:cells.map(i=>[i,p.arrows[i]])},level,deadline);
  }
  function defaultPuzzle(){
    const layout=root.WaltzLevelLayouts.find(l=>l.size===5&&l.level==='intro'&&l.requiredCells.length===1);
    const p=S.transform(layout,0,false),result=check(p,p.requiredCells,'',Infinity);
    if(!result.puzzle)throw Error(result.error);
    return result.puzzle;
  }
  // Keep the six observations intact and improvise a legal ending. Backtrack
  // at blocked crossings, repeated edges and unsafe third-step splits.
  function ending(p,team,rules){
    const t=I.observed(team),edge=(a,b)=>[String(a),String(b)].sort().join('/');
    const used=new Set(t.moves.map((_,i)=>edge(t.points[i],t.points[i+1])));
    let budget=65;
    function extend(){
      if(t.moves.length===I.minSteps)return true;
      const from=t.points.at(-1);
      for(const d of S.shuffle(indices(4))){
        const to=from.map((v,j)=>v+rules.deltas[d][j]),key=edge(from,to);
        if(to.some(v=>v<0||v>=p.size)||used.has(key)||I.pacingError([...t.points,to]))continue;
        t.points.push(to);t.moves.push(d);used.add(key);
        const split=t.moves.length%3===0;
        for(const axis of split?S.shuffle(indices(4)):[null]){
          if(--budget<0)return false;
          if(split){
            if(rules.splitFeet(to,axis).some(pt=>pt.some(v=>v<0||v>=p.size)))continue;
            t.split.push(axis);
          }
          if(!rules.submissionTrace(p,t).failure&&extend())return true;
          if(split)t.split.pop();
          if(budget<0)return false;
        }
        used.delete(key);t.moves.pop();t.points.pop();
      }
      return false;
    }
    return extend()?t:team;
  }
  function vary(p){
    const rules=createWaltzRules(p.size);
    S.shuffle(p.dancers);
    const original=p.dancers.slice();
    p.dancers=p.dancers.map(t=>ending(p,t,rules));
    S.varyStarts(p);
    if(new Set(p.dancers.map(t=>String(t.points))).size!==I.maxTeams||
       I.prepare(p.size,p.dancers.map(t=>t.points),p.dancers.map(t=>t.split)).error)p.dancers=original;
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
      const score=(!difficulty&&l.level==='free'?25:0)+(difficulty&&l.level!==difficulty?50:0)+(exact?0:5)+Math.abs(p.requiredCells.length-clueCount)+(key(p.dots)===previous?100:0);
      options.push({p,base,score,level:l.level,required:p.requiredCells});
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
    for(let pass=0;pass<(clueCount>1?4:1);pass++){
      for(const {p,base,must} of possible){
        if(Date.now()>=deadline)break;
        const cells=[...new Set([...must,...S.shuffle(base.slice()),...S.shuffle(all.slice())])].slice(0,clueCount);
        const candidate={...p,dancers:p.dancers.map(t=>({...t}))};
        vary(candidate);
        const result=check(candidate,cells,difficulty,deadline);
        if(result.puzzle)return result;
      }
    }
    const failure={error:'本次未找到符合当前公开数量和难度、仅凭前 6 步就能唯一解出的题。当前题目已保留。',retry:true};
    // Never change the requested settings silently. Offer a verified alternative.
    const until=Date.now()+3500;
    const alternatives=options.filter(o=>(!difficulty||o.level===difficulty)&&o.required.length&&
      o.required.includes(center)&&o.required.length!==clueCount).sort((a,b)=>Math.abs(a.required.length-clueCount)-Math.abs(b.required.length-clueCount));
    for(const {p,required} of alternatives){
      if(Date.now()>=until)break;
      const result=check(p,required,difficulty,until);
      if(result.puzzle){
        failure.alternative=result.puzzle;
        failure.error+=' 同尺寸、同难度设置下，已验证一题公开 '+required.length+' 格的备选题。';
        break;
      }
    }
    return failure;
  }
  root.WaltzGraded={generate,defaultPuzzle};
})(globalThis);
