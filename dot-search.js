// Keep the answer and published arrows fixed when editing an existing floor.
// Only the five landing observations enter the proof, even on a longer dance.
(function(root){
  const I=root.WaltzInference,{shuffle}=root.WaltzShort;
  const seq=n=>Array.from({length:n},(_,i)=>i);
  const dirs=[0,1,2,3];
  // During a trial the arrows and on-board paths are fixed. Query the
  // original lattice through the cumulative translation instead of copying
  // every dot for every beat. Accepted boards still undergo full replay.
  function safe(p,dots){
    const r=createWaltzRules(p.size),L=p.size+1,initial=new Set(dots),dancers=[];
    const arrow=([x,y])=>p.arrows[x+y*p.size];
    for(const t of p.dancers){
      let dx=0,dy=0;
      const shifted={has:i=>initial.has((i%L+L-dx)%L+L*((Math.floor(i/L)+L-dy)%L))};
      const move=d=>{
        dx=(dx+r.deltas[d][0]+L)%L;
        dy=(dy+r.deltas[d][1]+L)%L;
      };
      const entry=r.ports(t.points[1],initial)[0];
      if(entry===undefined)return null;
      for(let i=1;i<t.points.length;i++){
        const q=t.points[i],d=arrow(q);
        if(i>1&&r.blocked(shifted,t.points[i-1],t.moves[i-1]))return null;
        if(r.sweepsLanding(shifted,q,d))return null;
        move(d);
        if(i%3===0){
          const axis=t.split[i/3-1];
          if(r.splitBlock(shifted,q,axis)||r.splitSweep(shifted,q,axis,p.arrows))return null;
          for(const foot of r.splitFeet(q,axis))move(arrow(foot));
        }
      }
      const exitDir=r.ports(t.points.at(-1),shifted)[0];
      if(exitDir===undefined)return null;
      const points=[r.outside(t.points[1],entry),...t.points.slice(1)];
      dancers.push({...t,points,moves:[(entry+2)%4,...t.moves.slice(1)],exitDir});
    }
    return {...p,dots,dancers};
  }
  function certify(p,deadline){
    if(!p||Date.now()>=deadline)return null;
    const result=I.verify(p,p.difficulty,deadline).puzzle;
    return result&&result.arrows.every((d,i)=>d===p.arrows[i])?result:null;
  }
  // Preserve multiple opening cells and the requested proof complexity.
  function quality(p){
    const plan=root.WaltzGraded.planner(p),s=plan.single(p.givens.map(([i])=>i));
    const c=p.grade?.counts;
    return {direct:s.early.direct.length,single:s.rounds.size,
      triple:c?c[3]:null,nested:c?c[2]+c[3]:null};
  }
  function preserves(a,b){
    return b.direct>=Math.min(2,a.direct)&&b.single>=a.single&&
      (a.triple===null||b.triple!==null&&b.triple<=a.triple&&b.nested<=a.nested);
  }
  const vacancies=p=>seq((p.size+1)**2).filter(i=>!p.dots.includes(i));
  function assess(candidate,floor,deadline){
    if(!candidate)return {reason:'blocked'};
    if(Date.now()>=deadline)return {reason:'unknown'};
    const result=I.verify(candidate,candidate.difficulty,deadline);
    const q=result.puzzle;
    if(!q){
      if(result.code==='level'||result.code==='depth'&&!result.inconclusive)return {reason:'difficulty'};
      return {reason:'unknown'};
    }
    if(!q.arrows.every((d,i)=>d===candidate.arrows[i])||floor.triple!==null&&!q.grade)
      return {reason:'unknown'};
    if(!preserves(floor,quality(q)))return {reason:'difficulty'};
    return {puzzle:q};
  }

  // Explore different orders, including removing one old point to make room
  // for several new ones. Intermediate sets need only be physically legal:
  // two additions together can pass a grade that either alone would miss.
  function dense(p,deadline){
    const floor=quality(p),free=vacancies(p),seen=new Set(),sets=[];
    let best=p,rounds=0;
    const searchUntil=Date.now()+Math.max(0,deadline-Date.now())*.60;
    function grow(base,slots){
      rounds++;
      let current=base;
      for(const i of slots){
        if(Date.now()>=searchUntil)break;
        const next=safe(p,[...current,i]);
        if(!next)continue;
        current=next.dots;
        if(current.length<=p.dots.length)continue;
        const key=current.slice().sort((a,b)=>a-b).join(',');
        if(!seen.has(key)){seen.add(key);sets.push(current);}
      }
    }
    // An obstruction persists under addition on a fixed dance, so only
    // retest rejected positions after a removal.
    const viable=[];
    for(const i of shuffle(free.slice())){
      if(Date.now()>=searchUntil)break;
      if(safe(p,[...p.dots,i]))viable.push(i);
    }
    const drops=shuffle(p.dots.slice());
    for(let pass=0;pass<Math.max(16,drops.length)&&Date.now()<searchUntil;pass++){
      if(viable.length)grow(p.dots,shuffle(viable.slice()));
      if(pass<drops.length)grow(p.dots.filter(i=>i!==drops[pass]),shuffle(free.slice()));
    }
    for(const dots of sets.sort((a,b)=>b.length-a.length)){
      if(Date.now()>=deadline)break;
      const q=assess(safe(p,dots),floor,deadline).puzzle;
      if(q){best=q;break;}
    }
    return {...best,density:{start:p.dots.length,rounds}};
  }

  // Run on the actual final choreography, after any extensions and changes
  // to team order. Restart after each accepted addition. Only a full pass
  // with no unresolved positions warrants saying no single point fits.
  function finish(p){
    const start=p.density?.start??p.dots.length;
    const obstructed=new Set();
    let rounds=p.density?.rounds??0,current=p;
    for(;;){
      rounds++;
      const floor=quality(current),counts={blocked:0,difficulty:0,unknown:0};
      let added=false;
      const free=vacancies(current);
      for(const [index,i] of free.entries()){
        if(index%4===0)I.progress?.(`当前 ${current.dots.length} 个红点，正在逐个检查剩余空位（${index+1} / ${free.length}）。`);
        // Once physically blocked, adding more points cannot reopen a path.
        // Recheck grade failures because their deductions can change.
        if(obstructed.has(i)){counts.blocked++;continue;}
        const candidate=safe(current,[...current.dots,i]);
        if(!candidate)obstructed.add(i);
        const result=assess(candidate,floor,Date.now()+3500);
        if(result.puzzle){current=result.puzzle;added=true;break;}
        counts[result.reason]++;
      }
      if(!added)return {...current,density:{start,rounds,...counts,complete:counts.unknown===0}};
    }
  }

  // A single changed arrow that survives every prefix proves non-uniqueness.
  // Use those counterexamples to choose replacement routes. Passing this fast
  // screen is never sufficient: certify() independently proves the whole board.
  function constraints(p){
    const r=createWaltzRules(p.size),known=new Map(p.givens),wanted=[];
    const slot=([x,y])=>x+p.size*y;
    for(const i of seq(p.size**2))if(!known.has(i))
      for(const d of dirs)if(d!==p.arrows[i])wanted.push(4*i+d);
    function row(team){
      const short=I.observed(team),cells=t=>new Set([...t.points.slice(1),
        ...t.split.flatMap((a,j)=>r.splitFeet(t.points[3*j+3],a))].map(slot));
      const rejects=[],arrows=p.arrows.slice();
      for(const i of cells(short))if(!known.has(i)){
        for(const d of dirs)if(d!==p.arrows[i]){
          arrows[i]=d;
          if(r.submissionTrace({dots:p.dots,arrows},short).failure)rejects.push(4*i+d);
        }
        arrows[i]=p.arrows[i];
      }
      const path=team.points.slice(1);
      return {team,cells:[...cells(team)],rejects,key:[path.join('/'),path.reverse().join('/')].sort()[0]};
    }
    return {wanted,row};
  }
  function routes(p,deadline,consume){
    const r=createWaltzRules(p.size),initial=new Set(p.dots);
    function walk(t,dots){
      if(Date.now()>=deadline)return false;
      const pos=t.points.at(-1),n=t.moves.length;
      if(n>=5&&r.ports(pos,dots).length){consume(t);return true;}
      if(n>=Math.min(p.maxSteps,5+2*p.size))return false;
      for(const d of shuffle(dirs.slice())){
        const land=r.land(p,dots,pos,d);
        if(land.reason)continue;
        const q=land.dest,points=[...t.points,q],moves=[...t.moves,d];
        if(I.pacingError(points)||t.points.some((a,i)=>i&&
          [String(a),String(t.points[i-1])].sort().join('/')===[String(pos),String(q)].sort().join('/')))continue;
        for(const axis of moves.length%3?[null]:shuffle(dirs.slice())){
          const result=axis===null?land:r.pointSplit(p,land.dots,q,axis);
          if(result.reason)continue;
          const found=walk({points,moves,split:axis===null?t.split:[...t.split,axis]},result.dots);
          if(n>=5&&found)return true;
        }
      }
      return false;
    }
    for(const i of shuffle(seq(p.size**2))){
      const cell=[i%p.size,Math.floor(i/p.size)],port=r.ports(cell,initial)[0];
      if(port===undefined)continue;
      const from=r.outside(cell,port),d=(port+2)%4,land=r.land(p,initial,from,d);
      if(!land.reason)walk({points:[from,cell],moves:[d],split:[]},land.dots);
    }
  }
  // A point blocked by the current cast may work with different paths.
  // Keep unaffected teams and replace the interrupted ones. Cover every
  // missing cell and reject every wrong single-arrow flip before paying
  // for the independent prefix proof and full replay.
  function replaceBlocked(p,kept,floor,deadline){
    const {row,wanted}=constraints(p),cast=kept.map(row),pool=[];
    routes(p,Math.min(deadline,Date.now()+140),t=>pool.push(row(t)));
    const required=[...seq(p.size**2),...wanted.map(k=>~k)];
    const evidence=a=>[...a.cells,...a.rejects.map(k=>~k)];
    const hits=new Map(),used=new Set(),by=new Map(required.map(i=>[i,[]]));
    function mark(a,d){
      for(const i of evidence(a))hits.set(i,(hits.get(i)||0)+d);
      if(d>0)used.add(a.key);else used.delete(a.key);
    }
    cast.forEach(a=>mark(a,1));
    for(const a of shuffle(pool))for(const i of evidence(a))by.get(i).push(a);
    const fits=a=>!used.has(a.key)&&a.cells.every(i=>(hits.get(i)||0)<I.maxVisitors);
    function search(){
      if(Date.now()>=deadline)return null;
      const missing=required.filter(i=>!hits.get(i));
      if(cast.length===I.maxTeams){
        if(missing.length)return null;
        return assess({...p,dancers:cast.map(a=>a.team)},floor,deadline).puzzle;
      }
      let choices=pool;
      for(const i of missing){
        if(!by.get(i).length)return null;
        if(by.get(i).length<choices.length)choices=by.get(i);
      }
      const gain=a=>evidence(a).filter(i=>!hits.get(i)).length;
      for(const a of choices.filter(fits).sort((a,b)=>gain(b)-gain(a))){
        if(Date.now()>=deadline)break;
        cast.push(a);mark(a,1);
        const result=search();
        if(result)return result;
        mark(a,-1);cast.pop();
      }
      return null;
    }
    return search();
  }
  function expand(p,deadline){
    while(Date.now()<deadline){
      const floor=quality(p),options=[];
      for(const i of shuffle(vacancies(p))){
        if(Date.now()>=deadline)break;
        const dots=[...p.dots,i],kept=[];
        for(const t of p.dancers){
          const legal=safe({...p,dancers:[t]},dots);
          if(legal)kept.push(legal.dancers[0]);
        }
        if(kept.length<I.maxTeams)options.push({dots,kept});
      }
      let next;
      for(const {dots,kept} of options.sort((a,b)=>b.kept.length-a.kept.length)){
        if(Date.now()>=deadline)break;
        next=replaceBlocked({...p,dots},kept,floor,Math.min(deadline,Date.now()+400));
        if(next)break;
      }
      if(!next)break;
      p={...next,density:{...p.density,rounds:p.density.rounds+1}};
    }
    return p;
  }
  function replan(p,deadline){
    const {row,wanted}=constraints(p),base=p.dancers.map(row),pool=[];
    routes(p,Math.min(deadline,Date.now()+450),t=>pool.push(row(t)));
    const union=new Set([...pool,...base].flatMap(x=>x.rejects));
    if(wanted.some(k=>!union.has(k)))return null;
    for(let pass=0;pass<12&&Date.now()<deadline;pass++){
      const cast=base.slice(),counts=seq(p.size**2).fill(0),hits=seq(4*p.size**2).fill(0);
      function mark(a,d){for(const i of a.cells)counts[i]+=d;for(const k of a.rejects)hits[k]+=d;}
      cast.forEach(a=>mark(a,1));
      for(let turn=0;turn<24&&Date.now()<deadline;turn++){
        let choice,best=-Infinity;
        const missing=wanted.filter(k=>!hits[k]);
        const target=shuffle(missing)[0],options=target===undefined?pool:pool.filter(a=>a.rejects.includes(target));
        for(const [i,old] of cast.entries()){
          mark(old,-1);
          const lost=old.rejects.filter(k=>!hits[k]).length;
          for(const a of options){
            if(a===old||a.cells.some(c=>counts[c]>=I.maxVisitors)||
              old.cells.some(c=>!counts[c]&&!a.cells.includes(c))||cast.some((b,j)=>j!==i&&a.key===b.key))continue;
            const gain=a.rejects.filter(k=>!hits[k]).length-lost;
            const score=gain*100+Math.random()*8-a.team.moves.length;
            if(score>best){best=score;choice={i,a};}
          }
          mark(old,1);
        }
        if(!choice)break;
        const {i,a}=choice;mark(cast[i],-1);cast[i]=a;mark(a,1);
        if(wanted.every(k=>hits[k])){
          const q=certify({...p,dancers:cast.map(x=>x.team)},Math.min(deadline,Date.now()+900));
          if(q)return q;
        }
      }
    }
    return null;
  }
  function reduce({puzzle:p,count,remove=[],difficulty=p.difficulty,maxSteps=p.maxSteps}){
    const unique=new Set(remove),available=p.dots.filter(i=>!unique.has(i));
    if(!Number.isInteger(count)||count<2||count>=p.dots.length||count>available.length||
       unique.size!==p.dots.length-available.length)return {error:'请从当前盘面减少红点，至少保留两个。'};
    const deadline=Date.now()+11000,seen=new Set(),fallback=[];
    // Exhaust single deletions, sample larger subsets, and honor every marked deletion.
    for(let j=0;j<100&&Date.now()<deadline-2500;j++){
      const dots=available.length===count?available.slice():available.length===count+1?
        available.filter((_,i)=>i!==available.length-1-j):shuffle(available.slice()).slice(0,count);
      if(dots.length!==count)break;
      const key=dots.slice().sort().join();if(seen.has(key)){if(available.length===count)break;continue;}seen.add(key);
      const q={...p,dots,difficulty,maxSteps};
      const {row,wanted}=constraints(q),covered=new Set(q.dancers.flatMap(t=>row(t).rejects));
      const missing=wanted.filter(k=>!covered.has(k)).length;
      fallback.push({q,missing});
      if(!missing){
        const result=certify(q,Math.min(deadline,Date.now()+(available.length===count?5500:2100)));
        if(result)return {puzzle:result};
      }
    }
    for(const {q} of fallback.sort((a,b)=>a.missing-b.missing)){
      if(Date.now()>=deadline)break;
      const result=replan(q,Math.min(deadline,Date.now()+1800));
      if(result)return {puzzle:result,replanned:true};
    }
    return {error:'减点后未找到符合当前难度、前 5 步唯一解和完整展演规则的编排。原题已保留。可以少删几个点、换个位置，或只填数量让程序选择。'};
  }
  root.WaltzDots={dense,finish,reduce,safe,expand};
})(globalThis);
