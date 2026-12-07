// Layouts are starting points, never certificates. Validate the observations
// after changing the cast, orientation, published arrows or choreography.
(function(root){
  const I=root.WaltzInference,S=root.WaltzShort;
  const indices=n=>Array.from({length:n},(_,i)=>i);
  function check(p,cells,level,deadline){
    const signature=t=>[t.points.slice(1).join('/'),t.points.slice(1).reverse().join('/')].sort()[0];
    if(new Set(p.dancers.map(signature)).size!==I.maxTeams)return {error:'有舞队路线完全重合。'};
    return I.verify({size:p.size,maxSteps:p.maxSteps,dots:p.dots,dancers:p.dancers,givens:cells.map(i=>[i,p.arrows[i]])},level,deadline);
  }
  function defaultPuzzle(){
    const options=root.WaltzLevelLayouts.filter(l=>l.size===5&&l.requiredCells.length===1);
    const layout=options.find(l=>l.level==='intro')??options.find(l=>l.level==='easy')??options.find(l=>l.level==='medium')??options[0];
    const p=S.transform(layout,0,false),result=check(p,p.requiredCells,'',Infinity);
    if(!result.puzzle)throw Error(result.error);
    return result.puzzle;
  }
  function improve(p,deadline){
    if(p.maxSteps===5)return p;
    const next=S.extend(p,deadline);
    return check(next,p.givens.map(([i])=>i),p.difficulty,deadline+1800).puzzle??p;
  }
  // Only a confirmed, complete proof can replace the original puzzle. The
  // fast single-assumption passes below merely order the swaps to try.
  function planner(p){
    const D=root.WaltzDifficulty,engine=D.engine({...p,givens:[]}),cache=new Map();
    function single(cells){
      const key=cells.slice().sort((a,b)=>a-b).join(',');
      if(cache.has(key))return cache.get(key);
      const board=engine.initial.slice(),rounds=new Map();
      for(const i of cells)board[i]=p.arrows[i];
      let wave=0,cost=0,opening=0;
      for(;;){
        const next=engine.deductions(board,1);
        if(!next.length)break;
        wave++;
        if(wave===1)opening=next.length;
        for(const s of next){
          board[s.cell]=s.dir;
          rounds.set(s.cell,wave);
          cost+=wave+D.evidence(s).steps;
        }
      }
      const result={rounds,opening,cost};
      if(cache.size>2500)cache.clear();
      cache.set(key,result);
      return result;
    }
    // If a different value survives with every other arrow known, this cell
    // must stay public. This also catches visited but insufficiently tested cells.
    const mandatory=new Map();
    function needed(i){
      if(!mandatory.has(i)){
        const board=p.arrows.slice();board[i]=-1;
        mandatory.set(i,!engine.deductions(board,1).some(s=>s.cell===i));
      }
      return mandatory.get(i);
    }
    function swaps(q,pinned,deadline){
      const cells=q.givens.map(([i])=>i),known=new Set(cells),out=[];
      const depth=new Map(q.grade?.path.map(s=>[s.cell,s.depth])??[]);
      const now=single(cells);
      const removable=[];
      for(const i of cells){
        if(Date.now()>=deadline)break;
        if(i===pinned||needed(i))continue;
        const rest=cells.filter(c=>c!==i),without=single(rest);
        removable.push({i,rest,without,round:without.rounds.get(i)??Infinity});
      }
      removable.sort((a,b)=>a.round-b.round||b.without.rounds.size-a.without.rounds.size);
      for(const {i,rest,without} of removable){
        for(const j of indices(p.arrows.length)){
          if(Date.now()>=deadline)return out;
          if(known.has(j))continue;
          const oldRound=without.rounds.get(i)??Infinity,newRound=without.rounds.get(j)??Infinity;
          if(newRound<oldRound&&now.rounds.has(j))continue;
          const next=[...rest,j],s=single(next);
          // A larger closure helps even when the selected grade requires some
          // nested assumptions. Prefer hiding a quickly recoverable old clue.
          const gain=s.rounds.size-now.rounds.size;
          const priority=gain*100+(depth.get(j)??1)*9+
            (s.rounds.has(i)?10:0)-(s.rounds.get(i)??10)+s.opening*2-s.cost/(4*p.arrows.length);
          out.push({cells:next,priority});
        }
      }
      return out;
    }
    function readilyRecovered(cells){
      let count=0;
      for(const i of cells){
        if(!needed(i)&&single(cells.filter(c=>c!==i)).rounds.has(i))count++;
      }
      return count;
    }
    return {single,needed,swaps,readilyRecovered};
  }
  const compare=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;};
  function burden(p,plan=planner(p)){
    const cells=p.givens.map(([i])=>i),s=plan.single(cells);
    const counts=p.grade?.counts;
    const evidence=p.grade?.path.reduce((sum,step)=>sum+root.WaltzDifficulty.evidence(step).steps,0)??Infinity;
    // With the grade fixed, minimize nested steps, then favor more usable
    // single-layer deductions and short proofs. Keep dense floors competitive.
    return [counts?0:1,counts?.[3]??0,counts?.[2]??0,-s.rounds.size,plan.readilyRecovered(cells),-p.dots.length,
      -s.opening,s.cost,evidence,S.spread(p).score];
  }
  function optimize(p,pinned,deadline){
    if(!p.givens.length||Date.now()>=deadline)return p;
    const plan=planner(p),seen=new Set(),key=c=>c.slice().sort((a,b)=>a-b).join(',');
    let best=p,score=burden(p,plan);
    seen.add(key(p.givens.map(([i])=>i)));
    while(Date.now()<deadline){
      const previous=best;
      const options=plan.swaps(best,pinned,Date.now()+Math.ceil((deadline-Date.now())*.36));
      options.sort((a,b)=>b.priority-a.priority);
      for(const {cells} of options){
        if(Date.now()>=deadline)break;
        const k=key(cells);if(seen.has(k))continue;seen.add(k);
        const candidate={...p,givens:cells.map(i=>[i,p.arrows[i]])};
        const until=Math.min(deadline,Date.now()+400);
        const grade=root.WaltzDifficulty.measure(I.observations(candidate),{target:p.difficulty,deadline:until});
        if(!grade.path||p.difficulty&&grade.level!==p.difficulty)continue;
        if(compare(burden({...candidate,grade},plan),score)>=0)continue;
        const next=I.verify(candidate,p.difficulty,deadline).puzzle;
        if(!next||!next.arrows.every((d,i)=>d===p.arrows[i]))continue;
        const rank=burden(next,plan);
        if(compare(rank,score)<0){best=next;score=rank;}
      }
      if(previous===best)break;
    }
    return best;
  }
  // Fill spare public slots by testing which reveal lets the most other
  // cells follow without nesting. Recompute after each reveal.
  function fill(p,base,count,deadline){
    const cells=[...new Set(base)].slice(0,count);
    if(cells.length===count)return cells;
    const plan=planner(p),all=indices(p.size**2);
    while(cells.length<count){
      const available=S.shuffle(all.filter(i=>!cells.includes(i)));
      if(Date.now()>=deadline)return cells.concat(available.slice(0,count-cells.length));
      const before=plan.single(cells);
      let pick=available[0],best=-Infinity;
      for(const i of available){
        if(Date.now()>=deadline)break;
        const after=plan.single([...cells,i]);
        const score=after.rounds.size*100+(before.rounds.get(i)??p.size**2)+after.opening*2-after.cost/(4*p.size**2);
        if(score>best){best=score;pick=i;}
      }
      cells.push(pick);
    }
    return cells;
  }
  function generate({size,maxSteps,centerDir,pinCenter,clueCount,avoid,difficulty,retry}){
    const fixed=clueCount&&(pinCenter||centerDir!==undefined)?[I.centerIndex(size)]:[];

    const center=I.centerIndex(size),all=indices(size*size),layouts=root.WaltzLevelLayouts.filter(l=>l.size===size&&l.routes.every(t=>t[1].length<=maxSteps));
    if(!layouts.length){
      const min=Math.min(...root.WaltzLevelLayouts.filter(l=>l.size===size).map(l=>Math.max(...l.routes.map(t=>t[1].length))));
      return {error:'暂未找到符合盘面尺寸和步数上限的自动编排。'+(Number.isFinite(min)?'当前该尺寸的候选编排至少需要 '+min+' 步。':'')+'也可手动编排并校验。原题已保留。'};
    }
    const key=a=>a.slice().sort((a,b)=>a-b).join(','),previous=key(avoid??[]);
    const options=[];
    for(const l of layouts)for(let k=0;k<8;k++){
      const p=S.transform(l,k%4,k>=4);p.maxSteps=maxSteps;
      if(clueCount&&centerDir!==undefined&&p.arrows[center]!==centerDir)continue;
      const base=[...new Set([...fixed,...p.requiredCells])];
      const exact=p.requiredCells.length===clueCount&&(!clueCount||base.length===clueCount);
      const score=(l.balanced?-1:0)+(!difficulty&&l.level==='free'?25:0)+(difficulty&&l.level!==difficulty?50:0)+(exact?0:5)+Math.abs(p.requiredCells.length-clueCount)+(key(p.dots)===previous?100:0);
      options.push({p,base,score,layout:l,level:l.level,required:p.requiredCells});
    }
    S.shuffle(options).sort((a,b)=>a.score-b.score||b.p.dots.length-a.p.dots.length);
    const deadline=Date.now()+(retry?14000:6500);
    // A board with cells never triggered in the prefix needs those cells given.
    // Exclude such candidates before expensive grading.
    for(const o of options){
      const {p}=o,seen=new Set(),r=createWaltzRules(size);
      for(const t of p.dancers.map(I.observed)){
        for(const [x,y] of t.points.slice(1))seen.add(x+y*size);
        t.split.forEach((axis,j)=>r.splitFeet(t.points[3*j+3],axis).forEach(([x,y])=>seen.add(x+y*size)));
      }
      o.must=[...new Set([...fixed,...all.filter(i=>!seen.has(i))])];
    }
    const possible=options.filter(o=>o.must.length<=clueCount);
    const tried=new Set(),qualified=[];
    let compareUntil=deadline;
    for(let pass=0;pass<(clueCount>1?4:1);pass++){
      for(const {p,base,must,layout} of possible){
        if(Date.now()>=compareUntil||qualified.length>=7)break;
        // Sample different choreographies before comparing rotated copies.
        if(qualified.length&&tried.has(layout))continue;
        const cells=fill(p,[...must,...S.shuffle(base.slice())],clueCount,Math.min(compareUntil,Date.now()+80));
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
      const rank=(a,b)=>compare(a.score,b.score);
      const finalists=qualified.map(p=>root.WaltzDots.dense(p,Date.now()+(size>9?1800:550)));
      const ranked=finalists.map(p=>({p,score:burden(p)})).sort(rank);
      const until=Date.now()+(retry?5500:2600);
      for(const [i,row] of ranked.entries()){
        const end=Date.now()+Math.ceil((until-Date.now())/(ranked.length-i));
        row.p=optimize(row.p,fixed[0],end);
        row.score=burden(row.p);
      }
      return {puzzle:improve(ranked.sort(rank)[0].p,Date.now()+1200)};
    }
    const failure={error:'本次未找到同时满足当前设置、每格最多 5 组和前 5 步唯一解的题。当前题目已保留。',retry:true};
    // Never change the requested settings silently. Offer a verified alternative.
    const until=Date.now()+3500;
    const alternatives=options.filter(o=>(!difficulty||o.level===difficulty)&&(!fixed.length||o.required.includes(center))&&o.required.length!==clueCount).sort((a,b)=>Math.abs(a.required.length-clueCount)-Math.abs(b.required.length-clueCount));
    for(const {p,required} of alternatives){
      if(Date.now()>=until)break;
      const result=check(p,required,difficulty,until);
      if(result.puzzle){
        const dense=root.WaltzDots.dense(result.puzzle,Date.now()+(size>9?1800:550));
        failure.alternative=improve(optimize(dense,fixed[0],Date.now()+1300),Date.now()+800);
        failure.error+=' 同尺寸、同难度设置下，已验证一题公开 '+required.length+' 格的备选题。';
        break;
      }
    }
    return failure;
  }
  root.WaltzGraded={generate,defaultPuzzle,planner,burden,optimize,fill};
})(globalThis);
