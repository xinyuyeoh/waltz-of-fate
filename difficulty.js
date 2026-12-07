// Bounded proofs use only observations. A leaf is an actual collision reached
// before any further unknown arrow is read. In particular two unknown toes
// consume two slots. No unrestricted solver or hidden answer is used here.
(function(root){
  const names={intro:'入门',easy:'简单',medium:'中等',hard:'困难'};
  const dirs=[0,1,2,3];
  const stop={};
  const code=(c,d)=>4*c+d;
  const leaves=t=>t.chain?[...t.chain.flatMap(s=>s.rejected.flatMap(r=>leaves(r.tree))),...leaves(t.end)]:t.branches?t.branches.flatMap(leaves):[t];
  // Replaying a collision requires the entire prefix of that team's dance.
  // Later steps still belong to the performance and must be legal.
  function lastUsed(grade){
    const last=new Map();
    for(const step of grade.path)for(const r of step.rejected)for(const hit of leaves(r.tree))
      last.set(hit.team,Math.max(last.get(hit.team)??0,hit.step));
    return last;
  }
  function evidence(s){
    const hits=s.rejected.flatMap(r=>leaves(r.tree));
    return {pair:[...new Set(hits.map(h=>h.team))].sort((a,b)=>a-b),steps:Math.max(...hits.map(h=>h.step))};
  }
  function engine({size,dots,dancers,givens},deadline=Infinity){
    dancers=dancers.map(root.WaltzInference.observed);
    const rules=createWaltzRules(size),n=size*size,L=size+1,slot=([x,y])=>x+size*y;
    const states=Array.from({length:L*L},(_,s)=>{
      const x=s%L,y=Math.floor(s/L);
      return {dots:new Set(dots.map(i=>(i%L+x)%L+L*((Math.floor(i/L)+y)%L))),
        next:rules.deltas.map(([a,b])=>(x+a+L)%L+L*((y+b+L)%L))};
    });
    const teams=dancers.map(t=>({...t,actions:t.moves.map((d,i)=>{
      const to=t.points[i+1],axis=i%3===2?t.split[(i-2)/3]:undefined;
      return {from:t.points[i],to,d,axis,cells:[slot(to),...(axis===undefined?[]:rules.splitFeet(to,axis).map(slot))]};
    })}));
    const initial=Array(n).fill(-1);
    for(const [c,d] of givens)initial[c]=d;

    // Each forbidden conjunction includes only distinct unknowns actually
    // consumed on the way to the collision. Shorter witnesses are easier to read.
    function conflicts(known,depth,limit=Infinity){
      const board=known.slice(),pending=[],hits=new Map();
      for(const t of teams){
        function fail(step){
          const vars=pending.slice().sort((a,b)=>a-b),key=vars.join(',');
          if(!hits.has(key)||hits.get(key).step>step)hits.set(key,{vars,team:t.id,step});
        }
        function walk(i,s){
          if(i>=t.actions.length||i>=limit)return;
          const {from,to,d,axis,cells}=t.actions[i];
          if(rules.blocked(states[s].dots,from,d)){fail(i+1);return;}
          function choose(j,moved){
            if(j===cells.length){
              if(axis!==undefined){
                if(rules.splitSweep(states[moved].dots,to,axis,board)){fail(i+1);return;}
                moved=states[states[moved].next[board[cells[1]]]].next[board[cells[2]]];
              }
              walk(i+1,moved);return;
            }
            const c=cells[j],old=board[c];
            if(old<0&&pending.length>=depth)return;
            for(const dir of old<0?dirs:[old]){
              if(old<0){board[c]=dir;pending.push(code(c,dir));}
              const next=j?moved:states[s].next[dir];
              if(!j&&(rules.sweepsLanding(states[s].dots,to,dir)||
                  (axis!==undefined&&rules.splitBlock(states[next].dots,to,axis))))fail(i+1);
              else choose(j+1,next);
              if(old<0){pending.pop();board[c]=-1;}
            }
          }
          choose(0,s);
        }
        walk(0,0);
      }
      return [...hits.values()].sort((a,b)=>a.step-b.step);
    }
    // A forced value remains usable inside the current assumption. Its proof
    // closes before the next test, so sibling deductions do not add depth.
    function direct(a){
      const rows=conflicts(a,1),byCell=new Map();
      for(const r of rows){
        const tree={team:r.team,step:r.step,depth:0};
        if(!r.vars.length)return {hit:tree};
        const v=r.vars[0],c=v>>2;
        if(!byCell.has(c))byCell.set(c,new Map());
        byCell.get(c).set(v%4,tree);
      }
      return {byCell};
    }
    function step(cell,failed){
      const rejected=[...failed].map(([dir,tree])=>({dir,tree}));
      return {cell,dir:dirs.find(d=>!failed.has(d)),depth:1+Math.max(...rejected.map(r=>r.tree.depth)),rejected};
    }
    function scan(a,depth,firstOnly=false){
      const {hit,byCell}=direct(a);
      if(hit)return {hit};
      const out=[];
      // A direct contradiction always wins. Before trying nested cases,
      // consume every deduction that needs only a single live assumption.
      for(const [c,m] of byCell){
        if(m.size===4)return {hit:{cell:c,branches:dirs.map(d=>m.get(d)),depth:1}};
        if(m.size===3)out.push(step(c,m));
      }
      if(out.length||depth===1)return {out};
      // At a single-layer fixed point a two-layer test can add information
      // only if its first new collision involves at most two unknown cells.
      const relevant=depth===2?new Set(conflicts(a,2).flatMap(r=>r.vars.map(v=>v>>2))):null;
      for(let c=0;c<n;c++){
        if(a[c]>=0||(relevant&&!relevant.has(c)))continue;
        const failed=byCell.get(c)??new Map();
        for(const d of dirs)if(!failed.has(d)){
          const trial=a.slice();trial[c]=d;
          const tree=contradiction(trial,depth-1);
          if(tree)failed.set(d,tree);
        }
        if(failed.size===4)return {hit:{cell:c,branches:dirs.map(d=>failed.get(d)),depth:1+Math.max(...[...failed.values()].map(t=>t.depth))}};
        if(failed.size===3){
          out.push(step(c,failed));
          if(firstOnly)break;
        }
      }
      return {out};
    }
    function contradiction(a,depth){
      const chain=[];
      while(true){
        if(Date.now()>deadline)throw stop;
        // Try cheaper tests first even under a temporary assumption.
        let result;
        for(let k=1;k<=depth;k++){
          result=scan(a,k,true);
          if(result.hit||result.out.length)break;
        }
        if(result.hit)return chain.length?{chain,end:result.hit,depth:Math.max(result.hit.depth,...chain.map(s=>s.depth))}:result.hit;
        if(!result.out.length)return null;
        for(const s of result.out){chain.push(s);a[s.cell]=s.dir;}
      }
    }
    function deductions(known,depth){
      const {out=[]}=scan(known,depth);
      return out.sort((a,b)=>{
        const x=evidence(a),y=evidence(b);
        return Number(x.pair.length<2)-Number(y.pair.length<2)||x.steps-y.steps;
      });
    }
    return {initial,deductions};
  }
  function measure(input,{deadline=Infinity,maxStates=12000,target}={}){
    const {initial,deductions}=engine(input,deadline);
    const cache=new Map(),closed=new Map();
    function choices(a,k){
      const key=a.join('')+'/'+k;
      if(!cache.has(key)){
        if(Date.now()>deadline||cache.size>=maxStates)throw stop;
        cache.set(key,deductions(a,k));
      }
      return cache.get(key);
    }
    function closure(a){
      const key=a.join('');
      if(closed.has(key))return closed.get(key);
      const board=a.slice(),steps=[];
      while(true){
        const next=choices(board,1);
        if(!next.length)break;
        for(const s of next){board[s.cell]=s.dir;steps.push(s);}
      }
      const result={board,steps};closed.set(key,result);return result;
    }
    // Monotonicity: fixing a proven cell cannot invalidate another proof.
    // Exhaust level one for free. Breadth first search over the resulting
    // boards proves the exact minimum up to three breakthroughs. Beyond
    // that threshold a complete two-layer proof already certifies medium.
    function second(){
      let queue=[closure(initial)];
      const seen=new Set();
      for(let depth=0;queue.length&&depth<=3;depth++){
        const next=[];
        for(const item of queue){
          if(!item.board.includes(-1))return item.steps;
          if(depth===3)continue;
          const key=item.board.join('');
          if(seen.has(key))continue;
          seen.add(key);
          for(const s of choices(item.board,2)){
            const a=item.board.slice();a[s.cell]=s.dir;
            const rest=closure(a);
            next.push({board:rest.board,steps:[...item.steps,s,...rest.steps]});
          }
        }
        queue=next;
      }
      return null;
    }
    // Exhausting all weaker deductions before trying a third layer proves
    // whether depth three is necessary, regardless of the order of those moves.
    function greedy(max){
      let a=initial.slice(),steps=[];
      while(a.includes(-1)){
        const rest=closure(a);a=rest.board.slice();steps.push(...rest.steps);
        if(!a.includes(-1))break;
        let next=choices(a,2);
        if(!next.length&&max===3)next=choices(a,3);
        if(!next.length)return null;
        const s=next[0];a[s.cell]=s.dir;steps.push(s);
      }
      return steps;
    }
    try{
      if(target==='intro'&&closure(initial).board.includes(-1))return {error:'无法全程单层推出。'};
      let path=greedy(2);
      if(!path&&target&&target!=='hard')return {error:'双层以内未能推完全盘。'};
      if(path&&target==='hard')return {error:'无需三层假设。'};
      if(path&&path.filter(s=>s.depth===2).length>1)path=second()??path;
      if(!path)path=greedy(3);
      if(!path)return {error:'按逐格排除规则，三层以内未能推完全盘。'};
      const counts=[0,0,0,0];for(const s of path)counts[s.depth]++;
      const level=counts[3]?'hard':counts[2]>=4?'medium':counts[2]===3?'easy':counts[2]?'gap':'intro';
      return {level,counts,path};
    }catch(e){if(e===stop)return {error:'本次未能在搜索限额内确认难度。'};throw e;}
  }
  // Independent proof checker for larger boards. It knows no planted arrows
  // and does not reuse the deduction engine's collision tables. Every rejected
  // value must fail a real replay, or exhaust all four directions of another
  // unknown. Local deductions are discarded when their assumption is closed.
  function certify(input,grade,compact=false){
    const alternatives=[];
    const {size,dots,dancers,givens}=input,rules=createWaltzRules(size);
    const board=Array(size*size).fill(-1),valid=d=>dirs.includes(d);
    for(const [c,d] of givens)board[c]=d;
    function contradiction(t,a){
      if(t.chain)return t.chain.every(s=>prove(s,a))&&contradiction(t.end,a);
      if(t.branches){
        if(a[t.cell]!==-1||t.branches.length!==4)return false;
        return dirs.every(d=>{const b=a.slice();b[t.cell]=d;return contradiction(t.branches[d],b);});
      }
      if(t.step>root.WaltzInference.proofSteps)return false;
      const team=dancers[t.team-1];
      if(!team||team.id!==t.team)return false;
      const hit=rules.submissionTrace({dots,arrows:a},root.WaltzInference.observed(team)).failure;
      if(hit?.step!==t.step||!['blocked','sweep'].includes(hit.type))return false;
      if(compact){
        const choices=[{team:t.team,step:t.step}];
        for(const other of dancers){
          if(other.id===t.team)continue;
          const h=rules.submissionTrace({dots,arrows:a},root.WaltzInference.observed(other)).failure;
          if(h&&['blocked','sweep'].includes(h.type))choices.push({team:other.id,step:h.step});
        }
        alternatives.push({leaf:t,choices});
      }
      return true;
    }
    function prove(s,a){
      if(a[s.cell]!==-1||!valid(s.dir)||s.rejected.length!==3)return false;
      const used=new Set([s.dir]);
      for(const r of s.rejected){
        if(!valid(r.dir)||used.has(r.dir))return false;
        const b=a.slice();b[s.cell]=r.dir;
        if(!contradiction(r.tree,b))return false;
        used.add(r.dir);
      }
      a[s.cell]=s.dir;return true;
    }
    if(!grade.path.every(s=>prove(s,board))||board.includes(-1))return null;
    if(dancers.some(t=>rules.submissionTrace({dots,arrows:board},t).failure))return null;
    if(compact){
      // For each rejection retain at least one actual collision under the
      // same assumptions. Minimize the latest step first, then trim each
      // team's required prefix while preserving every rejection.
      const cap=Math.max(...alternatives.map(x=>Math.min(...x.choices.map(h=>h.step))));
      const limits=new Map(dancers.map(t=>[t.id,cap]));
      const fits=h=>h.step<=limits.get(h.team);
      for(const t of dancers){
        let need=0;
        for(const {choices} of alternatives){
          if(choices.some(h=>h.team!==t.id&&fits(h)))continue;
          need=Math.max(need,choices.find(h=>h.team===t.id).step);
        }
        limits.set(t.id,need);
      }
      for(const {leaf,choices} of alternatives)Object.assign(leaf,choices.filter(fits).sort((a,b)=>a.step-b.step)[0]);
    }
    return board;
  }
  function summary(grade){
    const {counts:c,level}=grade;
    return (names[level]??'未归档')+' · 单层 '+c[1]+' 格 · 双层 '+c[2]+' 次 · 三层 '+c[3]+' 次';
  }
  function attach(puzzle,level,grade=measure(puzzle,{deadline:Date.now()+4500})){
    if(grade.error)return {error:grade.error};
    if(grade.level!==level)return {error:'当前路线实测为「'+summary(grade)+'」，不符合所选档位。可点击「自动出题」重新编排。'};
    const known=new Map(puzzle.givens);
    for(const s of grade.path){
      if(known.has(s.cell)||puzzle.arrows[s.cell]!==s.dir)return {error:'逐格推理与唯一解校验不一致。'};
      known.set(s.cell,s.dir);
    }
    if(known.size!==puzzle.size**2)return {error:'推理未覆盖全盘。'};
    const first=grade.path[0];
    if(!first)return {error:'分档题至少需要一个待填格。'};
    const start=evidence(first);
    if(start.steps>5)return {error:'这道题缺少前五步内的推理入口。'};
    puzzle.grade=grade;
    puzzle.early={...start,cells:[first.cell],joint:[]};
    return {puzzle};
  }
  root.WaltzDifficulty={names,measure,engine,summary,attach,evidence,lastUsed,certify};
})(globalThis);
