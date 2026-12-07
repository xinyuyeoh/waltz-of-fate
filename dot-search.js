// Keep the answer and published arrows fixed when editing an existing floor.
// Only the five landing observations enter the proof, even on a longer dance.
(function(root){
  const I=root.WaltzInference,{shuffle}=root.WaltzShort;
  const seq=n=>Array.from({length:n},(_,i)=>i);
  const dirs=[0,1,2,3];
  function safe(p,dots){
    const r=createWaltzRules(p.size),dancers=[];
    for(const t of p.dancers){
      const points=I.withEntry(p.size,t.points.slice(1),dots);
      const moves=[r.deltas.findIndex(v=>v.every((x,i)=>points[0][i]+x===points[1][i])),...t.moves.slice(1)];
      if(moves[0]<0)return null;
      const team={...t,points,moves,exitDir:undefined};
      const trace=r.soloTrace({dots,arrows:p.arrows},team);
      if(trace.error)return null;
      const last=trace.steps.at(-1);
      if(!r.ports(points.at(-1),new Set((last.split??last.land).dots)).length)return null;
      dancers.push(team);
    }
    return {...p,dots,dancers};
  }
  function certify(p,deadline){
    if(!p||Date.now()>=deadline)return null;
    const result=I.verify(p,p.difficulty,deadline).puzzle;
    return result&&result.arrows.every((d,i)=>d===p.arrows[i])?result:null;
  }
  // Adding points can only obstruct a fixed real dance. First prune additions
  // that already obstruct it alone, then try several orders and regrade.
  function dense(p,deadline){
    const empty=seq((p.size+1)**2).filter(i=>!p.dots.includes(i));
    const searchUntil=Date.now()+Math.max(0,deadline-Date.now())*.62;
    const viable=shuffle(empty).filter(i=>Date.now()<searchUntil&&safe(p,[...p.dots,i]));
    const candidates=new Map();
    for(let pass=0;pass<12&&Date.now()<searchUntil;pass++){
      let q=p;
      for(const i of shuffle(viable)){
        if(pass&&Date.now()>=searchUntil)break;
        const next=safe(q,[...q.dots,i]);
        if(!next)continue;
        candidates.set(next.dots.slice().sort().join(),next);
        q=next;
      }
      if(q.dots.length===p.dots.length+viable.length)break;
    }
    for(const q of [...candidates.values()].sort((a,b)=>b.dots.length-a.dots.length)){
      const result=certify(q,deadline+650);
      if(result)return result;
    }
    return p;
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
  root.WaltzDots={dense,reduce};
})(globalThis);
