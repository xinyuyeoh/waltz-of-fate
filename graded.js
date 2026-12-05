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
    const result=I.validate(size,dancers.map(t=>t.points),dots,Date.now()+3000,dancers.map(t=>t.split),givens);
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
    const D=root.WaltzDifficulty,S=root.WaltzShort,c=root.WaltzInference.centerIndex(size);
    const deadline=Date.now()+7500,seen=new Set();
    let best,score=Infinity;
    const verified=[];
    const measure=(p,target)=>D.measure(p,{target,deadline:Math.min(deadline,Date.now()+650)});
    function attempt(p){
      if(Date.now()>=deadline)return best||true;
      if(clueCount&&centerDir!==undefined&&p.arrows[c]!==centerDir)return;
      if(!S.fillCast(p,teamCount))return;
      S.varyStarts(p);
      const fixed=new Set([...(clueCount?[c]:[]),...(p.requiredCells||[])]);
      if(fixed.size>clueCount)return;
      const pairs=()=>Array.from(fixed,i=>[i,p.arrows[i]]);
      if(fixed.size<clueCount){
        let pool=shuffle(p.arrows.map((_,i)=>i));
        // Reveal late singles to preserve bottlenecks, or remove bottlenecks
        // when an introductory round is requested. Recheck the resulting proof.
        if(size>=7&&(level==='intro'||Math.random()<.45)){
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
      const id=JSON.stringify([p.dots,p.givens,p.dancers.map(t=>[t.points.slice(1),t.split])]);
      if(seen.has(id))return;
      seen.add(id);
      const grade=measure(p,level);
      if(grade.level!==level)return;
      const start=D.evidence(grade.path[0]),n=grade.path.length;
      if(start.steps>5)return;
      const [,,two,three]=grade.counts;
      const ratio=level==='medium'?dist(two/n,.10,.25):level==='hard'?dist(two/n,.20,.35)+dist(three/n,.05,.10):0;
      const cost=100*ratio+(grade.path[0].depth>1?4:0)+(start.pair.length<2?6:0)+start.steps+(key(avoid)===key(p.dots)?100:0);
      const result=check(p,level,grade);
      if(!result.puzzle)return;
      verified.push(result.puzzle);
      if(cost<score){best=result;score=cost;}
      if(verified.length>=5)return best;
    }
    // A last unknown cell never needs a second simultaneous assumption.
    const remaining=size*size-clueCount;
    if(remaining<({intro:1,easy:4,medium:5,hard:3})[level])
      return {error:'待填格数量不足以达到所选推理难度。已保留当前题目和设置。'};
    const seeds=[...root.WaltzLevelLayouts,...S.layouts].filter(l=>l.size===size&&l.routes.length<=teamCount);
    const priority=l=>(l.level===level?8:0)+(l.clue===Number(!!clueCount)?2:0)+(l.routes.length===teamCount?1:0);
    const options=seeds.flatMap(l=>Array.from({length:8},(_,r)=>({l,r})));
    for(let pass=0;pass<3&&Date.now()<deadline;pass++){
      shuffle(options);
      if(!pass)options.sort((a,b)=>priority(b.l)-priority(a.l));
      for(const {l,r} of options){
        if(Date.now()>=deadline)break;
        const p=S.transform(l,r%4,r>=4);
        if(pass)S.varyDots(p);
        if(attempt(p))break;
      }
      if(best)break;
    }
    if(!best&&Date.now()<deadline&&size<=8)S.candidates(config,attempt);
    if(!best&&Date.now()<deadline&&root.WaltzWide?.supports(size,teamCount))root.WaltzWide.candidates(config,attempt);
    if(best){
      const fresh=verified.filter(p=>key(p.dots)!==key(avoid));
      const choices=fresh.length?fresh:verified;
      return {puzzle:root.WaltzInference.optimize(choices.sort((a,b)=>Number(b===best.puzzle)-Number(a===best.puzzle)))};
    }
    return {error:'本次未找到通过「'+D.names[level]+'」分档和唯一解校验的题。当前题目及设置已保留，可重试或另选难度。'};
  }
  root.WaltzGraded={generate};
})(globalThis);
