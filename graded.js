// Search within the exact settings. Layout tags only order the search. Neither
// stored difficulty nor the planted solution is evidence for a deduction.
(function(root){
  const shuffle=a=>{
    for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
    return a;
  };
  const dist=(v,lo,hi)=>Math.max(0,lo-v,v-hi);
  const key=d=>d?.slice().sort((a,b)=>a-b).join('/');
  function check({size,dots,dancers,givens},level,grade){
    const I=root.WaltzInference;
    const result=I.validate(size,dancers.map(t=>t.points),dots,Date.now()+3000,dancers.map(t=>t.split),givens,null,size>=9?{level,grade}:null);
    if(result.error)return result;
    const puzzle={size,dots,...result,givens,inference:true,starts:[],goal:[-1,-1],ruleVersion:I.ruleVersion};
    return root.WaltzDifficulty.attach(puzzle,level,grade);
  }
  // On larger boards, spend only the requested clue budget. At a standstill
  // prefer the public arrow that unlocks the most further single deductions.
  function chooseEntryClues(p,fixed,count,deadline){
    const e=root.WaltzDifficulty.engine({...p,givens:[]});
    const a=e.initial;
    for(const c of fixed)a[c]=p.arrows[c];
    function close(board){
      while(Date.now()<deadline){
        const next=e.deductions(board,1);
        if(!next.length)break;
        for(const s of next)board[s.cell]=s.dir;
      }
      return board.filter(d=>d>=0).length;
    }
    while(fixed.size<count&&Date.now()<deadline){
      close(a);
      let best=-1,score=-1;
      for(const c of shuffle(a.map((_,i)=>i).filter(i=>a[i]<0)).slice(0,48)){
        const trial=a.slice();trial[c]=p.arrows[c];
        const value=close(trial);
        if(value>score){score=value;best=c;}
      }
      if(best<0)break;
      fixed.add(best);a[best]=p.arrows[best];
    }
  }
  function generate(config){
    const {size,teamCount,centerDir,clueCount,avoid,difficulty:level}=config;
    const {minSteps}=root.WaltzInference,D=root.WaltzDifficulty,S=root.WaltzShort,c=root.WaltzInference.centerIndex(size);
    const retry=config.retry,deadline=Date.now()+(retry?24000:9000);
    const seen=new Set(retry?.seen||[]),tested=new Set();
    const lighter=new Set(retry?.lighter||[]),adjusted=new Set();
    const stats={light:0,deep:0,limit:0,opening:0,invalid:0};
    // Only the observations affect grading. Remember equivalent prefixes
    // across retries, including starts that lead to the same first landing.
    function fingerprint(p){
      const text=JSON.stringify([key(p.dots),p.givens.slice().sort((a,b)=>a[0]-b[0]),p.dancers.map(t=>[t.points.slice(1),t.split])]);
      let a=2166136261,b=5381;
      for(let i=0;i<text.length;i++){const v=text.charCodeAt(i);a=Math.imul(a^v,16777619);b=Math.imul(b,33)^v;}
      return a+'.'+b;
    }
    let best,score=Infinity;
    const verified=[];
    const measure=(p,target)=>D.measure(p,{target,deadline:Math.min(deadline,Date.now()+(retry?6500:size>=9?4000:1800))});
    // If the observations give too much away, shorten individual dances
    // while retaining a full two-layer proof. This can turn an introductory
    // puzzle into a medium one without changing any public arrows.
    function tune(p){
      const teams=p.dancers.slice();
      const end=Math.min(deadline,Date.now()+550);
      for(const i of shuffle(teams.map((_,i)=>i))){
        const t=teams[i];let lo=minSteps,hi=t.moves.length;
        while(lo<hi&&Date.now()<end){
          const m=(lo+hi)>>1,trial=teams.slice();
          trial[i]={...t,points:t.points.slice(0,m+1),moves:t.moves.slice(0,m),split:t.split.slice(0,Math.floor(m/3))};
          const engine=D.engine({...p,dancers:trial}),board=engine.initial.slice();
          while(Date.now()<end){
            const next=engine.deductions(board,2);
            if(!next.length)break;
            for(const s of next)board[s.cell]=s.dir;
          }
          if(board.includes(-1))lo=m+1;
          else{teams[i]=trial[i];hi=m;}
        }
      }
      return {...p,dancers:teams};
    }
    function attempt(p,adapt=false){
      if(Date.now()>=deadline)return best||true;
      if(clueCount&&centerDir!==undefined&&p.arrows[c]!==centerDir)return;
      if(!S.extend(p))return;
      // With spare teams a short distinct prefix preserves every deduction
      // of the original cast. Also try fresh choreography on later passes.
      if(p.core?.length&&!adapt&&p.dancers.length<teamCount){
        const used=new Set(p.dancers.map(t=>String(t.points)));
        for(const t of shuffle(p.dancers.slice())){
          if(p.dancers.length===teamCount)break;
          const k=minSteps,points=t.points.slice(0,k+1);
          if(t.moves.length<=k||used.has(String(points)))continue;
          used.add(String(points));
          const i=p.dancers.length;
          p.dancers.push({id:i+1,side:i%2,points,moves:t.moves.slice(0,k),split:t.split.slice(0,Math.floor(k/3))});
        }
      }
      if(!S.fillCast(p,teamCount))return;
      S.varyStarts(p);
      const fixed=new Set([...(clueCount?[c]:[]),...(p.requiredCells||[])]);
      if(fixed.size>clueCount)return;
      const pairs=()=>Array.from(fixed,i=>[i,p.arrows[i]]);
      if(fixed.size<clueCount){
        let pool=shuffle(p.arrows.map((_,i)=>i));
        // Reveal late singles to preserve bottlenecks, or remove bottlenecks
        // when an introductory round is requested. Recheck the resulting proof.
        if(level==='medium'&&p.core?.length&&!adapt){
          // Keep the cells that need nested reasoning hidden. The core only
          // selects positions within the existing budget. It is never a clue.
          const protectedCells=new Set(p.core);
          pool.sort((a,b)=>Number(protectedCells.has(a))-Number(protectedCells.has(b)));
        }else if(size>=7&&(level==='intro'||Math.random()<.45)){
          const budget=level==='intro'?clueCount:Math.max(fixed.size,clueCount-Math.floor(Math.random()*4));
          chooseEntryClues(p,fixed,budget,Math.min(deadline,Date.now()+180));
        }else if(Math.random()<.65){
          const base=measure({...p,givens:pairs()});
          if(base.path){
            const ordered=base.path.slice().reverse();
            if(level==='intro')ordered.sort((a,b)=>b.depth-a.depth);
            else ordered.sort((a,b)=>a.depth-b.depth);
            pool=ordered.map(s=>s.cell);
          }
        }
        for(const i of pool){if(fixed.size===clueCount)break;fixed.add(i);}
      }
      p.givens=pairs();
      if(p.givens.length!==clueCount)return;
      return evaluate(p,adapt);
    }
    function evaluate(p,adapt){
      const id=fingerprint(p);
      if(tested.has(id)||seen.has(id)){
        if(adapt&&level==='medium'&&lighter.has(id)&&!adjusted.has(id)&&Date.now()<deadline){
          adjusted.add(id);
          return evaluate(tune(p),false);
        }
        return;
      }
      tested.add(id);
      const grade=measure(p,level);
      if(grade.error?.includes('限额')){stats.limit++;return;}
      seen.add(id);
      if(grade.level!==level){
        if(grade.path){
          stats.light++;lighter.add(id);
          if(adapt&&level==='medium'&&Date.now()<deadline)return evaluate(tune(p),false);
        }else stats.deep++;
        return;
      }
      const start=D.evidence(grade.path[0]),n=grade.path.length;
      if(start.steps>5){stats.opening++;return;}
      const [,,two,three]=grade.counts;
      const ratio=level==='medium'?dist(two/n,.10,.25):level==='hard'?dist(two/n,.20,.35)+dist(three/n,.05,.10):0;
      const cost=100*ratio+(grade.path[0].depth>1?4:0)+(start.pair.length<2?6:0)+start.steps+(key(avoid)===key(p.dots)?100:0);
      if(new Set(p.dancers.map(t=>JSON.stringify([t.points,t.split]))).size!==teamCount){stats.invalid++;return;}
      const result=check(p,level,grade);
      if(!result.puzzle){stats.invalid++;seen.delete(id);return;}
      verified.push(result.puzzle);
      if(cost<score){best=result;score=cost;}
      if(verified.length>=(size>=8?3:5))return best;
    }
    // A last unknown cell never needs a second simultaneous assumption.
    const remaining=size*size-clueCount;
    if(remaining<({intro:1,easy:4,medium:5,hard:3})[level])
      return {error:'待填格数量不足以达到所选推理难度。已保留当前题目和设置。'};
    const seeds=[...root.WaltzLevelLayouts,...S.layouts].filter(l=>l.size===size&&l.routes.length<=teamCount);
    const priority=l=>(level==='medium'&&l.core?.length&&l.core.length<=remaining?16:0)+(l.level===level?8:0)+(l.clue===Number(!!clueCount)?2:0)+(l.routes.length===teamCount?1:0);
    const options=seeds.flatMap(l=>Array.from({length:8},(_,r)=>({l,r})));
    // Reserve time for actual route changes. Spending the whole budget on
    // rotations of an unsuitable layout made repeated clicks unproductive.
    const firstUntil=Date.now()+(retry?3200:4700);
    for(let pass=0;pass<4&&Date.now()<deadline;pass++){
      shuffle(options);
      if(!pass)options.sort((a,b)=>priority(b.l)-priority(a.l));
      for(const {l,r} of options){
        if(Date.now()>=deadline||(!pass&&Date.now()>=firstUntil))break;
        const p=S.transform(l,r%4,r>=4);
        if(pass>=2)S.varyDots(p);
        if(attempt(p,pass>0))break;
      }
      if(best)break;
    }
    if(!best&&Date.now()<deadline&&size<=8)S.candidates(config,p=>attempt(p,true));
    if(!best&&Date.now()<deadline&&root.WaltzWide?.supports(size,teamCount))root.WaltzWide.candidates(config,p=>attempt(p,true));
    if(best){
      const fresh=verified.filter(p=>key(p.dots)!==key(avoid));
      const choices=fresh.length?fresh:verified;
      return {puzzle:root.WaltzInference.optimize(choices.sort((a,b)=>Number(b===best.puzzle)-Number(a===best.puzzle)))};
    }
    const setting=size+'×'+size+'、'+teamCount+' 组、公开 '+clueCount+' 格';
    const details=[
      [stats.light,'套推理层数或次数不符'],[stats.deep,'套未能在所选层数内推完全盘'],
      [stats.limit,'套计算超时'],[stats.opening,'套前五步缺少推理入口'],[stats.invalid,'套未通过全盘复核']
    ].filter(([n])=>n).map(([n,label])=>n+label);
    if(!seeds.length&&!root.WaltzWide?.supports(size,teamCount))
      return {error:setting+' 暂无可用的自动编排方案。可手动编排后验证，当前题目已保留。'};
    const reason=details.length?'本轮'+details.join('，')+'。':'本轮没有找到满足当前盘面、队数和公开条件的新编排。';
    return {error:setting+'，暂未找到「'+D.names[level]+'」题。'+reason+'原题和设置已保留。',
      retry:{seen:[...seen].slice(-12000),lighter:[...lighter].slice(-6000)},stats};
  }
  root.WaltzGraded={generate};
})(globalThis);
