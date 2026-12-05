(function(root){
  const minSize=5,maxSize=16;
  const maxTeams=40,minSteps=1,ruleVersion=16;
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
  const maxSearchNodes=4000000,validationMs=2400,generationMs=4500;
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
  // The starting square and split/return gestures do not count as travel.
  function lengthError(points,id){
    const count=Array.isArray(points)?Math.max(0,points.length-1):0;
    if(count<minSteps)return `第 ${id} 组目前 ${count} 步，每队至少走 ${minSteps} 步，还需 ${minSteps-count} 步。起点和双分点地不计步。`;
    return '';
  }
  function validate(size,routes,dots,deadline=Date.now()+validationMs,observedSplits,clues,proof,certificate){
    if(!validSize(size))return {error:`盘面边长需为 ${minSize}–${maxSize} 格。`};
    const {deltas,blocked,lattice,splitBlock,splitFeet,splitSweep,sweepsLanding}=createWaltzRules(size);
    const inside=point=>Array.isArray(point)&&point.length===2&&
      point.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const slot=([x,y])=>y*size+x;
    if(!Array.isArray(routes)||routes.length<2||routes.length>maxTeams)return {error:'请设置 2–40 组舞者的路线。'};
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
      const length=lengthError(points,id);
      if(length)return {error:length,code:'length'};
      if(!points.every(inside))return {error:`第 ${id} 组有格子超出盘面。`};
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

    // The final landing and split still constrain their arrows through sweep safety.
    const observed=new Set(dancers.flatMap(team=>team.triggers.flat()));
    for(const team of dancers){const start=slot(team.points[0]);if(known.has(start))observed.add(start);}
    if(observed.size!==size*size)return {error:`有 ${size*size-observed.size} 格没有舞步提供箭头约束。请调整路线。`,code:'coverage'};

    if(certificate){
      const input={size,dots,dancers:dancers.map(({triggers,...t})=>t),givens:[...known]};
      const D=root.WaltzDifficulty;
      const grade=certificate.grade??D.measure(input,{target:certificate.level,deadline});
      if(grade.error)return {error:grade.error};
      if(grade.level!==certificate.level)return {error:'实际推理为「'+D.summary(grade)+'」，不符合所选难度。'};
      const arrows=D.certify(input,grade);
      if(!arrows)return {error:'逐格碰撞复核未通过，无法确认唯一解。'};
      return {arrows,dancers:input.dancers,grade};
    }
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

  // The opening never receives the solution or any later laser positions.
  function opening(size,dots,dancers,clues){
    const given=asPairs(size,clues);
    if(root.WaltzProof?.opening)return root.WaltzProof.opening({size,dots,dancers,givens:given});
    const two=root.WaltzEarly.analyze(size,dots,dancers,given);
    return two.cells.length?{...two,steps:2}:null;
  }
  const openingError=()=>({code:'opening',error:'这套路线的前几步还不足以确定新箭头。可增加公开格，或点击「自动出题」换一套路线。'});

  // Distribute spare clues, leaving a shared early landing to reason about.
  function selectClues(size,dots,{dancers,arrows},base,count){
    if(base.length===count)return base;
    const fixed=new Map(base),cells=arrows.map((_,i)=>i).filter(i=>!fixed.has(i));
    const first=team=>team.points.slice(1,4).map(([x,y])=>y*size+x);
    const quick=root.WaltzEarly.analyze(size,dots,dancers,base);
    const protect=new Set(dancers.filter(t=>quick.pair.includes(t.id)).flatMap(first));
    const distance=(a,b)=>(a%size-b%size)**2+(Math.floor(a/size)-Math.floor(b/size))**2;
    const nearest=arrows.map((_,i)=>Math.min(...base.map(([c])=>distance(i,c))));
    const ordered=[];
    while(cells.length){
      let best=0;
      for(let j=1;j<cells.length;j++)if(nearest[cells[j]]>nearest[cells[best]])best=j;
      const [next]=cells.splice(best,1);
      ordered.push(next);
      for(const c of cells)nearest[c]=Math.min(nearest[c],distance(c,next));
    }
    function attempt(reserve){
      const available=ordered.filter(c=>!reserve.has(c)).concat(ordered.filter(c=>reserve.has(c)));
      const pairs=base.concat(available.slice(0,count-base.length).map(c=>[c,arrows[c]]));
      return opening(size,dots,dancers,pairs)?pairs:null;
    }
    if(count>=size*size-3){
      const target=root.WaltzShort.denseOpening({size,dots,dancers,arrows});
      if(target&&!fixed.has(target.cell)){
        const required=new Set(target.required);
        const available=ordered.filter(c=>c!==target.cell);
        available.sort((a,b)=>Number(required.has(b))-Number(required.has(a)));
        const pairs=base.concat(available.slice(0,count-base.length).map(c=>[c,arrows[c]]));
        if(opening(size,dots,dancers,pairs)?.joint.length)return pairs;
      }
    }
    const spaced=attempt(protect);
    if(spaced)return spaced;
    for(const c of new Set(dancers.flatMap(first))){
      if(fixed.has(c))continue;
      const alternative=attempt(new Set([c]));
      if(alternative)return alternative;
    }
    return null;
  }

  function finish(size,dots,answer,pairs,{reorder=false,checkProof=false}={}){
    if(answer.error)return answer;
    if(!pairs)return openingError();
    let {arrows,dancers}=answer;
    let early=opening(size,dots,dancers,pairs);
    if(!early?.cells.length)return openingError();
    if(reorder){
      const first=new Set(early.pair);
      dancers=[...early.pair.map(id=>dancers.find(t=>t.id===id)),...dancers.filter(t=>!first.has(t.id))]
        .map((team,i)=>({...team,id:i+1,side:i%2}));
      early={...early,pair:early.pair.map((_,i)=>i+1)};
    }
    const puzzle={size,dots,arrows,dancers,early,givens:pairs,inference:true,starts:[],goal:[-1,-1],ruleVersion};
    if(checkProof){
      // Independently reconstruct all cells, starting only with what a player sees.
      const failure={code:'proof',error:'这次没有得到能逐格复核的完整推理，请重试自动出题。'};
      try{
        const input={size,dots,dancers,givens:pairs,pair:early.pair,steps:early.steps};
        const {start,path}=root.WaltzProof.explain(input);
        if(!start.accepted?.length)return failure;
        const known=new Map(pairs);
        for(const step of [start,...path])for(const [cell,dir] of step.accepted){
          if(arrows[cell]!==dir)return failure;
          known.set(cell,dir);
        }
        if(known.size!==size*size)return failure;
        puzzle.localCount=start.accepted.length+path.reduce((n,step)=>
          n+(step.direct||step.local?step.accepted.length:0),0);
      }catch(error){console.warn('推理复核未完成',error);return failure;}
    }
    return {puzzle};
  }

  function makePuzzle(size,routes,dots,deadline,observedSplits,config){
    const {centerDir,clueCount,givens:exact,preferred,checkProof,difficulty}=config;
    const finishEdited=(answer,pairs)=>{
      if(!difficulty)return finish(size,dots,answer,pairs,{checkProof});
      if(answer.error)return answer;
      if(!pairs)return openingError();
      return root.WaltzDifficulty.attach({size,dots,...answer,givens:pairs,inference:true,starts:[],goal:[-1,-1],ruleVersion},difficulty,answer.grade);
    };
    const solve=pairs=>validate(size,routes,dots,deadline,observedSplits,pairs);
    if(exact&&difficulty&&size>=9){
      const checked=validate(size,routes,dots,Date.now()+12000,observedSplits,exact,null,{level:difficulty});
      return finishEdited(checked,exact);
    }
    if(exact)return finishEdited(solve(exact),exact);
    let last;
    for(const dir of !clueCount?[undefined]:centerDir===undefined?turns:[centerDir]){
      const base=asPairs(size,dir);
      let result=solve(base);
      while(result.code==='multiple'&&base.length<clueCount&&Date.now()<deadline){
        const [a,b]=result.alternatives;
        const cell=a.findIndex((d,i)=>d!==b[i]);
        const direction=preferred?.[cell]??a[cell];
        base.push([cell,direction]);
        result=solve(base);
        if(result.error&&result.code!=='multiple'&&direction!==a[cell]){
          base[base.length-1]=[cell,a[cell]];
          result=solve(base);
        }
      }
      if(!result.error){
        const pairs=selectClues(size,dots,result,base,clueCount);
        result=finishEdited(pairs&&pairs.length>base.length?solve(pairs):result,pairs);
      }
      if(result.puzzle||['coverage','length','pacing'].includes(result.code))return result;
      if(!last||result.code==='opening'||!last.code)last=result;
      if(Date.now()>=deadline)break;
    }
    return last;
  }

  const validCast=n=>n===10||n===12;
  function build({difficulty,size,routes,initialDots,observedSplits,centerDir,givens,clueCount=givens?.length??1,preferred,teamCount,previousDots}){
    if(!validSize(size))return {error:'请检查盘面边长。'};
    // Old saved rounds can still be played. A newly edited round has a fixed cast.
    if(teamCount!==undefined&&(!validCast(teamCount)||routes?.length!==teamCount))
      return {error:'请选择 10 组或 12 组舞者，并为每组设置路线。'};
    if(!validCount(size,clueCount)||(givens!==undefined&&(!Array.isArray(givens)||givens.length!==clueCount)))
      return {error:`初始公开箭头数量须为 0–${maxClues(size)} 的整数。`};
    const config={difficulty,centerDir,clueCount,givens,preferred,checkProof:teamCount!==undefined};
    if(initialDots)return makePuzzle(size,routes,initialDots,Date.now()+validationMs,observedSplits,config);

    // On edited choreography try small changes to the previous layout first,
    // then vary both density and positions. Never silently replace hand-drawn routes.
    const span=(size+1)**2,deadline=Date.now()+generationMs;
    const slots=Array.from({length:span},(_,i)=>i);
    const rules=createWaltzRules(size),{blocked,deltas}=rules;
    const teams=routes.map((points,index)=>{
      const moves=points.slice(1).map(([x,y],i)=>deltas.findIndex(([dx,dy])=>
        points[i][0]+dx===x&&points[i][1]+dy===y));
      const split=[];
      for(let i=3;i<points.length;i+=3)split.push(observedSplits?.[index]?.[i/3-1]??splitFor(points[i],moves[i-1],size));
      return {id:index+1,points,moves,split};
    });
    const canReplay=teams.every(t=>t.moves.length&&!t.moves.includes(-1)&&t.split.every(d=>turns.includes(d)));
    const seen=new Set();
    for(let trial=0;trial<600&&Date.now()<deadline;trial++){
      let dots;
      if(previousDots&&trial%3!==2){
        const set=new Set(previousDots);
        for(const i of shuffle(slots).slice(0,1+trial%4))set.has(i)?set.delete(i):set.add(i);
        dots=[...set];
      }else{
        // Adding a dot can introduce new collisions but cannot remove one.
        // Keep a plausible board playable while packing a new red pattern.
        const board=canReplay?(preferred?.slice()??Array.from({length:size*size},()=>Math.floor(Math.random()*4))):null;
        if(board&&clueCount&&centerDir!==undefined)board[centerIndex(size)]=centerDir;
        const target=Math.round(span*(.34+Math.random()*.22)),set=new Set();
        for(const i of shuffle(slots)){
          set.add(i);
          if(teams.some(t=>t.moves[0]>=0&&blocked(set,t.points[0],t.moves[0]))||
              (board&&teams.some(t=>rules.submissionTrace({dots:set,arrows:board},t).failure)))set.delete(i);
          if(set.size===target)break;
        }
        dots=[...set];
      }
      const pattern=dots.slice().sort((a,b)=>a-b).join(',');
      if(seen.has(pattern))continue;
      seen.add(pattern);
      const last=makePuzzle(size,routes,dots,Math.min(Date.now()+500,deadline),observedSplits,config);
      if(last.puzzle||['coverage','length','pacing'].includes(last.code)||/至少|超出|相邻|请设置|无法双分/.test(last.error))return last;
    }
    return {error:'本次搜索暂未找到适合这些指定路线的红点布局。可调整路线、增加公开箭头，或点击「自动出题」同时编排路线和红点。'};
  }

  // A candidate is only a proposed choreography. Re-solve using the exact
  // requested clues, adding distinguishing clues within the budget if needed.
  function certify(candidate,clueCount,checkProof=true,allowExtra=false){
    const {size,dots,dancers,arrows,requiredCells=[]}=candidate;
    const routes=dancers.map(t=>t.points),splits=dancers.map(t=>t.split);
    const fixed=new Set(clueCount?[centerIndex(size)]:[]);
    for(const c of requiredCells)fixed.add(c);
    const deadline=Date.now()+validationMs;
    while(fixed.size<arrows.length&&(allowExtra||fixed.size<=clueCount)&&Date.now()<deadline){
      const base=Array.from(fixed,c=>[c,arrows[c]]);
      const pairs=selectClues(size,dots,candidate,base,Math.max(clueCount,fixed.size));
      if(!pairs)return null;
      const result=validate(size,routes,dots,deadline,splits,pairs);
      if(!result.error)return finish(size,dots,result,pairs,{reorder:true,checkProof}).puzzle??null;
      if(result.code!=='multiple'||(!allowExtra&&fixed.size===clueCount))return null;
      const other=result.alternatives.find(a=>a.some((d,i)=>d!==arrows[i]));
      if(!other)return null;
      fixed.add(other.findIndex((d,i)=>d!==arrows[i]));
    }
    return null;
  }
  // A solution is ranked by total travel, then the longest solo, then balance.
  // This is a bounded search over choreographies, not a global minimum claim.
  function travel(dancers){
    const steps=dancers.map(t=>Math.max(0,t.points.length-1));
    return {steps,min:Math.min(...steps),max:Math.max(...steps),total:steps.reduce((a,b)=>a+b,0)};
  }
  const cost=a=>[a.reduce((s,n)=>s+n,0),Math.max(...a),a.reduce((s,n)=>s+n*n,0)];
  const compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
  const rank=p=>cost(travel(p.dancers).steps);
  const prefix=(t,k)=>({...t,points:t.points.slice(0,k+1),moves:t.moves.slice(0,k),split:t.split.slice(0,Math.floor(k/3))});
  function shorten(original,until,replace=false){
    const {size,dots,arrows,givens}=original,level=original.grade?.level;
    const rules=createWaltzRules(size),known=new Map(givens),idx=([x,y])=>x+y*size;
    let best=original;
    // Each token must still be witnessed by at least one team. Record the
    // earliest step covering a square or disproving a one-arrow alternative.
    function evidence(t){
      const hits=new Map(),trial=arrows.slice();
      function visit(p,i){const c=idx(p);if(!hits.has(c))hits.set(c,i);}
      if(known.has(idx(t.points[0])))visit(t.points[0],1);
      for(let i=1;i<t.points.length;i++){
        visit(t.points[i],i);
        if(i%3===0){
          hits.set(-1,3);
          for(const f of rules.splitFeet(t.points[i],t.split[i/3-1]))visit(f,i);
        }
      }
      for(const c of [...hits.keys()])if(c>=0&&!known.has(c)){
        for(const d of turns)if(d!==arrows[c]){
          trial[c]=d;
          const hit=rules.submissionTrace({dots,arrows:trial},t).failure;
          if(hit)hits.set(arrows.length+c*4+d,hit.step);
        }
        trial[c]=arrows[c];
      }
      return hits;
    }
    function verify(teams){
      if(new Set(teams.map(t=>JSON.stringify([t.points,t.split]))).size!==teams.length)return {};
      const answer=validate(size,teams.map(t=>t.points),dots,Math.min(until,Date.now()+950),teams.map(t=>t.split),givens,null,level&&size>=9?{level}:null);
      if(answer.error)return answer;
      if(level){
        const p={size,dots,...answer,givens,inference:true,starts:[],goal:[-1,-1],ruleVersion};
        const grade=answer.grade??root.WaltzDifficulty.measure(p,{target:level,deadline:until});
        return root.WaltzDifficulty.attach(p,level,grade);
      }
      return finish(size,dots,answer,givens,{reorder:true,checkProof:true});
    }
    // A proof already names the last observation it used from each team.
    // Remove the unused tails in one trial, then test shorter alternatives
    // individually. A different proof can use fewer observations.
    function reduceGraded(){
      if(!level)return;
      const used=best.dancers.map(()=>1);
      function read(tree){
        if(tree.chain){tree.chain.forEach(readStep);read(tree.end);}
        else if(tree.branches)tree.branches.forEach(read);
        else used[tree.team-1]=Math.max(used[tree.team-1],tree.step);
      }
      function readStep(s){for(const r of s.rejected)read(r.tree);}
      best.grade.path.forEach(readStep);
      if(used.some((n,i)=>n<best.dancers[i].moves.length)){
        const result=verify(best.dancers.map((t,i)=>prefix(t,used[i])));
        if(result.puzzle)best=result.puzzle;
      }
      const hits=best.dancers.map(evidence);
      for(let i=0;i<hits.length&&Date.now()<until;i++){
        let lo=1;
        for(const [token,k] of hits[i])if(!hits.some((m,j)=>j!==i&&m.has(token)))lo=Math.max(lo,k);
        const t=best.dancers[i];
        let hi=t.moves.length;
        while(lo<hi&&Date.now()<until){
          const k=Math.floor((lo+hi)/2),trial=best.dancers.slice();
          trial[i]=prefix(t,k);
          const result=verify(trial);
          if(result.puzzle){best=result.puzzle;hi=k;hits[i]=evidence(trial[i]);}
          else lo=k+1;
        }
      }
    }
    function trim(deadline=until){
      const teams=best.dancers,limits=travel(teams).steps,needs=new Map();
      teams.forEach((t,i)=>{for(const [token,k] of evidence(t)){
        if(!needs.has(token))needs.set(token,[]);
        needs.get(token).push([i,k]);
      }});
      const constraints=[...needs.values()].sort((a,b)=>a.length-b.length);
      const queue=[],seen=new Set();
      function add(v){
        const key=v.join('/');
        if(seen.has(key))return;
        seen.add(key);
        const score=cost(v);
        if(compare(score,rank(best))<0)queue.push({v,score});
      }
      add(teams.map(()=>1));
      // Visit short prefixes first. A second valid board supplies another
      // necessary constraint, namely a step where that board would collide.
      while(queue.length&&Date.now()<deadline&&seen.size<18000){
        queue.sort((a,b)=>compare(b.score,a.score));
        const {v}=queue.pop();
        let missing=constraints.find(row=>!row.some(([i,k])=>v[i]>=k));
        if(!missing){
          const result=verify(teams.map((t,i)=>prefix(t,v[i])));
          if(result.puzzle){best=result.puzzle;return;}
          if(result.alternatives){
            const other=result.alternatives.find(a=>a.some((d,i)=>d!==arrows[i]));
            if(other){
              missing=[];
              teams.forEach((t,i)=>{
                const hit=rules.submissionTrace({dots,arrows:other},t).failure;
                if(hit)missing.push([i,hit.step]);
              });
              constraints.unshift(missing);
            }
          }
          if(!missing)missing=v.flatMap((k,i)=>k<limits[i]?[[i,k+1]]:[]);
        }
        for(const [i,k] of missing){const next=v.slice();next[i]=k;add(next);}
      }
    }
    reduceGraded();
    trim(replace?Math.min(until,Date.now()+250):until);
    if(replace&&Date.now()<until){
      // Try different paths as well as shorter endings. Only replay candidates
      // that retain all witnesses previously supplied by the replaced team alone.
      const pool=root.WaltzShort.paths(best,Math.min(until,Date.now()+260));
      const cache=new Map(),hits=t=>{
        if(!cache.has(t))cache.set(t,evidence(t));
        return cache.get(t);
      };
      const order=best.dancers.map((_,i)=>i).sort((i,j)=>best.dancers[j].moves.length-best.dancers[i].moves.length);
      for(const i of order){
        if(Date.now()>=until)break;
        const teams=best.dancers,t=teams[i],need=new Set(hits(t).keys());
        for(const other of teams)if(other!==t)for(const token of hits(other).keys())need.delete(token);
        const options=[];
        for(const alt of pool){
          if(Date.now()>=until)break;
          const row=hits(alt);
          let k=1;
          for(const token of need){k=Math.max(k,row.get(token)??Infinity);if(k>=t.moves.length)break;}
          if(k<t.moves.length)options.push({alt,k});
        }
        for(const {alt,k} of options.sort((a,b)=>a.k-b.k).slice(0,16)){
          if(Date.now()>=until)break;
          const trial=teams.slice();trial[i]=prefix(alt,k);
          const result=verify(trial);
          if(result.puzzle){best=result.puzzle;break;}
        }
      }
      // One team may need a longer route if this lets another finish much
      // earlier. Compare the combined travel, without imposing a solo cap.
      const teams=best.dancers,swaps=[];
      for(const i of order)for(const j of order){
        if(i===j||Date.now()>=until)continue;
        const a=teams[i],b=teams[j],limit=a.moves.length+b.moves.length;
        if(b.moves.length<2)continue;
        const need=new Set([...hits(a).keys(),...hits(b).keys()]);
        for(const t of teams)if(t!==a&&t!==b)for(const token of hits(t).keys())need.delete(token);
        for(const alt of pool){
          if(Date.now()>=until)break;
          const row=hits(alt);
          let k=1;
          // Try each shorter ending of b and compute the first step of
          // the replacement that supplies all remaining observations.
          for(let h=b.moves.length-1;h>=1;h--){
            for(const token of need)if((hits(b).get(token)??Infinity)>h)
              k=Math.max(k,row.get(token)??Infinity);
            if(k>=limit-1)break;
            if(k+h<limit)swaps.push({i,j,alt,k,h,saved:limit-k-h});
          }
        }
      }
      for(const {i,j,alt,k,h} of swaps.sort((a,b)=>b.saved-a.saved).slice(0,40)){
        if(Date.now()>=until)break;
        const trial=teams.slice();trial[i]=prefix(alt,k);trial[j]=prefix(teams[j],h);
        const result=verify(trial);
        if(result.puzzle){best=result.puzzle;break;}
      }
      if(Date.now()<until){reduceGraded();trim();}
    }
    return best;
  }
  function optimize(candidates){
    const end=Date.now()+3600;
    let best=null;
    for(const p of candidates){
      const q=shorten(p,Math.min(end,Date.now()+420));
      if(!best||compare(rank(q),rank(best))<0)best=q;
      if(Date.now()>=end)break;
    }
    return shorten(best,end,true);
  }
  function createRound({size=5,teamCount=10,centerDir,clueCount=1,avoid,difficulty,retry}={}){
    if(!validSize(size)||!validCount(size,clueCount)||!validCast(teamCount)||
        (clueCount>0&&centerDir!==undefined&&!turns.includes(centerDir)))return {error:'请检查盘面、公开箭头和舞队数量。'};
    if(difficulty)return root.WaltzGraded.generate({size,teamCount,centerDir,clueCount,avoid,difficulty,retry});
    // Prefer fresh boards, joint openings, and deductions that can be
    // checked locally. Stop after a few successes to keep the editor responsive.
    let best=null,bestScore=-Infinity,successes=0;
    const chooseBy=Date.now()+1000;
    const alternatives=[],verified=[];
    function suggest(candidate){
      if(candidate.dancers.length!==teamCount)return;
      alternatives.push(candidate);
      alternatives.sort((a,b)=>a.requiredCells.length-b.requiredCells.length);
      alternatives.length=Math.min(4,alternatives.length);
    }
    const config={size,teamCount,centerDir,clueCount,suggest};
    function accept(candidate){
      if(!candidate||candidate.size!==size||candidate.dancers.length!==teamCount||
          (clueCount&&centerDir!==undefined&&candidate.arrows[centerIndex(size)]!==centerDir))return null;
      const same=avoid&&candidate.dots.length===avoid.length&&candidate.dots.every(d=>avoid.includes(d));
      if(best&&Date.now()>=chooseBy)return best;
      const checked=certify(candidate,clueCount);
      if(!checked){if(candidate.requiredCells)suggest(candidate);return null;}
      const score=(same?-10:0)+(checked.early.joint.length?2:0)+checked.localCount/(size*size-clueCount);
      verified.push(checked);
      if(score>bestScore){best=checked;bestScore=score;}
      return ++successes>=3||Date.now()>=chooseBy||score===3?best:null;
    }
    const wide=size>=9&&root.WaltzWide;
    if(wide&&!wide.supports(size,teamCount))
      return {code:'layout',error:`自动出题暂不支持 ${size} × ${size}、${teamCount} 组的组合。可以手动编排并验证，或缩小盘面。`};
    const puzzle=(wide?wide:root.WaltzShort).candidates(config,accept)??best;
    if(puzzle)return {puzzle:optimize([best,...verified.filter(p=>p!==best)])};
    // Never change the requested count silently. Offer only an alternative
    // that has independently passed the same uniqueness and proof checks.
    let alternative;
    for(const [i,candidate] of alternatives.entries()){
      const needed=Math.max(1,clueCount,candidate.requiredCells.length);
      // On a large floor, leave fewer cells hidden on subsequent attempts
      // if the initial set of necessary clues still permits other solutions.
      const extra=size>=9?Math.floor((size*size-needed)*[0,.32,.55,.75][i]):0;
      alternative=certify(candidate,needed+extra,true,true);
      if(alternative)break;
    }
    if(alternative)alternative=optimize([alternative]);
    if(alternative?.givens.length===clueCount)return {puzzle:alternative};
    return {code:'search',alternative,error:`本次搜索暂未找到符合 ${size} × ${size}、${teamCount} 组、公开 ${clueCount} 格的唯一解题目。原题已保留，可重试或调整设置。`};
  }
  const generate=config=>createRound(config).puzzle??null;
  function defaultPuzzle(){return certify(root.WaltzShort.defaultPuzzle(),1,false);}
  root.WaltzInference={generate,createRound,build,validate,splitFor,defaultPuzzle,ruleVersion,centerIndex,givens,maxClues,maxTeams,minSteps,travel,optimize,lengthError,opening,pacingError,explain:input=>root.WaltzProof.explain(input)};
})(globalThis);
