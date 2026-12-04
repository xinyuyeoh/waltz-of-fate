(function(root){
  const minSize=5,maxSize=16;
  const teamCount=10,ruleVersion=9;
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

  function validate(size,routes,dots,deadline=Date.now()+validationMs,observedSplits){
    if(!validSize(size))return {error:`盘面边长需为 ${minSize}–${maxSize} 格。`};
    const {deltas,blocked,lattice,splitBlock,splitFeet,splitSweep,sweepsLanding}=createWaltzRules(size);
    const inside=point=>Array.isArray(point)&&point.length===2&&
      point.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const slot=([x,y])=>y*size+x;
    if(!Array.isArray(routes)||routes.length!==teamCount)return {error:'请设置全部 10 组舞者的路线。'};
    if(!Array.isArray(dots)||!validDotCount(size,dots.length)||dots.some(dot=>!Number.isInteger(dot)||dot<0||dot>=lattice*lattice)||
        new Set(dots).size!==dots.length)return {error:'初始红点位置有误。'};
    const initial=new Set(dots),dancers=[];
    const advances=([x,y],dir)=>[x+deltas[dir][0],y+deltas[dir][1]];
    // Only the observed crossing constrains the arrows. Other exits may also be open.
    const canMove=(board,from,dir)=>inside(advances(from,dir))&&!blocked(board,from,dir);

    for(const [index,points] of routes.entries()){
      const id=index+1;
      if(!Array.isArray(points)||points.length<2)return {error:`第 ${id} 组至少要有起点和下一格。`};
      if(!points.every(inside))return {error:`第 ${id} 组有格子超出盘面。`};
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
    let budget=maxSearchNodes;
    function branches(team,{step,x,y},maxChoices){
      const cells=team.triggers[step];
      const position=team.points[step+1],next=team.moves[step+1];
      const split=step%3===2?team.split[Math.floor(step/3)]:undefined;
      const options=[],pending=[];
      function apply(i,a,b,splitBoard){
        if(options.length>maxChoices)return;
        if(i===1&&split!==undefined){
          splitBoard=state(a,b);
          if(splitBlock(splitBoard,position,split))return;
        }
        if(i===cells.length){
          if(splitBoard&&splitHits(splitBoard,position,split,cells,arrows))return;
          if(next===undefined||canMove(state(a,b),position,next))
            options.push({x:a,y:b,values:pending.slice()});
          return;
        }
        const cell=cells[i];
        const known=arrows[cell];
        for(const dir of known>=0?[known]:turns){
          if(i===0&&sweptAt(position,dir,a,b))continue;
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

    function search(progress){
      if(solutions.length>1||--budget<0)return;
      if(budget%64===0&&Date.now()>=deadline){budget=-1;return;}
      let nextIndex=-1,choices=null;
      for(const [i,team] of dancers.entries()){
        const mark=advanceKnown(team,progress[i]);
        if(!mark)return;
        progress[i]=mark;
        if(mark.step>=team.moves.length)continue;
        const candidate=branches(team,mark,choices?.length??64);
        if(!candidate.length)return;
        // An oversized list may be cut short, but only a smaller list is selected.
        if(!choices||candidate.length<choices.length){
          choices=candidate;
          nextIndex=i;
        }
      }
      if(nextIndex<0){
        solutions.push(arrows.slice());
        return;
      }
      const step=progress[nextIndex].step+1;
      for(const choice of choices){
        for(const [cell,dir] of choice.values)arrows[cell]=dir;
        const next=progress.slice();
        next[nextIndex]={step,x:choice.x,y:choice.y};
        search(next);
        for(const [cell] of choice.values)arrows[cell]=-1;
        if(solutions.length>1||budget<0)break;
      }
    }
    search(dancers.map(()=>({step:0,x:0,y:0})));
    if(solutions.length>1)return {error:'这些路线允许多套箭头，请修改路线后再验证。',code:'multiple'};
    if(budget<0)return {error:'当前路线未能在搜索限额内验证唯一，请调整路线或初始红点。',code:'timeout'};
    if(!solutions.length)return {error:'找不到同时符合跨格、落脚扫碰和双分点地的箭头，请调整路线。'};
    return {arrows:solutions[0],dancers:dancers.map(({triggers,...team})=>team)};
  }

  function makePuzzle(size,routes,dots,deadline,observedSplits){
    const answer=validate(size,routes,dots,deadline,observedSplits);
    if(answer.error)return answer;
    return {puzzle:{size,...answer,dots,inference:true,starts:[],goal:[-1,-1],ruleVersion}};
  }

  function generate({size=defaultSize,dotCount=defaultDots}={}){
    if(!validSize(size)||!validDotCount(size,dotCount))return null;
    const {deltas,blocked,lattice,sweepsLanding,splitBlock,splitSweep,splitFeet}=createWaltzRules(size);
    const inside=([x,y])=>x>=0&&y>=0&&x<size&&y<size;
    const slot=([x,y])=>x+y*size;
    const add=([x,y],dir)=>[x+deltas[dir][0],y+deltas[dir][1]];
    const cells=size*size;
    const deadline=Date.now()+generationMs;
    for(let trial=0;trial<160&&Date.now()<deadline;trial++){
      const dots=shuffle(Array.from({length:lattice*lattice},(_,i)=>i)).slice(0,dotCount);
      const arrows=Array.from({length:cells},()=>Math.floor(Math.random()*4));
      const states=new Map();
      function state(a,b){
        const key=a+b*lattice;
        if(!states.has(key))states.set(key,new Set(dots.map(dot=>
          (dot%lattice+a)%lattice+((Math.floor(dot/lattice)+b)%lattice)*lattice)));
        return states.get(key);
      }
      function canMove(point,dir,a,b){
        return inside(add(point,dir))&&!blocked(state(a,b),point,dir);
      }
      // Try every safe neighbouring cell. A route is evidence only that its
      // own steps work, regardless of which other moves were possible.
      const pool=[];
      const maxSteps=Math.min(75,Math.max(16,size*4));
      for(let attempt=0;attempt<cells*14&&Date.now()<deadline;attempt++){
        const start=attempt%cells;
        let point=[start%size,Math.floor(start/size)],dx=0,dy=0;
        const points=[point],split=[],observed=new Set(),seen=new Set();
        const length=Math.floor(maxSteps*(.45+.56*Math.random()));
        for(let step=1;step<=length;step++){
          const options=[];
          for(const dir of turns){
            if(!canMove(point,dir,dx,dy))continue;
            const target=add(point,dir),cell=slot(target);
            if(sweepsLanding(state(dx,dy),target,arrows[cell]))continue;
            const key=[cell,dx,dy,step%3].join(',');
            if(seen.has(key))continue;
            const [a,b]=deltas[arrows[cell]];
            const moved=state((dx+a+lattice)%lattice,(dy+b+lattice)%lattice);
            const orientations=step%3===0?turns.filter(i=>
              !splitBlock(moved,target,i)&&!splitSweep(moved,target,i,arrows)):[null];
            for(const orientation of orientations){
              const trigger=[cell];
              if(orientation!==null)trigger.push(...splitFeet(target,orientation).map(slot));
              const fresh=trigger.filter(i=>!observed.has(i)).length;
              options.push({target,key,trigger,orientation,score:Math.random()*3+fresh});
            }
          }
          if(!options.length)break;
          const choice=options.reduce((a,b)=>a.score>b.score?a:b);
          if(choice.orientation!==null)split.push(choice.orientation);
          point=choice.target;
          seen.add(choice.key);
          points.push(point);
          for(const index of choice.trigger){
            observed.add(index);
            const [a,b]=deltas[arrows[index]];
            dx=(dx+a+lattice)%lattice;dy=(dy+b+lattice)%lattice;
          }
        }
        if(points.length>=6)pool.push({points,split,observed,variety:new Set(points.map(slot)).size});
      }
      if(pool.length<teamCount)continue;
      for(let attempt=0;attempt<6&&Date.now()<deadline;attempt++){
        const remaining=pool.slice(),routes=[],observedSplits=[],coverage=new Set();
        while(routes.length<teamCount){
          let best=0,high=-Infinity;
          for(const [i,option] of remaining.entries()){
            const fresh=[...option.observed].filter(cell=>!coverage.has(cell)).length;
            const score=fresh*7+option.variety+Math.random()*11;
            if(score>high){best=i;high=score;}
          }
          const chosen=remaining.splice(best,1)[0];
          routes.push(chosen.points);
          observedSplits.push(chosen.split);
          for(const cell of chosen.observed)coverage.add(cell);
        }
        if(coverage.size!==cells||Date.now()>=deadline)continue;
        const {puzzle}=makePuzzle(size,routes,dots,Math.min(Date.now()+400,deadline),observedSplits);
        if(puzzle)return puzzle;
      }
    }
    return sample(size,dotCount,Math.floor(Math.random()*4),Infinity);
  }

  function build({size,routes,dotCount,initialDots,observedSplits}){
    if(!validSize(size)||!validDotCount(size,dotCount))
      return {error:'请检查盘面边长和初始红点数量。'};
    if(initialDots?.length===dotCount)return makePuzzle(size,routes,initialDots,undefined,observedSplits);
    const span=(size+1)**2;
    const deadline=Date.now()+generationMs;
    for(let trial=0;trial<150&&Date.now()<deadline;trial++){
      const dots=shuffle(Array.from({length:span},(_,i)=>i)).slice(0,dotCount);
      const last=makePuzzle(size,routes,dots,Math.min(Date.now()+1000,deadline),observedSplits);
      if(last.puzzle)return last;
      if(last.code==='coverage'||/至少|超出|相邻|全部|角格/.test(last.error))return last;
    }
    return {error:'按当前路线和红点数未找到通过唯一解校验的初始激光。'};
  }
  // Verified layouts used when random search reaches its limit.
  const samples=[
    {size:5,dots:[30,11,1,24,2,3,10,25,17,6,23,19,21],routes:[
      [2,4,"033001122010032",[2,2,0,1,3]],
      [1,4,"30121021021",[1,1,2]],
      [3,0,"123013323321112",[0,0,1,2,0]],
      [1,4,"30103211300121",[0,2,2,2]],
      [0,0,"13212111230221",[2,2,2,0]],
      [1,4,"30010103230",[2,1,0]],
      [3,0,"12301322232330",[0,0,3,0]],
      [1,4,"300122110333010",[2,0,2,2,0]],
      [1,4,"30123110121",[1,0,2]],
      [3,0,"123230102330321",[2,0,0,0,0]]
    ]},
    {size:6,dots:[0,32,47,37,15,1,48,18,11,25,7,21,41,6,2,42,23,30,17,40,31,19],routes:[
      [3,4,"31123032301010212",[0,0,0,0,0]],
      [1,2,"21322101013301223332",[0,0,0,2,0,0]],
      [1,4,"01321200102223011012",[0,0,3,3,0,3]],
      [1,4,"01303103111210012303",[0,3,2,2,0,1]],
      [5,3,"302012233332101",[2,2,3,0,2]],
      [4,2,"23003013111321",[2,0,0,0]],
      [2,5,"01112303330221133030",[0,0,1,0,0,0]],
      [2,1,"10133203221211203223",[0,2,1,0,0,0]],
      [4,2,"23212000301012",[0,0,3,0]],
      [0,3,"11301010113322113233",[0,0,0,0,1,2]]
    ]},
    {size:6,dots:[8,0,1,41,4,24,7,10,2,5,45,47,39,16,21,6,28,44,35,34,27,15,26,14,25],routes:[
      [3,0,"3322223200011112311202303",[0,0,2,0,2,0,2,3]],
      [4,0,"12222032230032330101",[2,2,0,0,3,3]],
      [5,1,"22333032230",[3,3,0]],
      [5,1,"22303001",[0,3]],
      [3,0,"3322223200002131132110012",[0,0,2,2,2,0,0,2]],
      [4,2,"12330113220",[0,3,0]],
      [2,1,"30231213321",[0,0,2]],
      [1,0,"20223123221012023",[0,0,2,0,2]],
      [5,4,"02032103030301121",[2,2,1,1,0]],
      [4,3,"12030332230223002110000",[2,0,0,0,2,0,3]]
    ]},
    {size:7,dots:[24,32,48,37,45,6,7,50,54,18,57,19,43,29,58,39,8,26,62,20,33,42,13,9,52,36,55,35,16,15,21],routes:[
      [3,1,"132232101101223213302323",[0,0,3,2,2,3,0,0]],
      [3,2,"13332030110111321122",[2,3,2,0,0,2]],
      [3,1,"1130223211332323013322111",[2,3,3,3,0,2,2,0]],
      [4,4,"312100312123233300100312",[0,3,2,1,0,0,0,1]],
      [4,1,"3233200122211000110332222",[0,0,0,3,3,2,0,2]],
      [2,1,"123320231112210301030322",[2,0,0,0,0,1,0,0]],
      [4,1,"323211101033233031031121",[2,0,2,2,0,1,0,2]],
      [3,3,"10323001101",[0,3,2]],
      [3,0,"22322232030",[2,2,3]],
      [0,3,"010020311132212232110101",[2,0,0,3,0,2,3,2]]
    ]},
    {size:8,dots:[22,18,44,66,15,30,0,3,35,29,75,46,62,55,58,47,41,56,42,57,43,79,59,52,67,1,16,78,34,7,33,49,76,39,48,50,5,72,4,21],routes:[
      [2,3,"3203001121222301111103030033",[2,2,3,3,2,2,2,0,0]],
      [4,4,"3201112233213303200332130103",[2,1,0,0,1,0,2,2,2]],
      [2,3,"2201030301122101011231030131",[0,3,3,2,3,3,0,1,0]],
      [1,4,"1201000112132303001203223310",[0,3,2,3,2,0,0,3,3]],
      [5,5,"0320320223313312100303200000121",[0,0,1,0,3,0,3,2,2,0]],
      [1,4,"12003220013000212012221011030",[2,2,2,1,2,3,0,0,0]],
      [1,4,"1201103211110023003220100133",[0,2,0,2,2,0,2,3,0]],
      [6,6,"0130122233300033011011100230323",[3,2,0,1,2,0,2,2,0,2]],
      [2,3,"22030011221001112",[0,0,3,0,0]],
      [1,4,"1203010033022110112101022133",[3,3,3,2,1,2,0,2,0]]
    ]},
    {size:5,dots:[7,15,28,2,14,0,5,24,18,33,8,9,1,17,22,20],routes:[
      [2,3,"23011123010303",[3,2,1,3]],
      [3,0,"123233002",[0,2,0]],
      [0,1,"131230221103",[2,2,0,3]],
      [0,1,"10223022110001",[2,2,0,0]],
      [3,0,"32212330003",[3,2,2]],
      [2,2,"13301332211",[2,0,2]],
      [2,3,"003110332231",[0,0,2,3]],
      [0,1,"102123121020",[2,0,0,0]],
      [1,2,"00201221210",[2,0,0]],
      [3,3,"033031102102",[2,2,0,3]]
    ]},
  ];
  function sample(size,dotCount,rotation=0,deadline){
    const source=samples.find(item=>item.size===size&&item.dots.length===dotCount);
    if(!source)return null;
    function rotate([x,y],edge){
      for(let i=0;i<rotation;i++)[x,y]=[edge-y,x];
      return [x,y];
    }
    const {lattice,deltas}=createWaltzRules(size);
    const dots=source.dots.map(index=>{
      const [x,y]=rotate([index%lattice,Math.floor(index/lattice)],size);
      return x+y*lattice;
    });
    const routes=source.routes.map(([x,y,steps])=>{
      const points=[rotate([x,y],size-1)];
      for(const step of steps){
        const [dx,dy]=deltas[Number(step)];
        x+=dx;y+=dy;
        points.push(rotate([x,y],size-1));
      }
      return points;
    });
    const orientations=source.routes.map(([, , , split])=>split.map(dir=>rotation%2?(dir+2)%4:dir));
    return makePuzzle(size,routes,dots,deadline,orientations).puzzle??null;
  }

  const defaultSize=samples.at(-1).size,defaultDots=samples.at(-1).dots.length;
  root.WaltzInference={generate,build,validate,splitFor,defaultPuzzle:()=>sample(defaultSize,defaultDots,0,Infinity),ruleVersion};
})(globalThis);
