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
    const slot=([x,y])=>x+y*size,walk=t.points.map(slot),all=new Set(walk),early=new Set(walk.slice(0,7));
    t.split.forEach((axis,j)=>{
      for(const f of r.splitFeet(t.points[3*j+3],axis)){
        all.add(slot(f));if(j<2)early.add(slot(f));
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
    keys.push('a'+walk[0],'b'+canonical(walk.slice(0,7)),'f'+canonical(walk),'d'+t.moves.join(''));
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
      score:score+1e7*p.size*p.size+(steps??120)*50+(last??6)*110};
  }

  // Enumerate legal continuations from the actual shifted dots. Cache the
  // transitions, but keep edge and visit limits local to the current walk.
  function diversify(p,limits,deadline){
    const n=p.size,r=createWaltzRules(n),cache=new Map(),initial=new Set(p.dots);
    const slot=([x,y])=>x+n*y,edge=(a,b)=>Math.min(a,b)*n*n+Math.max(a,b);
    function choices(pos,dots,tap){
      const key=slot(pos)+'/'+tap+'/'+[...dots].join(',');
      if(cache.has(key))return cache.get(key);
      const out=[];
      for(const d of dirs){
        const land=r.land(p,dots,pos,d);
        if(land.reason)continue;
        const dest=land.dest,e=edge(slot(pos),slot(dest));
        if(!tap)out.push({d,dest,e,dots:land.dots});
        else for(const axis of dirs){
          const split=r.pointSplit(p,land.dots,dest,axis);
          if(!split.reason)out.push({d,dest,e,axis,dots:split.dots});
        }
      }
      cache.set(key,out);return out;
    }
    function variants(t){
      const rows=[profile(n,t,r)],seen=new Set(),keep=Math.min(t.moves.length,limits?(limits.get(t.id)??0):6);
      const min=Math.max(root.WaltzInference.minSteps,keep);
      for(let length=min;length<t.moves.length;length++){
        rows.push(profile(n,{...t,points:t.points.slice(0,length+1),moves:t.moves.slice(0,length),split:t.split.slice(0,Math.floor(length/3))},r));
      }
      for(let trial=0;trial<60&&rows.length<36&&Date.now()<deadline;trial++){
        // Moving the start is safe if the first crossing is legal. No arrow
        // is read until the first landing. Never change a cited landing.
        const start=keep?t.points[1].map((v,j)=>v-r.deltas[trial%4][j]):[rand(n),rand(n)];
        if(start.some(v=>v<0||v>=n))continue;
        const points=[start],moves=[],split=[],used=new Set(),visits=new Uint8Array(n*n);
        visits[slot(start)]=1;
        const goal=trial%2?min:min+rand(root.WaltzInference.maxSteps-min+1);
        let budget=115;
        function walk(dots){
          if(--budget<0)return false;
          const i=moves.length;
          if(i===goal){
            const id=points.map(slot).join('/')+'|'+split.join('');
            if(seen.has(id))return false;
            seen.add(id);rows.push(profile(n,{...t,points:points.slice(),moves:moves.slice(),split:split.slice()},r));
            return true;
          }
          for(const o of shuffle(choices(points[i],dots,i%3===2).slice())){
            const c=slot(o.dest);
            if(used.has(o.e)||visits[c]>=2)continue;
            if(i<keep&&(c!==slot(t.points[i+1])||o.axis!==undefined&&o.axis!==t.split[(i-2)/3]))continue;
            points.push(o.dest);moves.push(o.d);used.add(o.e);visits[c]++;
            if(o.axis!==undefined)split.push(o.axis);
            if(walk(o.dots))return true;
            if(o.axis!==undefined)split.pop();
            points.pop();moves.pop();used.delete(o.e);visits[c]--;
            if(budget<0)return false;
          }
          return false;
        }
        walk(initial);
      }
      return rows;
    }
    const pool=p.dancers.map(variants),chosen=pool.map(a=>a[0]),{change}=totals(chosen);
    for(let pass=0;pass<5;pass++){
      let changed=false;
      for(const i of shuffle(chosen.map((_,i)=>i))){
        change(chosen[i],-1);
        let best=chosen[i],cost=change(best,1,false);
        for(const row of pool[i]){
          const next=change(row,1,false);
          if(next<cost){best=row;cost=next;}
        }
        changed ||= chosen[i]!==best;
        chosen[i]=best;change(best,1);
      }
      if(!changed)break;
    }
    return {...p,dancers:chosen.map(row=>row.t)};
  }
  root.WaltzShort={shuffle,transform,spread,diversify};
})(globalThis);
