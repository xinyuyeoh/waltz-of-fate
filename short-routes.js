(function(root){
  const dirs=[0,1,2,3];
  const rand=n=>Math.floor(Math.random()*n);
  function shuffle(a){
    for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
    return a;
  }
  function transform(layout,turns,mirror){
    const {size}=layout,{deltas}=createWaltzRules(size);
    const direction=d=>{const rotated=(d+turns)%4;return mirror?3-rotated:rotated;};
    const rotate=([x,y],width)=>{
      for(let i=0;i<turns;i++)[x,y]=[width-1-y,x];
      return mirror?[y,x]:[x,y];
    };
    const index=(i,width)=>{
      const [x,y]=rotate([i%width,Math.floor(i/width)],width);
      return x+y*width;
    };
    const arrows=[];
    [...layout.arrows].forEach((d,i)=>{arrows[index(i,size)]=direction(Number(d));});
    const dancers=layout.routes.map(([start,steps,axes],i)=>{
      const points=[rotate(start,size)];
      const moves=Array.from(steps,d=>direction(Number(d)));
      for(const d of moves)points.push(points.at(-1).map((v,j)=>v+deltas[d][j]));
      const split=Array.from(axes,d=>mirror?(6-Number(d)+turns*2)%4:(Number(d)+turns*2)%4);
      return {id:i+1,side:i%2,points,moves,split};
    });
    return {size,arrows,dots:layout.dots.map(i=>index(i,size+1)),dancers,
      core:(layout.core??[]).map(i=>index(i,size)),requiredCells:(layout.requiredCells??[]).map(i=>index(i,size))};
  }

  // Count distinct teams, including both toes. A second visit by the same
  // team must not inflate the cell count. Score early clues separately.
  function profile(size,t,r=createWaltzRules(size)){
    const slot=([x,y])=>x+y*size,walk=t.points.slice(1).map(slot),all=new Set(walk),early=new Set(walk.slice(0,5));
    t.split.forEach((axis,j)=>{
      for(const f of r.splitFeet(t.points[3*j+3],axis)){
        all.add(slot(f));if(j===0)early.add(slot(f));
      }
    });
    const canonical=a=>[a.join('.'),a.slice().reverse().join('.')].sort()[0];
    const keys=[];
    for(const i of all)keys.push('c'+i);
    for(const i of new Set(walk))keys.push('w'+i);
    for(const i of early)keys.push('p'+i);
    for(let i=1;i<walk.length;i++){
      keys.push('e'+canonical(walk.slice(i-1,i+1)));
      if(i>=3)keys.push('s'+canonical(walk.slice(i-3,i+1)));
      if(i>=5)keys.push('m'+t.moves.slice(i-5,i).join(''));
    }
    for(let i=0;i<t.moves.length;i++)keys.push('l'+t.id+'/'+i);
    keys.push('a'+walk[0],'b'+canonical(walk.slice(0,5)),'f'+canonical(walk),'d'+t.moves.join(''));
    return {t,keys:[...new Set(keys)]};
  }
  function penalty(k,n){
    if(!n)return 0;
    // Losing even one covered cell is forbidden. Near-universal contact
    // grows much more expensive than a few unavoidable shared crossings.
    if(k==='l')return n*40;
    if(k==='c')return -1e7+2*n*n+1e8*Math.max(0,n-root.WaltzInference.maxVisitors);
    if(k==='w')return n*n;
    const weight={p:4,e:1.2,s:11,m:2,a:4,b:500,f:1e8,d:800}[k];
    return weight*n*(n-1);
  }
  function totals(rows){
    const counts=new Map();
    function change(row,delta,commit=true){
      let diff=0;
      for(const k of row.keys){
        const n=counts.get(k)||0;
        diff+=penalty(k[0],n+delta)-penalty(k[0],n);
        if(commit)counts.set(k,n+delta);
      }
      return diff;
    }
    let score=0;
    for(const row of rows)score+=change(row,1);
    const peak=kind=>Math.max(0,...[...counts].filter(([k])=>k[0]===kind).map(([,v])=>v));
    return {change,score,peak};
  }
  function spread(p){
    const r=createWaltzRules(p.size),rows=p.dancers.map(t=>profile(p.size,t,r));
    const {score,peak}=totals(rows),used=p.grade?[...root.WaltzDifficulty.lastUsed(p.grade).values()]:null;
    const steps=used?.reduce((a,b)=>a+b,0),last=used&&Math.max(...used);
    return {peak:peak('c'),walk:peak('w'),early:peak('p'),steps,last,
      score:score+1e7*p.size*p.size+(steps??120)*50+(last??5)*110};
  }

  // Extend only certified dances. Keep every prefix and every covered cell.
  // A tail may stop only at a free exit after the last shift and any split.
  function extend(p,deadline){
    const I=root.WaltzInference,r=createWaltzRules(p.size),dirs=[0,1,2,3];
    const counts=I.traffic(p.size,p.dancers).cells;
    const slot=([x,y])=>x+y*p.size;
    const signature=t=>[t.points.slice(1).join('/'),t.points.slice(1).reverse().join('/')].sort()[0];
    const used=new Set(p.dancers.map(signature)),dancers=p.dancers.slice();
    for(const t of shuffle(p.dancers.slice())){
      if(Date.now()>deadline||t.moves.length>=p.maxSteps)continue;
      const trace=r.soloTrace(p,t),last=trace.steps.at(-1);
      let best=t,budget=350;
      function walk(path,dots,added){
        if(--budget<0||Date.now()>deadline||path.moves.length>=p.maxSteps)return;
        const pos=path.points.at(-1);
        for(const d of shuffle(dirs.slice())){
          const step=r.land(p,dots,pos,d);
          if(step.reason)continue;
          const q=step.dest,points=[...path.points,q],moves=[...path.moves,d];
          if(I.pacingError(points)||path.points.some((a,i)=>i&&
            ((String(a)===String(pos)&&String(path.points[i-1])===String(q))||
             (String(a)===String(q)&&String(path.points[i-1])===String(pos)))))continue;
          for(const axis of moves.length%3?[null]:shuffle(dirs.slice())){
            const result=axis===null?step:r.pointSplit(p,step.dots,q,axis);
            if(result.reason)continue;
            const cells=[q,...(axis===null?[]:r.splitFeet(q,axis))].map(slot);
            if(cells.some(i=>counts[i].size>=I.maxVisitors&&!counts[i].has(t.id)))continue;
            const candidate={...path,points,moves,split:axis===null?path.split:[...path.split,axis]};
            const visits=new Set([...added,...cells]);
            if(moves.length>best.moves.length&&r.ports(q,result.dots).length&&!used.has(signature(candidate))){
              best={...candidate,visits};
            }
            if(best.moves.length===p.maxSteps)return;
            walk(candidate,result.dots,visits);
          }
        }
      }
      walk(t,new Set((last.split??last.land).dots),new Set());
      if(best!==t){
        const {visits,...next}=best;
        for(const i of visits)counts[i].add(t.id);
        used.delete(signature(t));used.add(signature(next));dancers[t.id-1]=next;
      }
    }
    return {...p,dancers};
  }
  root.WaltzShort={shuffle,transform,spread,extend};
})(globalThis);
