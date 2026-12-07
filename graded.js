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
  function opening(p){
    return root.WaltzDifficulty.openingTests(p)(p.givens);
  }
  // Bring the witnesses on early. Renumber and re-certify so every proof,
  // export and playback refers to the same group after the change.
  function leadWithEvidence(p){
    const {teams}=opening(p);
    if(!teams.length)return p;
    const order=new Map(teams.map((id,i)=>[id,i]));
    const dancers=p.dancers.slice().sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
    if(dancers.every((t,i)=>t===p.dancers[i]))return p;
    const q=I.verify({...p,dancers},p.difficulty,Date.now()+2500).puzzle;
    return q&&(!p.grade||q.grade)&&q.arrows.every((d,i)=>d===p.arrows[i])?q:p;
  }
  function defaultPuzzle(){
    const options=root.WaltzLevelLayouts.filter(l=>l.size===5&&l.requiredCells.length===1);
    const layout=options.find(l=>l.level==='intro')??options.find(l=>l.level==='easy')??options.find(l=>l.level==='medium')??options[0];
    const p=S.transform(layout,0,false),result=check(p,p.requiredCells,'',Infinity);
    if(!result.puzzle)throw Error(result.error);
    return leadWithEvidence(result.puzzle);
  }
  function improve(p,deadline){
    if(p.maxSteps===5)return p;
    const next=S.extend(p,deadline);
    const q=check(next,p.givens.map(([i])=>i),p.difficulty,deadline+1800).puzzle;
    return q&&(!p.grade||q.grade)?q:p;
  }
  // Only a confirmed, complete proof can replace the original puzzle. The
  // fast single-assumption passes below merely order the swaps to try.
  function planner(p){
    const D=root.WaltzDifficulty,engine=D.engine({...p,givens:[]}),cache=new Map();
    const testOpening=D.openingTests(p);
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
      const early=testOpening(cells.map(i=>[i,p.arrows[i]]));
      const result={rounds,opening,cost,early};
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
      for(const {i,rest} of removable){
        for(const j of indices(p.arrows.length)){
          if(Date.now()>=deadline)return out;
          if(known.has(j))continue;

          const next=[...rest,j],s=single(next);
          // A larger closure helps even when the selected grade requires some
          // nested assumptions. Prefer hiding a quickly recoverable old clue.
          const gain=s.rounds.size-now.rounds.size;
          const priority=earlyValue(s.early)-earlyValue(now.early)+gain*100+(depth.get(j)??1)*9+
            (s.rounds.has(i)?10:0)-(s.rounds.get(i)??10)+s.opening*2-s.cost/(4*p.arrows.length);
          out.push({cells:next,priority});
        }
      }
      return out;
    }
    // Hold the opening cells blank and exhaust other single-layer proofs.
    // The difference counts follow-on cells that actually need the opening.
    function unlocked(cells){
      const s=single(cells);
      if(!s.early.direct.length)return 0;
      const held=new Set(s.early.direct.map(t=>t.cell)),board=engine.initial.slice();
      for(const i of cells)board[i]=p.arrows[i];
      let independent=0;
      for(;;){
        const next=engine.deductions(board,1).filter(t=>!held.has(t.cell));
        if(!next.length)break;
        independent+=next.length;
        for(const t of next)board[t.cell]=t.dir;
      }
      return s.rounds.size-held.size-independent;
    }
    function readilyRecovered(cells){
      let count=0;
      for(const i of cells){
        if(!needed(i)&&single(cells.filter(c=>c!==i)).rounds.has(i))count++;
      }
      return count;
    }
    return {single,needed,swaps,readilyRecovered,unlocked};
  }
  const compare=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;};
  function earlyValue(e){
    return e.direct.length*2000+e.joint*180+e.one*80+e.path.length*40-e.teams.length;
  }
  // Odd boards assign the centre row to the top and the centre column
  // to the left. Evaluate the displayed orientation, including overlaps
  // between neighbouring 3x3 windows.
  function distribution(size,cells,target=cells.length){
    const cut=Math.ceil(size/2),width=size-2,regions=[0,0,0,0];
    const windows=indices(width*width).fill(0),remaining=new Set(cells);
    const low=Math.max(0,Math.ceil(target/4)-1),high=Math.floor(target/4)+1;
    const limit=Math.min(9,Math.ceil(9*target/(size*size))+1);
    let adjacent=0,largest=0;
    for(const i of cells){
      const x=i%size,y=Math.floor(i/size);
      regions[Number(x>=cut)+2*Number(y>=cut)]++;
      if(x&&remaining.has(i-1))adjacent++;
      if(remaining.has(i-size))adjacent++;
      for(let v=Math.max(0,y-2);v<=Math.min(y,width-1);v++)
        for(let u=Math.max(0,x-2);u<=Math.min(x,width-1);u++)windows[u+width*v]++;
    }
    while(remaining.size){
      const stack=[remaining.values().next().value];let count=0;
      while(stack.length){
        const i=stack.pop();
        if(!remaining.delete(i))continue;
        count++;stack.push(i-size,i+size);
        if(i%size)stack.push(i-1);
        if(i%size<size-1)stack.push(i+1);
      }
      largest=Math.max(largest,count);
    }
    const spare=Math.max(0,target-cells.length);
    const deficit=regions.reduce((s,n)=>s+Math.max(0,low-n),0);
    const excess=Math.max(0,deficit-spare)+regions.reduce((s,n)=>s+Math.max(0,n-high),0)
      +windows.reduce((s,n)=>s+Math.max(0,n-limit),0);
    const imbalance=regions.reduce((s,n)=>s+Math.abs(n-cells.length/4),0);
    const crowd=adjacent+2*Math.max(0,largest-2)+imbalance/4;
    return {regions,low,high,peak:Math.max(...windows),limit,adjacent,largest,excess,crowd};
  }
  // Meet the two distribution targets first. Inside that tier keep dense
  // floors competitive while penalizing joined clusters and touching pairs.
  function spreadRank(size,cells,dots,target){
    const d=distribution(size,cells,target);
    return [d.excess,d.crowd-3*dots,d.crowd];
  }
  function burden(p,plan=planner(p),disperse=false){
    const cells=p.givens.map(([i])=>i),s=plan.single(cells);
    const counts=p.grade?.counts;
    const evidence=p.grade?.path.reduce((sum,step)=>sum+root.WaltzDifficulty.evidence(step).steps,0)??Infinity;
    const e=s.early;
    // First seek multiple independent starting cells. Then prefer
    // more dots, using proof quality to break ties on equally dense boards.
    const follow=plan.unlocked(cells);
    return [-Math.min(2,e.direct.length),...(disperse?spreadRank(p.size,cells,p.dots.length):[]),-p.dots.length,counts?0:1,-Number(follow>0),-Number(e.joint>0),-e.direct.length,
      counts?.[3]??0,counts?.[2]??0,-s.rounds.size,-e.joint,-follow,-e.path.length,-e.one,e.teams.length,
      plan.readilyRecovered(cells),-s.opening,s.cost,evidence,S.spread(p).score];
  }
  function optimize(p,pinned,deadline,disperse=false){
    if(!p.givens.length||Date.now()>=deadline)return p;
    const plan=planner(p),seen=new Set(),key=c=>c.slice().sort((a,b)=>a-b).join(',');
    let best=p,score=burden(p,plan,disperse);
    seen.add(key(p.givens.map(([i])=>i)));
    while(Date.now()<deadline){
      const previous=best;
      const options=plan.swaps(best,pinned,Date.now()+Math.ceil((deadline-Date.now())*.36));
      if(disperse)for(const o of options)o.rank=spreadRank(p.size,o.cells,0);
      options.sort((a,b)=>(disperse?compare(a.rank,b.rank):0)||b.priority-a.priority);
      for(const {cells} of options){
        if(Date.now()>=deadline)break;
        const k=key(cells);if(seen.has(k))continue;seen.add(k);
        const candidate={...p,givens:cells.map(i=>[i,p.arrows[i]])};
        const until=Math.min(deadline,Date.now()+400);
        const grade=root.WaltzDifficulty.measure(I.observations(candidate),{target:p.difficulty,deadline:until});
        if(!grade.path||p.difficulty&&grade.level!==p.difficulty)continue;
        if(compare(burden({...candidate,grade},plan,disperse),score)>=0)continue;
        const next=I.verify(candidate,p.difficulty,deadline).puzzle;
        if(!next||!next.arrows.every((d,i)=>d===p.arrows[i]))continue;
        const rank=burden(next,plan,disperse);
        if(compare(rank,score)<0){best=next;score=rank;}
      }
      if(previous===best)break;
    }
    return best;
  }
  // Fill spare public slots by testing which reveal lets the most other
  // cells follow without nesting. Recompute after each reveal.
  function fill(p,base,count,deadline,disperse=false){
    const cells=[...new Set(base)].slice(0,count);
    if(cells.length===count)return cells;
    const plan=planner(p),all=indices(p.size**2);
    while(cells.length<count){
      const available=S.shuffle(all.filter(i=>!cells.includes(i)));
      if(disperse)available.sort((a,b)=>compare(spreadRank(p.size,[...cells,a],0,count),spreadRank(p.size,[...cells,b],0,count)));
      if(Date.now()>=deadline&&disperse){cells.push(available[0]);continue;}
      if(Date.now()>=deadline)return cells.concat(available.slice(0,count-cells.length));
      const before=plan.single(cells);
      let pick=available[0],best=-Infinity;
      for(const i of available){
        if(Date.now()>=deadline)break;
        const after=plan.single([...cells,i]);
        const d=disperse?distribution(p.size,[...cells,i],count):null;
        const score=(d?-d.excess*1000-d.crowd*30:0)+earlyValue(after.early)+after.rounds.size*100+(before.rounds.get(i)??p.size**2)+after.opening*2-after.cost/(4*p.size**2);
        if(score>best){best=score;pick=i;}
      }
      cells.push(pick);
    }
    return cells;
  }
  function finalize(p){
    // Start a fresh search from each denser winner. A different arrangement
    // can expose exchanges that were impossible on the original floor.
    const until=Date.now()+(p.size>9?3500:1600);
    while(Date.now()<until){
      const next=root.WaltzDots.dense(p,Math.min(until,Date.now()+1200));
      const grew=next.dots.length>p.dots.length;
      next.density.start=p.density.start;
      next.density.rounds+=p.density.rounds;
      p=next;
      if(!grew)break;
    }
    I.progress?.(`正在尝试重新编舞，为第 ${p.dots.length+1} 个红点腾出位置。`);
    p=root.WaltzDots.expand(p,Date.now()+1600);
    const full=leadWithEvidence(improve(p,Date.now()+1200));
    return root.WaltzDots.finish({...full,density:p.density});
  }
  function generate({size,maxSteps,centerDir,pinCenter,clueCount,avoid,difficulty,retry,disperse=false}){
    const fixed=clueCount&&(pinCenter||centerDir!==undefined)?[I.centerIndex(size)]:[];

    const center=I.centerIndex(size),all=indices(size*size),layouts=root.WaltzLevelLayouts.filter(l=>l.size===size&&(disperse||!l.dispersed)&&l.routes.every(t=>t[1].length<=maxSteps));
    if(!layouts.length){
      const min=Math.min(...root.WaltzLevelLayouts.filter(l=>l.size===size).map(l=>Math.max(...l.routes.map(t=>t[1].length))));
      return {error:'暂未找到符合盘面尺寸和步数上限的自动编排。'+(Number.isFinite(min)?'当前该尺寸的候选编排至少需要 '+min+' 步。':'')+'也可手动编排并校验。原题已保留。'};
    }
    const key=a=>a.slice().sort((a,b)=>a-b).join(','),previous=key(avoid??[]);
    const options=[],starts=new Map();
    for(const l of layouts)for(let k=0;k<8;k++){
      const p=S.transform(l,k%4,k>=4);p.maxSteps=maxSteps;
      if(clueCount&&centerDir!==undefined&&p.arrows[center]!==centerDir)continue;
      const base=[...new Set([...fixed,...p.requiredCells])];
      const exact=p.requiredCells.length===clueCount&&(!clueCount||base.length===clueCount);
      const score=(l.balanced?-1:0)+(!difficulty&&l.level==='free'?25:0)+(difficulty&&l.level!==difficulty?50:0)+(exact?0:5)+Math.abs(p.requiredCells.length-clueCount);
      // Reflections preserve evidence unless a fixed central cell changes
      // which clues are public (possible on even boards).
      const cacheKey=fixed.length&&size%2===0?null:l;
      let start=starts.get(cacheKey);
      if(start===undefined){
        const shown=base.slice(0,clueCount).map(i=>[i,p.arrows[i]]);
        const early=opening({...p,givens:shown});
        start={value:earlyValue(early),multiple:early.direct.length>=2};
        if(cacheKey)starts.set(cacheKey,start);
      }
      const rank=disperse?spreadRank(size,base.slice(0,clueCount),p.dots.length,clueCount):[];
      options.push({p,base,score,rank,start:start.value,multiple:start.multiple,exact,repeat:Number(key(p.dots)===previous),layout:l,level:l.level,required:p.requiredCells});
    }
    // Reserve first attempts for dense, compatible layouts. Adding public
    // cells preserves a single-layer proof, but can change a nested grade.
    // Keep the broader search for settings without a calibrated match.
    const ready=o=>(!difficulty||o.level===difficulty)&&o.multiple&&
      (o.exact||o.base.length<=clueCount&&(!difficulty||difficulty==='intro'));
    const order=o=>o.score-(o.base.length<=clueCount&&o.multiple?9:0);
    S.shuffle(options).sort((a,b)=>Number(ready(b))-Number(ready(a))||
      (disperse&&ready(a)?compare(a.rank,b.rank):0)||
      (ready(a)?b.p.dots.length-a.p.dots.length:0)||order(a)-order(b)||
      a.repeat-b.repeat||b.start-a.start||b.p.dots.length-a.p.dots.length);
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
        if(tried.has(layout))continue;
        const cells=fill(p,[...must,...S.shuffle(base.slice())],clueCount,Math.min(compareUntil,Date.now()+80),disperse);
        const candidate={...p,dancers:p.dancers.map(t=>({...t}))};
        S.shuffle(candidate.dancers);
        if(base.length===clueCount&&!fixed.length)tried.add(layout);
        const result=check(candidate,cells,difficulty,compareUntil);
        if(result.puzzle){
          if(!qualified.length)compareUntil=Math.min(deadline,Date.now()+1200);
          tried.add(layout);qualified.push(result.puzzle);
        }
      }
    }
    if(qualified.length){
      const rank=(a,b)=>compare(a.score,b.score);
      const ranked=qualified.map(p=>({p,score:burden(p,undefined,disperse)})).sort(rank);
      const until=Date.now()+(retry?5500:2600);
      for(const [i,row] of ranked.entries()){
        const end=Date.now()+Math.ceil((until-Date.now())/(ranked.length-i));
        row.p=optimize(row.p,fixed[0],end,disperse);
        row.score=burden(row.p,undefined,disperse);
      }
      for(const [i,row] of ranked.entries()){
        I.progress?.(`正在比较第 ${i+1} / ${ranked.length} 套编排的红点数量，尝试不同加点顺序和换位组合。`);
        row.p=root.WaltzDots.dense(row.p,Date.now()+(size>9?2200:750)*(retry?2:1));
        row.score=burden(row.p,undefined,disperse);
      }
      return {puzzle:finalize(ranked.sort(rank)[0].p)};
    }
    const failure={error:'本次未找到同时满足当前设置、每格最多 5 组和前 5 步唯一解的题。当前题目已保留。',retry:true};
    // Never change the requested settings silently. Offer a verified alternative.
    const until=Date.now()+3500;
    const alternatives=options.filter(o=>(!difficulty||o.level===difficulty)&&(!fixed.length||o.required.includes(center))&&o.required.length!==clueCount).sort((a,b)=>Math.abs(a.required.length-clueCount)-Math.abs(b.required.length-clueCount)||(disperse?compare(spreadRank(size,a.required,a.p.dots.length),spreadRank(size,b.required,b.p.dots.length)):0)||b.start-a.start);
    for(const {p,required} of alternatives){
      if(Date.now()>=until)break;
      const result=check(p,required,difficulty,until);
      if(result.puzzle){
        const chosen=optimize(result.puzzle,fixed[0],Date.now()+1300,disperse);
        failure.alternative=finalize(root.WaltzDots.dense(chosen,Date.now()+(size>9?2200:900)));
        failure.error+=' 同尺寸、同难度设置下，已验证一题公开 '+required.length+' 格的备选题。';
        break;
      }
    }
    return failure;
  }
  root.WaltzGraded={generate,defaultPuzzle,opening,planner,burden,optimize,fill,distribution};
})(globalThis);
