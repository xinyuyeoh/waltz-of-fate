// Short choreography is selected for what it can rule out. Only the full
// solver can certify uniqueness; the faster single-cell checks just rank paths.
(function(root){
  const dirs=[0,1,2,3];
  const rand=n=>Math.floor(Math.random()*n);
  function shuffle(a){
    for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
    return a;
  }
  function pack(size,dots,result){
    return {size,dots,arrows:result.arrows,dancers:result.dancers,inference:true,
      starts:[],goal:[-1,-1],ruleVersion:root.WaltzInference.ruleVersion};
  }
  function solve(size,dots,given,paths,deadline){
    return root.WaltzInference.validate(size,paths.map(p=>p.points),dots,deadline,paths.map(p=>p.split),given);
  }
  function search(size,dots,arrows,maxTeams,deadline,clueCount){
    const {minSteps:minimum,maxSteps:limit}=root.WaltzInference;
    const rules=createWaltzRules(size);
    const {lattice:L,deltas,splitFeet,splitBlock,splitSweep,sweepsLanding,blocked}=rules;
    // With no clue, the centre is an ordinary unknown. Include all its
    // alternatives in the route selection and in every uniqueness check.
    const center=clueCount>0?root.WaltzInference.centerIndex(size):-1;
    const given=center>=0?arrows[center]:[],n=size*size;
    const slot=([x,y])=>x+y*size,inside=([x,y])=>x>=0&&y>=0&&x<size&&y<size;
    const points=Array.from({length:n},(_,i)=>[i%size,Math.floor(i/size)]);
    const neighbors=points.map(([x,y])=>deltas.map(([a,b])=>inside([x+a,y+b])?slot([x+a,y+b]):-1));
    const feet=points.map(p=>dirs.map(d=>{
      const f=splitFeet(p,d);return f.every(inside)?f.map(slot):null;
    }));
    const states=Array.from({length:L*L},(_,i)=>{
      const x=i%L,y=Math.floor(i/L);
      return {dots:new Set(dots.map(d=>(d%L+x)%L+((Math.floor(d/L)+y)%L)*L)),
        next:deltas.map(([a,b])=>(x+a+L)%L+((y+b+L)%L)*L),splits:new Map()};
    });
    function safeSplit(state,cell,axis,board){
      const pair=feet[cell][axis];
      if(!pair)return false;
      const key=((cell*4+axis)*4+board[pair[0]])*4+board[pair[1]];
      const cache=states[state].splits;
      if(!cache.has(key)){
        const dots=states[state].dots,p=points[cell];
        cache.set(key,!splitBlock(dots,p,axis)&&!splitSweep(dots,p,axis,board));
      }
      return cache.get(key);
    }
    const shift=(state,cell,board)=>states[state].next[board[cell]];
    function afterSplit(state,cell,axis,board){
      const [a,b]=feet[cell][axis];return shift(shift(state,a,board),b,board);
    }
    // Return the first step disproving a candidate board, or zero if it fits.
    function fails(path,board){
      let state=0;
      for(let i=1;i<path.cells.length;i++){
        const cell=path.cells[i],dots=states[state].dots;
        if(blocked(dots,path.points[i-1],path.moves[i-1])||sweepsLanding(dots,points[cell],board[cell]))return i;
        state=shift(state,cell,board);
        if(i%3===0){
          const axis=path.split[i/3-1];
          if(!safeSplit(state,cell,axis,board))return i;
          state=afterSplit(state,cell,axis,board);
        }
      }
      return 0;
    }
    function walk(start){
      let state=0,cell=start;
      const cells=[start],moves=[],split=[],visited=new Set(),edges=new Set();
      for(let i=1;i<=limit;i++){
        let best=null,score=-Infinity;
        for(const dir of dirs){
          const next=neighbors[cell][dir],dots=states[state].dots;
          if(next<0||blocked(dots,points[cell],dir)||sweepsLanding(dots,points[next],arrows[next]))continue;
          // Never retrace a floor edge, even in reverse. A dancer can revisit
          // a square once via a different side after travelling around a loop.
          // Split toe taps and the return to the anchor are separate gestures.
          const edge=Math.min(cell,next)*n+Math.max(cell,next);
          if(edges.has(edge))continue;
          const revisit=cells.includes(next);
          if(revisit&&cells.indexOf(next)!==cells.lastIndexOf(next))continue;
          const moved=shift(state,next,arrows);
          for(const axis of i%3===0?dirs:[-1]){
            if(axis>=0&&!safeSplit(moved,next,axis,arrows))continue;
            const touched=axis<0?[next]:[next,...feet[next][axis]];
            const quality=Math.random()*3+touched.filter(v=>!visited.has(v)).length-(revisit?2.5:0);
            if(quality>score){best={next,moved,edge,dir,axis,touched};score=quality;}
          }
        }
        if(!best)break;
        edges.add(best.edge);
        for(const v of best.touched)visited.add(v);
        cell=best.next;cells.push(cell);moves.push(best.dir);
        state=best.moved;
        if(best.axis>=0){split.push(best.axis);state=afterSplit(state,cell,best.axis,arrows);}
      }
      if(moves.length<minimum)return null;
      return {cells,moves,split,points:cells.map(c=>points[c]),visited};
    }

    // Each wrong single arrow has to be excluded at least once. Count the
    // paths that can exclude it, giving scarce evidence more weight.
    const counts=Array(n*4+1).fill(0),centerToken=n*4;
    const pool=[],unique=new Set(),trial=arrows.slice();
    for(let i=0;i<n*38&&Date.now()<deadline;i++){
      const p=walk(i%n);
      if(!p)continue;
      const key=p.cells.join(',')+'/'+p.split.join(',');
      if(unique.has(key))continue;
      unique.add(key);p.evidence=[];
      if(p.visited.has(center)||p.cells[0]===center)p.evidence.push([centerToken,0]);
      for(const cell of p.visited){
        if(cell===center)continue;
        for(const dir of dirs){
          if(dir===arrows[cell])continue;
          trial[cell]=dir;
          const hit=fails(p,trial);
          if(hit)p.evidence.push([cell*4+dir,hit]);
        }
        trial[cell]=arrows[cell];
      }
      for(const [token] of p.evidence)counts[token]++;
      pool.push(p);
    }
    const need=new Set(center>=0?[centerToken]:[]);
    for(let c=0;c<n;c++)if(c!==center)for(const d of dirs)if(d!==arrows[c])need.add(c*4+d);
    if([...need].some(t=>!counts[t]))return null;

    // A starting tile itself carries no constraint, so equivalent first-two
    // landings need only one representative. Search groups touching a shared
    // cell and keep the witnesses in every candidate cover.
    const byCell=points.map(()=>new Map());
    for(const p of shuffle(pool)){
      const a=p.cells[1],b=p.cells[2],key=a*n+b;
      for(const c of [a,b])byCell[c].set(key,p);
    }
    let witnesses=[];
    for(const choices of shuffle(byCell)){
      if(choices.size<2)continue;
      const paths=[...choices.values()];
      const early=root.WaltzEarly.analyze(size,dots,paths,given);
      if(!early.joint.length||early.pair.length>maxTeams)continue;
      witnesses=early.pair.map(id=>paths[id-1]);
      if(witnesses.length===2)break;
    }
    if(!witnesses.length)return null;
    const trim=(path,length)=>({points:path.points.slice(0,length+1),split:path.split.slice(0,Math.floor(length/3))});
    const distinct=paths=>new Set(paths.map(p=>JSON.stringify([p.points,p.split]))).size===paths.length;

    // Prefer overlapping, informative openings. Enumerate the first three
    // landings and the first split for each distinct opening, then intersect
    // compatible directions as more teams are selected. These local domains
    // only guide selection; they cannot certify a full board.
    const relations=new Map();
    function relation(p){
      const axis=p.split[0],cells=[...new Set([...p.cells.slice(1,4),...feet[p.cells[3]][axis]])];
      const key=p.cells.slice(1,4).join(',')+'/'+axis;
      if(relations.has(key))return relations.get(key);
      const rows=[],board=Array(n).fill(-1);
      if(center>=0)board[center]=given;
      function visit(i){
        if(i===cells.length){
          let state=0;
          for(let j=1;j<=3;j++){
            const cell=p.cells[j],dots=states[state].dots;
            if(blocked(dots,p.points[j-1],p.moves[j-1])||sweepsLanding(dots,points[cell],board[cell]))return;
            state=shift(state,cell,board);
          }
          if(safeSplit(state,p.cells[3],axis,board))rows.push(cells.map(c=>1<<board[c]));
          return;
        }
        const c=cells[i];
        if(c===center)return visit(i+1);
        for(const d of dirs){board[c]=d;visit(i+1);}
      }
      visit(0);
      const table={cells,rows};relations.set(key,table);
      return table;
    }
    const value=Array.from({length:16},(_,mask)=>[0,5,2,1,0][dirs.filter(d=>mask&(1<<d)).length]);
    function narrow(table,domains,apply){
      const {cells,rows}=table,out=Array(cells.length).fill(0);
      next:for(const row of rows){
        for(let i=0;i<cells.length;i++)if(!(row[i]&domains[cells[i]]))continue next;
        for(let i=0;i<cells.length;i++)out[i]|=row[i];
      }
      let gain=0;
      for(let i=0;i<cells.length;i++){
        gain+=value[out[i]]-value[domains[cells[i]]];
        if(apply)domains[cells[i]]=out[i];
      }
      return gain;
    }
    const options=shuffle(pool.slice()).slice(0,Math.min(850,n*15));
    for(const p of options)p.table=relation(p);
    // If several arrows can vary together, add those genuine counterexamples
    // to the cover problem and try again. Never infer a preferred movement.
    for(let round=0;round<18&&Date.now()<deadline;round++){
      const left=new Set(need),paths=[],used=new Set();
      function add(p){
        used.add(p);paths.push(p);
        for(const [token] of p.evidence)left.delete(token);
      }
      for(const p of witnesses)add(p);
      while(left.size&&paths.length<maxTeams){
        let best=null,high=0;
        for(const path of pool){
          if(used.has(path))continue;
          const gain=Array(limit+1).fill(0);
          for(const [token,hit] of path.evidence)if(left.has(token))gain[Math.max(minimum,hit)]+=counts[token]**-.45;
          const noise=.83+Math.random()*.34;
          let sum=0;
          for(let i=minimum;i<=path.moves.length;i++){
            sum+=gain[i];
            const score=sum*noise/(2+i)**.85;
            if(score>high){high=score;best=path;}
          }
        }
        if(!best)break;
        add(best);
      }
      if(left.size)continue;
      const target=Math.min(10,maxTeams),wanted=Math.min(maxTeams,Math.max(target,Math.ceil(n*.48)+round%4));
      const domains=Array(n).fill(15),chosen=[...used].map(relation);
      if(center>=0)domains[center]=1<<given;
      while(paths.length<wanted){
        while(chosen.reduce((g,t)=>g+narrow(t,domains,true),0)>0){}
        let best=null,high=-1;
        for(const p of options)if(!used.has(p)){
          const score=narrow(p.table,domains,false)+Math.random()*2;
          if(score>high){best=p;high=score;}
        }
        if(!best)break;
        chosen.push(best.table);add(best);
      }
      const result=solve(size,dots,given,paths,Math.min(deadline,Date.now()+300));
      if(result.arrows){
        // Reduce the longest routes first, then trim tails. A failed or timed-out
        // shortening pass leaves the last fully certified solution intact.
        let answer=result;
        const until=Math.min(deadline,Date.now()+1500);
        for(const max of [7,8,9]){
          const alt=paths.map(p=>trim(p,max));
          if(!distinct(alt))continue;
          const check=solve(size,dots,given,alt,Math.min(until,Date.now()+110));
          if(check.arrows){paths.splice(0,paths.length,...alt);answer=check;break;}
        }
        const pruneUntil=Math.min(until,Date.now()+350);
        for(let i=paths.length-1;i>=witnesses.length&&paths.length>target&&Date.now()<pruneUntil;i--){
          const alt=paths.filter((_,j)=>j!==i);
          const check=solve(size,dots,given,alt,Math.min(until,Date.now()+130));
          if(check.arrows){paths.splice(i,1);answer=check;}
        }
        for(let i=0;i<paths.length&&Date.now()<until;i++){
          const p=paths[i];let lo=minimum,hi=p.points.length-1;
          while(lo<hi&&Date.now()<until){
            const mid=(lo+hi)>>1;
            const short=trim(p,mid);
            const alt=paths.slice();alt[i]=short;
            if(!distinct(alt)){lo=mid+1;continue;}
            const check=solve(size,dots,given,alt,Math.min(until,Date.now()+180));
            if(check.arrows){paths[i]=short;answer=check;hi=mid;}else lo=mid+1;
          }
        }
        return pack(size,dots,answer);
      }
      for(const other of result.alternatives||[]){
        if(other.every((d,i)=>d===arrows[i]))continue;
        const token=counts.length;counts.push(0);
        for(const p of pool){
          const hit=fails(p,other);
          if(hit){p.evidence.push([token,hit]);counts[token]++;}
        }
        if(!counts[token])return null;
        need.add(token);
      }
    }
    return null;
  }
  // Disclosing nearly every arrow may make a single team's observation
  // sufficient. Test one hidden landing with all other relevant arrows given.
  function denseOpening({size,dots,dancers,arrows}){
    const center=root.WaltzInference.centerIndex(size);
    const slot=([x,y])=>y*size+x;
    const byCell=new Map();
    for(const team of dancers)for(const point of team.points.slice(1,3)){
      const cell=slot(point);
      if(cell===center)continue;
      if(!byCell.has(cell))byCell.set(cell,[]);
      byCell.get(cell).push(team);
    }
    let best=null;
    for(const [cell,teams] of byCell){
      if(teams.length<2)continue;
      const others=group=>[...new Set([center,...group.flatMap(t=>t.points.slice(1,3).map(slot))])].filter(i=>i!==cell);
      const clues=others(teams).map(i=>[i,arrows[i]]);
      const {pair,joint}=root.WaltzEarly.analyze(size,dots,teams,clues);
      if(!joint.includes(cell))continue;
      const required=others(teams.filter(t=>pair.includes(t.id)));
      if(!best||pair.length<best.pair.length)best={cell,pair,required};
      if(pair.length===2)break;
    }
    return best;
  }
  function checkOpening(puzzle,given,clueCount){
    if(!puzzle)return null;
    const {size,dots,dancers}=puzzle;
    if(!root.WaltzEarly.analyze(size,dots,dancers,given).joint.length)return null;
    if(clueCount<size*size-3)return puzzle;
    const dense=denseOpening(puzzle);
    return dense?{...puzzle,dense}:null;
  }
  // Each route stores [start, movement digits, split-axis digits]. A seed
  // can support either or both modes. centers lists verified directions by
  // rotation, while noClues marks a layout verified with no public arrows.
  const seeds=[
    {"size":5,"dots":[1,4,28,24,25,11,22,26,18,34,29,27,8,9,0,16],"centers":[2,3,0,1],"routes":[[[2,2],"12323","0"],[[3,3],"03223","1"],[[4,0],"332121","12"],[[2,4],"33000","2"],[[3,2],"2323001030","011"],[[4,2],"003222","01"],[[1,3],"11100","2"],[[1,3],"12100","0"],[[4,3],"03333","2"],[[1,2],"01123","1"]]},
    {"size":5,"dots":[13,9,4,33,30,1,25,17,23,26,11,35,24],"centers":[0,1,2,3],"routes":[[[1,4],"30110","1"],[[1,3],"30012","2"],[[0,3],"00111","1"],[[2,2],"122303001","021"],[[4,0],"332232","10"],[[3,2],"321123","30"],[[3,3],"30300","3"],[[3,0],"22321","3"],[[3,1],"12322333","30"],[[3,2],"103333","32"]]},
    {"size":6,"dots":[1,48,0,12,23,39,24,31,25,28,26,37,15,32,47,36,19,3,45,13,44,46],"centers":[2,null,null,null],"routes":[[[1,2],"12330","2"],[[2,4],"03000","0"],[[4,1],"232122330","100"],[[5,5],"000300","20"],[[1,1],"321223211","120"],[[1,3],"000121","03"],[[5,1],"22232","2"],[[2,3],"32111","3"],[[3,5],"01210","0"],[[0,5],"010300110","320"],[[5,2],"230030112","202"],[[3,2],"33011","1"],[[1,0],"21110","3"]]},
    {"size":6,"dots":[22,47,0,5,39,8,35,23,16,37,45,38,24,12,20,42,32,40,43,28,41,25],"centers":[3,null,null,null],"routes":[[[0,2],"101011230","100"],[[3,2],"33010","2"],[[5,4],"032323030","100"],[[2,3],"32230","0"],[[5,3],"003333","23"],[[4,3],"210332323","210"],[[1,4],"30101","2"],[[4,0],"32112","3"],[[2,4],"10330","0"],[[0,3],"011101","21"],[[1,0],"32111112","30"],[[3,3],"32303","1"],[[3,1],"301121","02"]]},
    {"size":6,"dots":[27,7,32,11,46,31,0,19,33,24,3,16,1,20,30,23,38,35,47,25,8,6,26,39,14],"centers":[2,null,1,2],"routes":[[[2,5],"00322","3"],[[3,2],"321001","30"],[[2,0],"322111222","000"],[[2,5],"032300001","020"],[[5,1],"033332","01"],[[0,3],"211110103","111"],[[2,2],"010122","00"],[[5,4],"233010","00"],[[1,2],"301112233","210"],[[2,5],"011033001","111"],[[0,1],"121010","00"]],"noClues":true},
    {"size":6,"dots":[21,33,11,31,44,0,30,8,3,13,46,17,12,23,6,40,1,22,37,48,38,16,7,4,29],"centers":[0,null,null,null],"routes":[[[2,0],"23322123","21"],[[3,2],"3010332","00"],[[4,2],"23332210","10"],[[4,5],"00012223","32"],[[1,1],"11222210","00"],[[5,2],"30012","0"],[[1,5],"30011","2"],[[3,1],"212321","31"],[[2,3],"0032222","00"],[[3,2],"21232","0"],[[0,2],"012210","10"],[[2,3],"11212","2"],[[2,0],"21103222","31"]]},
    {"size":7,"dots":[54,53,48,21,14,38,8,35,47,57,16,56,40,63,4,18,39,0,43,13,25,17,62,11,9,34,52,1,3,10,37],"centers":[1,2,3,0],"routes":[[[1,2],"12122","3"],[[1,2],"101221123","022"],[[3,6],"330003211","023"],[[2,5],"111103","21"],[[4,0],"1223030332","030"],[[2,2],"1210121222","202"],[[5,2],"1033333221","330"],[[3,6],"0112333033","002"],[[0,3],"21223011","22"],[[1,2],"2111033033","222"],[[6,3],"0303332332","022"],[[0,4],"1210000303","000"],[[2,2],"21011001","10"],[[3,4],"1033233212","220"],[[0,4],"21012","3"]]},
    {"size":8,"dots":[43,48,39,49,25,29,61,69,22,77,54,52,27,58,70,40,73,32,50,38,12,13,7,65,3,67,24,15,47,33,21,9,66,4,45,63,76,18,16,31],"centers":[2,2,0,2],"routes":[[[5,1],"012221","02"],[[6,0],"3321121223","002"],[[5,7],"01210","0"],[[1,7],"011123","30"],[[0,1],"0122223001","332"],[[7,6],"003303232","301"],[[1,6],"230111100","210"],[[7,1],"033332","03"],[[5,4],"21012223","32"],[[0,2],"0111123300","123"],[[0,3],"221122103","302"],[[5,3],"12222","0"],[[5,3],"32121","1"],[[1,2],"11222","0"],[[4,6],"11003","1"],[[4,2],"11001","2"],[[0,0],"211032222","022"],[[1,6],"010010333","212"],[[1,7],"301030100","320"]],"noClues":true},
    {"size":5,"dots":[2,3,25,10,16,6,24,9,18,20,21,1,27,7,30,33],"noClues":true,"routes":[[[2,2],"01222","2"],[[2,0],"22223","2"],[[0,2],"210010121","002"],[[2,0],"233221","20"],[[4,4],"301003","22"],[[2,1],"032222100","203"],[[0,2],"21011123","32"],[[4,4],"33030","2"],[[1,4],"30110","2"],[[4,4],"300322","30"]]},
    {"size":5,"dots":[18,15,5,6,14,8,11,28,17,9,31,0,3],"noClues":true,"routes":[[[4,0],"33232","2"],[[3,1],"01222","2"],[[4,4],"032330011","031"],[[0,2],"01012","0"],[[0,3],"011110032","120"],[[3,2],"323211103","003"],[[4,1],"032322","11"],[[1,2],"10032","0"],[[3,0],"223230","11"],[[4,2],"03221","0"]]},
    {"size":6,"dots":[48,13,1,25,24,41,44,7,9,21,26,14,38,32,8,47,31,46,6,16,4,40],"routes":[[[2,5],"10030","1"],[[4,4],"32100","0"],[[2,3],"3211011003","222"],[[2,3],"303010112","203"],[[0,4],"210111012","202"],[[2,5],"1030032321","102"],[[4,0],"1232330","12"],[[2,4],"21103333","02"],[[4,1],"03222","3"],[[2,0],"11233","1"],[[3,0],"32222330","32"],[[4,2],"333001","30"],[[2,2],"22100011","03"]],"noClues":true},
    {"size":7,"dots":[41,42,26,15,43,8,17,23,28,34,46,60,27,45,62,18,37,7,9,25,11,20,32,19,38,61,16,13,56,54,4],"noClues":true,"routes":[[[3,5],"11003","0"],[[3,5],"123330","03"],[[2,3],"10003232","31"],[[3,1],"11210","2"],[[0,6],"010300100","020"],[[6,4],"22303","0"],[[3,4],"032232301","102"],[[4,2],"211003230","233"],[[4,4],"32123","3"],[[1,0],"121012230","312"],[[2,4],"01011","1"],[[1,0],"21111032","20"],[[6,4],"032233330","100"],[[5,3],"321233030","303"],[[0,4],"11221","0"],[[1,5],"10003","0"],[[1,6],"00032221","12"],[[6,5],"03223","0"]]},
  ];
  // On even boards each rotation can expose a different central tile.
  // Re-solve each variant under its own public clue instead of trusting a seed.
  function sample(size,dotCount,rotation=0,maxTeams=40,centerDir,clueCount=1){
    const {deltas}=createWaltzRules(size);
    for(const seed of seeds){
      if(seed.size!==size||seed.dots.length!==dotCount||seed.routes.length>maxTeams)continue;
      if(!(clueCount===0?seed.noClues:seed.centers))continue;
      for(let offset=0;offset<8;offset++){
        const turns=(rotation+Math.floor(offset/2))%4,mirror=offset%2;
        if(clueCount>0&&seed.centers[turns]===null)continue;
        const direction=d=>mirror?3-d:d;
        const given=clueCount===0?[]:direction(seed.centers[turns]);
        if(clueCount>0&&centerDir!==undefined&&given!==centerDir)continue;
        function rotate([x,y],last){
          for(let i=0;i<turns;i++)[x,y]=[last-y,x];
          return mirror?[y,x]:[x,y];
        }
        const dots=seed.dots.map(v=>{
          const [x,y]=rotate([v%(size+1),Math.floor(v/(size+1))],size);
          return y*(size+1)+x;
        });
        const paths=seed.routes.map(([start,steps,axes])=>{
          let [x,y]=rotate(start,size-1);
          const points=[[x,y]];
          for(const step of steps){
            const [dx,dy]=deltas[direction((Number(step)+turns)%4)];
            points.push([x+=dx,y+=dy]);
          }
          return {points,split:Array.from(axes,d=>mirror?(6-Number(d)+turns*2)%4:(Number(d)+turns*2)%4)};
        });
        const result=solve(size,dots,given,paths,Date.now()+1200);
        if(!result.arrows)continue;
        const puzzle=checkOpening(pack(size,dots,result),given,clueCount);
        if(puzzle)return puzzle;
      }
    }
    return null;
  }
  function generate({size=5,dotCount=16,maxTeams=20,centerDir,clueCount=1}={}){
    const limit=root.WaltzInference.maxSteps;
    // A route can constrain at most ten landings plus six split feet.
    if(maxTeams*(limit+2*Math.floor(limit/3))+(clueCount>0?1:0)<size*size)return null;
    const deadline=Date.now()+3600,center=root.WaltzInference.centerIndex(size);
    for(let trial=0;trial<160&&Date.now()<deadline;trial++){
      const dots=shuffle(Array.from({length:(size+1)**2},(_,i)=>i)).slice(0,dotCount);
      const arrows=Array.from({length:size*size},()=>rand(4));
      if(clueCount>0&&dirs.includes(centerDir))arrows[center]=centerDir;
      const candidate=search(size,dots,arrows,maxTeams,deadline,clueCount);
      const puzzle=checkOpening(candidate,clueCount===0?[]:arrows[center],clueCount);
      if(puzzle)return puzzle;
    }
    return sample(size,dotCount,rand(4),maxTeams,centerDir,clueCount);
  }
  root.WaltzShort={generate,sample,denseOpening,defaultPuzzle:()=>sample(5,16)};
})(globalThis);
