(function(root){
  const minSize=5,maxSize=16;
  const maxTeams=40,minSteps=5,maxSteps=10,ruleVersion=12;
  // For an even board, disclose the upper-left of the four central cells.
  const centerIndex=size=>Math.floor((size-1)/2)*(size+1);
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
    if(count>maxSteps)return `第 ${id} 组超过 ${maxSteps} 步，请缩短路线。`;
    return '';
  }
  function validate(size,routes,dots,deadline=Date.now()+validationMs,observedSplits,centerDir,proof){
    if(!validSize(size))return {error:`盘面边长需为 ${minSize}–${maxSize} 格。`};
    const {deltas,blocked,lattice,splitBlock,splitFeet,splitSweep,sweepsLanding}=createWaltzRules(size);
    const inside=point=>Array.isArray(point)&&point.length===2&&
      point.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const slot=([x,y])=>y*size+x;
    if(!Array.isArray(routes)||routes.length<2||routes.length>maxTeams)return {error:'请设置 2–40 组舞者的路线。'};
    const center=centerIndex(size);
    if(centerDir!==undefined&&!turns.includes(centerDir))return {error:'请检查已知中心箭头。'};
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
    if(centerDir!==undefined&&dancers.some(team=>slot(team.points[0])===center))observed.add(center);
    if(observed.size!==size*size)return {error:`有 ${size*size-observed.size} 格没有舞步提供箭头约束。请调整路线。`,code:'coverage'};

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
    if(centerDir!==undefined)arrows[center]=centerDir;
    if(proof)for(const [cell,dir] of proof.known)arrows[cell]=dir;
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

  // This separate check receives only the public clue and the first two landings.
  // Neither the complete solution nor later steps can constrain the early deduction.
  function opening(size,dots,dancers,centerDir){
    return root.WaltzEarly.analyze(size,dots,dancers.map(({id,points})=>({
      id,points:points.slice(0,3)
    })),centerDir);
  }
  function finish(size,dots,answer,reorder=false){
    if(answer.error)return answer;
    let {arrows,dancers}=answer;
    const centerDir=arrows[centerIndex(size)];
    let early=opening(size,dots,dancers,centerDir);
    if(!early.joint.length)return {code:'opening',error:'未找到只靠 2–4 队前两步就能联合确定的新箭头。请调整前两步或重新生成。'};
    if(reorder){
      const first=new Set(early.pair);
      dancers=[...early.pair.map(id=>dancers.find(t=>t.id===id)),...dancers.filter(t=>!first.has(t.id))]
        .map((team,i)=>({...team,id:i+1,side:i%2}));
      early={...early,pair:early.pair.map((_,i)=>i+1)};
    }
    return {puzzle:{size,dots,arrows,dancers,early,inference:true,starts:[],goal:[-1,-1],ruleVersion}};
  }
  function makePuzzle(size,routes,dots,deadline,observedSplits,centerDir){
    // With automatic direction, test each possible public clue independently.
    let last;
    for(const dir of centerDir===undefined?turns:[centerDir]){
      const result=finish(size,dots,validate(size,routes,dots,deadline,observedSplits,dir));
      if(result.puzzle||['coverage','length','pacing'].includes(result.code))return result;
      if(!last||result.code==='opening'||!last.code)last=result;
      if(Date.now()>=deadline)break;
    }
    return last;
  }
  function build({size,routes,dotCount,initialDots,observedSplits,centerDir}){
    if(!validSize(size)||!validDotCount(size,dotCount))return {error:'请检查盘面边长和初始红点数量。'};
    if(initialDots?.length===dotCount)return makePuzzle(size,routes,initialDots,Date.now()+validationMs,observedSplits,centerDir);
    const span=(size+1)**2,deadline=Date.now()+generationMs;
    for(let trial=0;trial<150&&Date.now()<deadline;trial++){
      const dots=shuffle(Array.from({length:span},(_,i)=>i)).slice(0,dotCount);
      const last=makePuzzle(size,routes,dots,Math.min(Date.now()+1000,deadline),observedSplits,centerDir);
      if(last.puzzle||['coverage','length','pacing'].includes(last.code)||/至少|超出|相邻|请设置|无法双分/.test(last.error))return last;
    }
    return {error:'未找到同时满足前两步推理和全盘唯一解的初始激光，请调整路线或红点数。'};
  }
  function checked(candidate,limit){
    if(!candidate||candidate.dancers.length>limit)return null;
    const {size,dots,dancers,arrows}=candidate;
    const result=validate(size,dancers.map(t=>t.points),dots,Date.now()+validationMs,
      dancers.map(t=>t.split),arrows[centerIndex(size)]);
    return finish(size,dots,result,true).puzzle??null;
  }
  function generate({size=5,dotCount=16,maxTeams:limit=20,centerDir}={}){
    if(!validSize(size)||!validDotCount(size,dotCount)||!Number.isInteger(limit)||limit<2||limit>maxTeams||
      (centerDir!==undefined&&!turns.includes(centerDir)))return null;
    return checked(root.WaltzShort.generate({size,dotCount,maxTeams:limit,centerDir}),limit);
  }
  function defaultPuzzle(){return checked(root.WaltzShort.defaultPuzzle(),maxTeams);}
  root.WaltzInference={generate,build,validate,splitFor,defaultPuzzle,ruleVersion,centerIndex,maxTeams,minSteps,maxSteps,lengthError,opening,pacingError,explain:input=>root.WaltzProof.explain(input)};
})(globalThis);
