(function(root){
  const minSize=5,maxSize=16;
  const maxTeams=20,maxVisitors=5,minSteps=5,maxSteps=10,proofSteps=5,ruleVersion=20;
  // For an even board, disclose the upper-left of the four central cells.
  const centerIndex=size=>Math.floor((size-1)/2)*(size+1);
  const maxClues=size=>size*size-1;
  const validCount=(size,n)=>Number.isInteger(n)&&n>=0&&n<=maxClues(size);
  // Legacy puzzles stored only the public centre direction. An explicit []
  // means that even the centre must be inferred.
  const asPairs=(size,value)=>Array.isArray(value)?value:value===undefined?[]:[[centerIndex(size),value]];
  function givens(p){
    const size=p.size??10;
    return p.givens??asPairs(size,p.arrows?.[centerIndex(size)]??p.centerDir);
  }
  const turns=[0,1,2,3];
  const maxSearchNodes=4000000,validationMs=2400;
  const validDotCount=(size,count)=>Number.isInteger(count)&&count>=2&&count<=(size+1)**2;
  const validSize=size=>Number.isInteger(size)&&size>=minSize&&size<=maxSize;
  const cellName=([x,y])=>`第 ${y+1} 行第 ${x+1} 列`;
  function splitFor([x,y],heading,size){
    const horizontal=x>0&&x<size-1,vertical=y>0&&y<size-1;
    if(heading%2===0&&horizontal)return 0;
    if(vertical)return 2;
    if(horizontal)return 0;
    return -1;
  }
  const shuffle=items=>items.map(value=>({value,order:Math.random()}))
    .sort((a,b)=>a.order-b.order).map(item=>item.value);

  // Only travelling steps count. Extending and returning a foot is one pose.
  function pacingError(points){
    const visits=new Map(),edges=new Map();
    let reversals=0;
    for(let i=0;i<points.length;i++){
      const key=points[i].join(',');
      visits.set(key,(visits.get(key)||0)+1);
      if(i>=2&&key===points[i-2].join(',')&&++reversals>1)
        return `第 ${i} 步再次原路折返。每队最多直接折返一次，请换一个相邻格。`;
      if(visits.get(key)>2)return `第 ${i} 步第三次经过同一格。请换格，避免反复折返。`;
      if(i){
        const edge=[points[i-1].join(','),key].sort().join('/');
        edges.set(edge,(edges.get(edge)||0)+1);
        if(edges.get(edge)>2)return `第 ${i} 步第三次经过同一条边。请换格，避免反复折返。`;
      }
    }
    return '';
  }
  // Index zero is outside. Each on-board landing counts, including entry.
  const validLimit=n=>Number.isSafeInteger(n)&&n>=minSteps;
  function withEntry(size,cells,dots){
    if(!cells.length)return [];
    const r=createWaltzRules(size),p=cells[0],d=r.ports(p,new Set(dots))[0]??r.ports(p)[0];
    return [d===undefined?[-1,-1]:r.outside(p,d),...cells];
  }
  function lengthError(points,id,maxSteps=10){
    if(!validLimit(maxSteps))return '舞步上限须为至少 5 的整数。';
    const count=Array.isArray(points)?Math.max(0,points.length-1):0;
    if(count>maxSteps)return `第 ${id} 组目前 ${count} 步，每队最多走 ${maxSteps} 步。`;
    if(count<minSteps)return `第 ${id} 组目前 ${count} 步，每队至少走 ${minSteps} 步，还需 ${minSteps-count} 步。踏入边缘格计第 1 步，双分点地不另计步。`;
    return '';
  }
  // Count teams, not contacts. The start, every landing and both feet
  // belong to the same visit set for the whole performance.
  function traffic(size,dancers){
    const rules=createWaltzRules(size),cells=Array.from({length:size*size},()=>new Set());
    for(const t of dancers){
      function visit([x,y]){
        if(x>=0&&y>=0&&x<size&&y<size)cells[y*size+x].add(t.id);
      }
      t.points.forEach((point,i)=>{
        visit(point);
        if(i&&i%3===0&&turns.includes(t.split?.[i/3-1]))
          rules.splitFeet(point,t.split[i/3-1]).forEach(visit);
      });
    }
    const peak=Math.max(...cells.map(c=>c.size)),over=cells.findIndex(c=>c.size>maxVisitors);
    if(over<0)return {cells,peak};
    const name=String.fromCharCode(65+over%size)+(Math.floor(over/size)+1),ids=[...cells[over]];
    return {cells,peak,code:'crowded',error:`${name} 有 ${ids.length} 组经过（${ids.join('、')} 号），每格最多 ${maxVisitors} 组。起点、落脚和两侧点地均计入，同队只算一次。`};
  }
  function solve(size,routes,dots,deadline,observedSplits,clues,proof){
    if(!validSize(size))return {error:`盘面边长需为 ${minSize}–${maxSize} 格。`};
    const {deltas,blocked,lattice,splitBlock,splitFeet,splitSweep,sweepsLanding}=createWaltzRules(size);
    const inside=point=>Array.isArray(point)&&point.length===2&&
      point.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const slot=([x,y])=>y*size+x;
    if(!Array.isArray(routes)||routes.length!==maxTeams)return {error:'请设置 20 组舞者的路线。'};
    const known=new Map();
    for(const pair of asPairs(size,clues)){
      if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||pair[0]<0||
          pair[0]>=size*size||known.has(pair[0])||!turns.includes(pair[1]))return {error:'请检查初始公开箭头。'};
      known.set(...pair);
    }
    if(!Array.isArray(dots)||!validDotCount(size,dots.length)||dots.some(dot=>!Number.isInteger(dot)||dot<0||dot>=lattice*lattice)||
        new Set(dots).size!==dots.length)return {error:'初始红点位置有误。'};
    const initial=new Set(dots),dancers=[];
    const advances=([x,y],dir)=>[x+deltas[dir][0],y+deltas[dir][1]];
    // Only the observed crossing constrains the arrows. Other exits may also be open.
    const canMove=(board,from,dir)=>inside(advances(from,dir))&&!blocked(board,from,dir);

    for(const [index,points] of routes.entries()){
      const id=index+1;
      const length=points.length<minSteps+1||points.length>proofSteps+1?'每队须提供 5 步推理路线。':'';
      if(length)return {error:length,code:'length'};
      if(!createWaltzRules(size).isEntry(points))return {error:`第 ${id} 组须从盘外踏入边缘格。`};
      if(!points.slice(1).every(inside))return {error:`第 ${id} 组有格子超出盘面。`};
      const pacing=pacingError(points);
      if(pacing)return {error:`第 ${id} 组${pacing}`,code:'pacing'};
      const moves=[],split=[],triggers=[];
      for(let i=1;i<points.length;i++){
        const dir=deltas.findIndex((_,candidate)=>advances(points[i-1],candidate).every((v,j)=>v===points[i][j]));
        if(dir<0)return {error:`第 ${id} 组第 ${i} 步须走到上下左右相邻一格。`};
        moves.push(dir);
        let feet=[];
        if(i%3===0){
          const orientation=observedSplits?.[index]?.[i/3-1]??splitFor(points[i],dir,size);
          if(!Number.isInteger(orientation)||orientation<0||orientation>3)
            return {error:`第 ${id} 组第 ${i} 步无法双分点地（${cellName(points[i])}）。`};
          feet=splitFeet(points[i],orientation);
          if(!feet.every(inside))return {error:`第 ${id} 组第 ${i} 步双分点地超出盘面。`};
          split.push(orientation);
        }
        triggers.push([slot(points[i]),...feet.map(slot)]);
      }
      if(!canMove(initial,points[0],moves[0]))return {error:`第 ${id} 组的第一步被初始激光挡住。`};
      dancers.push({id,side:index%2,points,moves,split,triggers});
    }

    const load=traffic(size,dancers);if(load.error)return load;
    // The final landing and split still constrain their arrows through sweep safety.
    const observed=new Set(dancers.flatMap(team=>team.triggers.flat()));
    for(const c of known.keys())observed.add(c);
    if(observed.size!==size*size)return {error:`有 ${size*size-observed.size} 个待填格未在前 5 步触发。`,code:'coverage',
      missing:Array.from({length:size*size},(_,i)=>i).filter(i=>!observed.has(i))};

    const boards=new Map([[0,initial]]);
    function state(x,y){
      const key=x+y*lattice;
      if(!boards.has(key))boards.set(key,new Set(dots.map(dot=>
        (dot%lattice+x)%lattice+((Math.floor(dot/lattice)+y)%lattice)*lattice)));
      return boards.get(key);
    }
    const stateCount=size*size*lattice*lattice;
    const sweepMasks=new Int8Array(stateCount).fill(-1);
    // Many partial solutions revisit the same extended legs and translated
    // board. Cache only fully specified foot arrows, using the shared rules.
    const splitMasks=new Map();
    function splitHits(board,position,orientation,cells,arrows){
      let cache=splitMasks.get(board);
      if(!cache){cache=new Map();splitMasks.set(board,cache);}
      const key=((slot(position)*4+orientation)*4+arrows[cells[1]])*4+arrows[cells[2]];
      if(!cache.has(key))cache.set(key,splitSweep(board,position,orientation,arrows));
      return cache.get(key);
    }
    const positionKey=(position,a,b)=>(a+b*lattice)*size*size+slot(position);
    function sweptAt(position,direction,a,b){
      const key=positionKey(position,a,b);
      if(sweepMasks[key]<0){
        const board=state(a,b);
        let mask=0;
        for(const dir of turns)if(sweepsLanding(board,position,dir))mask|=1<<dir;
        sweepMasks[key]=mask;
      }
      return (sweepMasks[key]&(1<<direction))!==0;
    }
    const wrap=value=>(value+lattice)%lattice;
    const arrows=Array(size*size).fill(-1),solutions=[];
    for(const [cell,dir] of known)arrows[cell]=dir;
    if(proof)for(const [cell,dir] of proof.known){
      if(known.has(cell)&&known.get(cell)!==dir)return {error:'假设与公开箭头冲突。'};
      arrows[cell]=dir;
    }
    let budget=maxSearchNodes;
    function branches(team,{step,x,y},maxChoices,rejected){
      const cells=team.triggers[step];
      const position=team.points[step+1],next=team.moves[step+1];
      const split=step%3===2?team.split[Math.floor(step/3)]:undefined;
      const options=[],pending=[];
      function apply(i,a,b,splitBoard){
        if(options.length>maxChoices)return;
        if(i===1&&split!==undefined){
          splitBoard=state(a,b);
          if(splitBlock(splitBoard,position,split)){rejected?.(pending);return;}
        }
        if(i===cells.length){
          if(splitBoard&&splitHits(splitBoard,position,split,cells,arrows)){rejected?.(pending);return;}
          if(next===undefined||canMove(state(a,b),position,next))
            options.push({x:a,y:b,values:pending.slice()});
          else rejected?.(pending);
          return;
        }
        const cell=cells[i];
        const known=arrows[cell];
        for(const dir of known>=0?[known]:turns){
          if(i===0&&sweptAt(position,dir,a,b)){
            if(rejected)rejected(known<0?[...pending,[cell,dir]]:pending);
            continue;
          }
          if(known<0){arrows[cell]=dir;pending.push([cell,dir]);}
          const [dx,dy]=deltas[dir];
          apply(i+1,wrap(a+dx),wrap(b+dy),splitBoard);
          if(known<0){arrows[cell]=-1;pending.pop();}
        }
      }
      apply(0,x,y);
      return options;
    }
    function advanceKnown(team,mark){
      let {step,x,y}=mark;
      while(step<team.moves.length){
        const cells=team.triggers[step];
        if(cells.some(cell=>arrows[cell]<0))break;
        if(sweptAt(team.points[step+1],arrows[cells[0]],x,y))return null;
        for(const [i,cell] of cells.entries()){
          const [dx,dy]=deltas[arrows[cell]];
          x=wrap(x+dx);y=wrap(y+dy);
          if(i===0&&step%3===2){
            const board=state(x,y),position=team.points[step+1],split=team.split[Math.floor(step/3)];
            if(splitBlock(board,position,split)||splitHits(board,position,split,cells,arrows))return null;
          }
        }
        if(step+1<team.moves.length&&!canMove(state(x,y),team.points[step+1],team.moves[step+1]))return null;
        step++;
      }
      return {step,x,y};
    }

    // A proof follows exactly the same search as validation. Keep the successful
    // spine and its rejected siblings. A deeper contradiction is reconstructed
    // only when the reader expands that assumption, so large trees stay cheap.
    const replay=proof?createWaltzRules(size):null;
    function conflict(team,values=[]){
      const board=arrows.slice();
      for(const [c,d] of values)board[c]=d;
      const hit=replay.submissionTrace({dots,arrows:board},team).failure;
      if(!hit||hit.type==='missing')throw new Error('未能复现方向冲突');
      return {team:team.id,step:hit.step,kind:hit.kind,reason:hit.reason};
    }
    function describe(team,mark,rest){
      const rejected=[];
      branches(team,mark,Infinity,values=>rejected.push({values:values.slice(),...conflict(team,values)}));
      const cells=team.triggers[mark.step];
      return {team:team.id,step:mark.step+1,shift:[mark.x,mark.y],cells,
        rejected:rejected.concat(rest)};
    }
    // On larger boards discard partial assignments that cannot even trace
    // every route with consistent candidate directions. This only rules out
    // branches. The exact search must still establish uniqueness. When the
    // reader expands a branch, always compute its first real decision or hit.
    let propagation;
    function search(progress,depth=0){
      if(solutions.length>1||--budget<0)return;
      if(budget%64===0&&Date.now()>=deadline){budget=-1;return;}
      let nextIndex=-1,choices=null;
      for(const [i,team] of dancers.entries()){
        const mark=advanceKnown(team,progress[i]);
        if(!mark)return proof?{collision:team.id}:undefined;
        progress[i]=mark;
        if(mark.step>=team.moves.length)continue;
        const candidate=branches(team,mark,choices?.length??64);
        if(!candidate.length){
          if(proof&&depth===0)proof.root=describe(team,mark,[]);
          return proof?{team:team.id,step:mark.step+1}:undefined;
        }
        if(!choices||candidate.length<choices.length){
          choices=candidate;
          nextIndex=i;
        }
      }
      if(nextIndex<0){
        solutions.push(arrows.slice());
        return;
      }
      const team=dancers[nextIndex],mark=progress[nextIndex],step=mark.step+1;
      if(depth>0&&choices.length>1&&root.WaltzPropagation&&(size>=7||budget<maxSearchNodes-1500)){
        propagation??=root.WaltzPropagation.create(size,dots,dancers);
        const dead=propagation.check(arrows);
        if(dead)return proof?{team:dead.team,step:dead.step}:undefined;
      }
      const rejected=proof?[]:null;
      let accepted;
      for(const choice of choices){
        for(const [cell,dir] of choice.values)arrows[cell]=dir;
        const next=progress.slice(),before=solutions.length;
        next[nextIndex]={step,x:choice.x,y:choice.y};
        const why=search(next,depth+1);
        if(proof&&budget>=0){
          if(solutions.length>before)accepted=choice.values;
          else rejected.push({values:choice.values,...(why.collision?{collision:why.collision}:why)});
        }
        for(const [cell] of choice.values)arrows[cell]=-1;
        if(solutions.length>1||budget<0)return;
      }
      if(proof&&(accepted||depth===0)){
        for(const item of rejected)if(item.collision){
          Object.assign(item,conflict(dancers[item.collision-1],item.values));
          delete item.collision;
        }
        const node=describe(team,mark,rejected);
        if(accepted)proof.path.unshift({...node,accepted});
        if(depth===0)proof.root=node;
      }
      return proof?{team:team.id,step}:undefined;
    }
    const dead=search(dancers.map(()=>({step:0,x:0,y:0})));
    if(proof&&dead?.collision)proof.root=conflict(dancers[dead.collision-1]);
    if(solutions.length>1)return {error:'这些路线允许多套箭头，请修改路线后再验证。',code:'multiple',alternatives:solutions};
    if(budget<0)return {error:'当前路线未能在搜索限额内验证唯一，请调整路线或初始红点。',code:'timeout'};
    if(!solutions.length)return {error:'找不到同时符合跨格、落脚扫碰和双分点地的箭头，请调整路线。'};
    return {arrows:solutions[0],dancers:dancers.map(({triggers,...team})=>team)};
  }

  function travel(dancers){
    const steps=dancers.map(t=>Math.max(0,t.points.length-1));
    return {steps,min:Math.min(...steps),max:Math.max(...steps),total:steps.reduce((a,b)=>a+b,0)};
  }
  // Make the boundary structural. Even the crossing from step six to seven
  // is absent from the solver, grader, counterexamples and proof renderer.
  function observed({exitDir,...t}){
    return {...t,points:t.points.slice(0,proofSteps+1),moves:t.moves.slice(0,proofSteps),
      split:t.split.slice(0,Math.floor(proofSteps/3))};
  }
  function observations(p){return {...p,dancers:p.dancers.map(observed)};}
  function opening(size,dots,dancers,clues){
    return root.WaltzProof.opening({size,dots,dancers:dancers.map(observed),givens:asPairs(size,clues)});
  }
  function prepare(size,routes,splits,maxSteps=10){
    if(!validSize(size))return {error:'请检查盘面边长。'};
    if(routes?.length!==maxTeams)return {error:'请为全部 20 组舞者编排路线。'};
    const rules=createWaltzRules(size),inside=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const dancers=[];
    for(const [i,points] of routes.entries()){
      const id=i+1,error=lengthError(points,id,maxSteps);
      if(!error&&!rules.ports(points.at(-1)).length)return {error:`第 ${id} 组最后一步必须落在边缘格。`};
      if(error)return {error,code:'length'};
      if(!createWaltzRules(size).isEntry(points))return {error:`第 ${id} 组须从盘外踏入边缘格。`};
      if(!points.slice(1).every(inside))return {error:'第 '+id+' 组路线越界。'};
      const pacing=pacingError(points);
      if(pacing)return {error:'第 '+id+' 组'+pacing,code:'pacing'};
      const moves=[],split=[];
      for(let j=1;j<points.length;j++){
        const d=rules.deltas.findIndex(v=>v.every((x,k)=>points[j-1][k]+x===points[j][k]));
        if(d<0)return {error:'第 '+id+' 组第 '+j+' 步须移到相邻格。'};
        moves.push(d);
        if(j%3===0){
          const axis=splits?.[i]?.[j/3-1]??splitFor(points[j],d,size);
          if(!turns.includes(axis)||!rules.splitFeet(points[j],axis).every(inside))
            return {error:'第 '+id+' 组第 '+j+' 步双分点地越界。'};
          split.push(axis);
        }
      }
      dancers.push({id,side:i%2,points,moves,split});
    }
    const load=traffic(size,dancers);if(load.error)return load;
    const missing=load.cells.filter(c=>!c.size).length;
    if(missing)return {error:'完整展演还有 '+missing+' 格没有覆盖。',code:'coverage'};
    return {dancers};
  }
  function replay(size,dots,dancers,arrows){
    const rules=createWaltzRules(size);
    for(const t of dancers){
      const trace=rules.submissionTrace({dots,arrows},{...t,exitDir:undefined}),hit=trace.failure;
      if(trace.error)return {error:trace.error};
      if(hit)return {error:'第 '+t.id+' 组第 '+hit.step+' 步违规。'+hit.reason+'。',code:'performance',team:t.id,step:hit.step};
      const last=trace.steps.at(-1);
      t.exitDir=rules.ports(t.points.at(-1),new Set((last.split??last.land).dots))[0];
      if(t.exitDir===undefined)return {code:'performance',error:'第 '+t.id+' 组离场时边界被激光挡住，请更换最后的落脚格。'};
    }
    return null;
  }
  function solveObserved(input,deadline,proof){
    const p=observations(input);
    return solve(p.size,p.dancers.map(t=>t.points),p.dots,deadline,p.dancers.map(t=>t.split),p.givens,proof);
  }
  // Full dances also need a legal exit. A proof prefix ends before that exit.
  function validate(size,routes,dots,deadline=Date.now()+validationMs,splits,clues,proof){
    const pairs=asPairs(size,clues);
    const full=prepare(size,routes,splits,Number.MAX_SAFE_INTEGER);if(full.error)return full;
    const answer=solveObserved({size,dots,dancers:full.dancers,givens:pairs},deadline,proof);
    if(answer.error)return answer;
    return replay(size,dots,full.dancers,answer.arrows)||{arrows:answer.arrows,dancers:full.dancers};
  }
  function verify(input,difficulty='',deadline=Date.now()+8000){
    const {size,dots,givens:pairs,maxSteps=10}=input;
    const full=prepare(size,input.dancers?.map(t=>t.points),input.dancers?.map(t=>t.split),maxSteps);
    if(full.error)return full;
    const {dancers}=full;
    if(!Array.isArray(dots)||!validDotCount(size,dots.length)||new Set(dots).size!==dots.length||
       dots.some(i=>!Number.isInteger(i)||i<0||i>=(size+1)**2))return {error:'请检查初始红点。'};
    if(!Array.isArray(pairs)||!validCount(size,pairs.length)||pairs.some(p=>!Array.isArray(p)||p.length!==2||
       !Number.isInteger(p[0])||p[0]<0||p[0]>=size*size||!turns.includes(p[1]))||new Map(pairs).size!==pairs.length)
      return {error:'请检查公开箭头。'};
    const short=observations({size,dots,dancers,givens:pairs}),D=root.WaltzDifficulty;
    const grade=D.measure(short,{target:difficulty,deadline:Math.min(deadline,Date.now()+(difficulty?4500:550))});
    const puzzle={size,dots,dancers,givens:pairs,difficulty,inference:true,starts:[],goal:[-1,-1],ruleVersion,proofSteps,maxSteps};
    if(grade.path){
      if(difficulty&&grade.level!==difficulty)return {code:'level',error:'仅看前 5 步，实测为「'+D.summary(grade)+'」，不符合所选难度。'};
      puzzle.arrows=D.certify(short,grade,true);
      if(!puzzle.arrows||!D.certify(short,grade))return {code:'proof',error:'前 5 步的排除过程未通过独立碰撞复核。'};
      const attached=D.attach(puzzle,grade.level,grade);
      if(attached.error)return attached;
    }else{
      if(difficulty)return {code:'depth',inconclusive:!!grade.inconclusive,error:'仅看每队前 5 步无法确认所选难度。'+grade.error};
      const solved=solveObserved(short,deadline);
      if(solved.error)return {...solved,error:'仅看每队前 5 步，'+solved.error};
      puzzle.arrows=solved.arrows;
      puzzle.early=opening(size,dots,short.dancers,pairs)??{pair:[],steps:proofSteps,cells:[],joint:[]};
      try{
        root.WaltzProof.explain({...short,pair:puzzle.early.pair,steps:puzzle.early.steps});
      }catch{return {code:'proof',error:'前 5 步未通过完整推理复核。'};}
    }
    // No later observation can select between multiple solutions. Only after
    // uniqueness is established do we check the entire performance for safety.
    return replay(size,dots,dancers,puzzle.arrows)||{puzzle};
  }
  function build({size,routes,maxSteps=10,routesAreCells=false,initialDots,observedSplits,centerDir,pinCenter=false,givens:exact,clueCount=exact?.length??1,preferred,teamCount=maxTeams,previousDots,preferredGivens,difficulty=''}){
    if(teamCount!==maxTeams)return {error:'本版固定为 20 组舞者。'};
    const prepareFor=dots=>prepare(size,routesAreCells?routes.map(t=>withEntry(size,t,dots)):routes,observedSplits,maxSteps);
    const full=prepareFor(initialDots);if(full.error)return full;
    if(!validCount(size,clueCount)||exact&&exact.length!==clueCount)return {error:'请检查公开箭头数量。'};
    const deadline=Date.now()+9000;
    function attempt(dots){
      const {dancers}=initialDots?full:prepareFor(dots);
      if(exact)return verify({size,maxSteps,dots,dancers,givens:exact},difficulty,deadline);
      if(preferredGivens&&initialDots){
        const kept=verify({size,maxSteps,dots,dancers,givens:preferredGivens},difficulty,deadline);
        if(kept.puzzle||kept.code==='performance')return kept;
      }
      let last;
      for(const d of !clueCount||!pinCenter&&centerDir===undefined?[undefined]:centerDir===undefined?turns:[centerDir]){
        const pairs=asPairs(size,d);
        while(Date.now()<deadline){
          const short={size,maxSteps,dots,dancers,givens:pairs};
          const solved=solveObserved(short,Math.min(deadline,Date.now()+1800));
          if(solved.code==='multiple'&&pairs.length<clueCount){
            const [a,b]=solved.alternatives,c=a.findIndex((v,i)=>v!==b[i]);
            pairs.push([c,preferred?.[c]??a[c]]);continue;
          }
          if(solved.code==='coverage'&&pairs.length<clueCount&&preferred){
            const missing=solved.missing.filter(c=>!new Map(pairs).has(c));
            if(missing.length&&missing.length+pairs.length<=clueCount){
              for(const c of missing)pairs.push([c,preferred[c]]);continue;
            }
          }
          if(solved.error){last={...solved,error:'仅看每队前 5 步，'+solved.error};break;}
          const cells=root.WaltzGraded.fill({...short,arrows:solved.arrows},pairs.map(([i])=>i),clueCount,Math.min(deadline,Date.now()+350));
          for(const c of cells.slice(pairs.length))pairs.push([c,solved.arrows[c]]);
          last=verify(short,difficulty,deadline);break;
        }
        if(last?.puzzle){
          const pinned=pinCenter||centerDir!==undefined?centerIndex(size):undefined;
          return {puzzle:root.WaltzGraded.optimize(last.puzzle,pinned,Date.now()+1200)};
        }
      }
      return last??{error:'本轮核验超时，请重试。'};
    }
    if(initialDots)return attempt(initialDots);
    const slots=Array.from({length:(size+1)**2},(_,i)=>i);
    for(let i=0;i<400&&Date.now()<deadline;i++){
      const dots=new Set(i%3===2?[]:previousDots);
      if(i%3===2&&preferred){
        for(const c of shuffle(slots)){
          dots.add(c);
          if(replay(size,[...dots],prepareFor(dots).dancers,preferred))dots.delete(c);
        }
      }else for(const c of shuffle(slots).slice(0,1+i%4))dots.has(c)?dots.delete(c):dots.add(c);
      const r=attempt([...dots]);if(r.puzzle)return r;
    }
    return {error:'未找到适合这些路线的红点。请检查前 5 步能否独立推完全盘。'};
  }
  function createRound({size=5,maxSteps=10,teamCount=maxTeams,centerDir,pinCenter=false,clueCount=1,avoid,difficulty='',retry,disperse=false}={}){
    if(!validLimit(maxSteps))return {error:"舞步上限须为至少 5 的整数。"};
    if(!validSize(size)||!validCount(size,clueCount)||teamCount!==maxTeams||
       clueCount&&centerDir!==undefined&&!turns.includes(centerDir))return {error:'请检查盘面和公开箭头。本版固定 20 组舞者。'};
    return root.WaltzGraded.generate({size,maxSteps,centerDir,pinCenter,clueCount,avoid,difficulty,retry,disperse});
  }
  const generate=config=>createRound(config).puzzle??null;
  const defaultPuzzle=()=>root.WaltzGraded.defaultPuzzle();
  root.WaltzInference={validatePrefix:solve,reduceDots:config=>root.WaltzDots.reduce(config),withEntry,generate,createRound,build,validate,verify,prepare,splitFor,defaultPuzzle,ruleVersion,centerIndex,givens,maxClues,maxTeams,maxVisitors,traffic,minSteps,maxSteps,proofSteps,observed,observations,travel,lengthError,opening,pacingError,explain:input=>root.WaltzProof.explain(observations(input))};
})(globalThis);
