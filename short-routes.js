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
  function search(size,dots,arrows,maxTeams,deadline,clueCount,flexible=false,collect=false){
    const minimum=root.WaltzInference.minSteps,limit=2*size*(size-1);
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

    if(collect){
      const paths=[];
      for(let i=0;i<n*14&&Date.now()<deadline;i++){
        const t=walk(i%n);if(t)paths.push(t);
      }
      return paths;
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
    if(flexible){
      // Every tile must be visited. If even a one-arrow substitution survives,
      // that tile must be a clue. Reserve the rest of the requested clues for
      // the caller, which checks for correlated changes to several arrows.
      const mandatory=new Set([...need].filter(t=>!counts[t]).map(t=>Math.floor(t/4)));
      if((center>=0&&!counts[centerToken])||mandatory.size+Number(center>=0)>clueCount)return null;
      for(let pass=0;pass<6&&Date.now()<deadline;pass++){
        const covered=new Set(),left=new Set(need),chosen=[];
        while(chosen.length<maxTeams){
          let best=null,high=0;
          for(const p of pool){
            let score=covered.has(p.cells[0])?0:1;
            for(const c of p.visited)if(!covered.has(c))score+=1.8;
            for(const [t] of p.evidence)if(left.has(t))score+=counts[t]**-.35;
            score*=.85+Math.random()*.30;
            if(score>high){best=p;high=score;}
          }
          if(!best)break;
          chosen.push(best);covered.add(best.cells[0]);
          for(const c of best.visited)covered.add(c);
          for(const [t] of best.evidence)left.delete(t);
        }
        if(covered.size<n)continue;
        const missing=new Set([...left].map(t=>Math.floor(t/4)));
        if(missing.size+Number(center>=0)>clueCount)continue;
        const dancers=chosen.map(({points,moves,split},i)=>({id:i+1,side:i%2,points,moves,split}));
        return {size,dots,arrows,dancers,requiredCells:[...missing]};
      }
      return null;
    }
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
  // Fixed-cast layouts carry a complete legal board only as a proposal. The
  // caller must verify uniqueness and reconstruct the proof with the actual clues.
  const layouts=[
    {"size":5,"dots":[1,4,28,24,25,11,22,26,18,34,29,27,8,9,0,16],"arrows":"1312301010002120022101120","routes":[[[2,2],"12323","0"],[[3,3],"03223","1"],[[4,0],"332121","12"],[[2,4],"33000","2"],[[3,2],"2323001030","011"],[[4,2],"003222","01"],[[1,3],"11100","2"],[[1,3],"12100","0"],[[4,3],"03333","2"],[[1,2],"01123","1"]]},
    {"size":5,"dots":[18,15,5,6,14,8,11,28,17,9,31,0,3],"arrows":"3012222020210022300322333","routes":[[[4,0],"33232","2"],[[3,1],"01222","2"],[[4,4],"032330011","031"],[[0,2],"01012","0"],[[0,3],"011110032","120"],[[3,2],"323211103","003"],[[4,1],"032322","11"],[[1,2],"10032","0"],[[3,0],"223230","11"],[[4,2],"03221","0"]]},
    {"size":5,"dots":[14,33,24,30,16,3,15,11,10,8,32,5,23,26,25,6],"arrows":"2233123023003013100110123","routes":[[[2,3],"30001","0"],[[0,4],"10110","2"],[[4,3],"23000","0"],[[3,3],"1233030301","032"],[[2,3],"101003","20"],[[4,3],"033233211","120"],[[3,3],"03032","1"],[[4,3],"23303","0"],[[1,3],"0100121","10"],[[0,2],"101012","13"]]},
    {"size":5,"dots":[2,3,25,10,16,6,24,9,18,20,21,1,27,7,30,33],"arrows":"1101121131320033130202231","routes":[[[2,2],"01222","2"],[[2,0],"22223","2"],[[0,2],"210010121","002"],[[2,0],"233221","20"],[[4,4],"301003","22"],[[2,1],"032222100","203"],[[0,2],"21011123","32"],[[4,4],"33030","2"],[[1,4],"30110","2"],[[4,4],"300322","30"]]},
    {"size":5,"dots":[26,32,22,33,2,16,19,27,18,25,11,6,7,23,31,29],"arrows":"3012320121311023331100123","routes":[[[4,4],"0033300","20"],[[4,1],"23321","2"],[[1,2],"032221","20"],[[0,2],"100112322","000"],[[4,3],"2330001","00"],[[1,2],"12100","0"],[[4,1],"032321","33"],[[4,4],"30033","3"],[[0,3],"21111","0"],[[4,1],"2323300103","000"]]},
    {"size":6,"dots":[32,47,44,9,27,33,35,40,12,26,25,42,24,34,6,30,7,5,11,4,36,19,15,39,17,43,38,13],"arrows":"032131331130100212310200311221301033","routes":[[[2,3],"3221010103","022"],[[1,2],"221211030","302"],[[2,2],"01122221","10"],[[2,1],"230322112","020"],[[0,0],"11210112","00"],[[3,1],"330112221","000"],[[0,2],"110103","00"],[[3,1],"2223000301","200"],[[3,0],"221103","32"],[[4,2],"33332","3"]]},
    {"size":6,"dots":[35,34,25,3,43,23,33,0,45,40,24,37,41,10,46,42,4,28,15,8,14,31,17,26,48],"arrows":"012303133022230023222313122101210331","routes":[[[4,5],"103033300","220"],[[4,2],"1033303321","202"],[[0,3],"122301","01"],[[4,0],"12322122","02"],[[0,5],"110103","23"],[[4,3],"32123","1"],[[5,1],"322103323","211"],[[3,3],"123230","02"],[[5,3],"03030","2"],[[4,2],"003233","00"]]},
    {"size":6,"dots":[31,46,0,29,22,1,18,36,7,45,30,48,9,42,47,40,15,2,13,33,16,32,27,19],"arrows":"310212131012013011312313100302101232","routes":[[[4,2],"1233003303","020"],[[4,4],"3233301","02"],[[5,2],"223003","20"],[[3,5],"033030","12"],[[5,4],"03321233","00"],[[4,2],"330301112","003"],[[5,5],"00300301","03"],[[0,3],"21000","3"],[[0,0],"22121","3"],[[5,3],"30103","2"]]},
    {"size":6,"dots":[15,40,29,34,14,28,0,27,17,19,42,45,1,30,3,31,2,16,33,32,13,5,43,37,20,46],"arrows":"213002022131033131031233231200031230","routes":[[[4,5],"010033222","230"],[[4,1],"103333","00"],[[4,2],"232233012","100"],[[0,3],"0012101033","000"],[[0,1],"121232210","003"],[[4,5],"103032","01"],[[4,2],"3322300","00"],[[2,3],"30010","2"],[[5,5],"03001","2"],[[3,0],"322330","32"]]},
    {"size":6,"dots":[2,40,21,47,24,5,15,19,39,18,36,8,3,10,37,14,43,6,17,31,38,42,45,48,13],"arrows":"210102011012032000022011230120031200","routes":[[[1,2],"101112232","220"],[[2,0],"222122330","201"],[[1,2],"3011110123","202"],[[2,0],"321222112","320"],[[1,4],"012230","23"],[[1,1],"122121103","222"],[[2,4],"330001103","200"],[[5,0],"22321","3"],[[1,3],"030101","20"],[[1,0],"12232","3"]]},
    {"size":7,"dots":[34,22,31,18,23,38,33,44,60,1,55,30,24,15,58,42,40,28,0,62,4,54,7,13,12,32,21,35,10,20,49],"arrows":"2301113321111132332310310103212120121012330023011","routes":[[[3,0],"2111233333","211"],[[1,0],"1122330111","113"],[[0,6],"1003211123","230"],[[1,6],"1011103333","211"],[[0,1],"2103012111","201"],[[3,3],"2101222301","310"],[[1,1],"2210011110","312"],[[1,1],"2212330011","321"],[[1,0],"2111222100","331"],[[4,6],"1000332300","303"]]},
    {"size":7,"dots":[5,28,62,55,51,16,41,14,31,40,27,10,3,54,44,58,46,53,12,33,4,42,1,13,30,23,36,17,19,48,39],"arrows":"3003203130301231002012103232331133131211231112032","routes":[[[1,0],"1122332222","322"],[[3,1],"1211232221","110"],[[6,1],"0323233322","201"],[[1,0],"1223223212","321"],[[2,0],"2222122103","023"],[[0,0],"2112223000","223"],[[1,3],"2112112100","002"],[[1,5],"1000030121","010"],[[5,0],"1222321232","223"],[[1,1],"2112233322","132"]]},
    {"size":7,"dots":[25,34,0,41,30,27,48,49,3,16,29,19,57,18,32,14,31,52,58,42,28,4,55,6,46,56,51,61,11,44,47],"arrows":"3123231000322010101020230001231230013223121311201","routes":[[[2,6],"3001112233","130"],[[5,6],"1030303000","330"],[[0,0],"1221033212","012"],[[4,6],"1000000122","302"],[[3,4],"2333011103","132"],[[4,3],"2233321111","300"],[[3,0],"1123222323","033"],[[5,6],"1030300300","331"],[[3,3],"1121030030","331"],[[2,0],"3322111232","231"]]},
    {"size":7,"dots":[40,0,62,33,55,4,35,6,29,54,48,50,12,42,21,11,13,37,25,45,17,32,15,9,43,58,19,2,56,57,16],"arrows":"2230132230120103333123000232110121131222002300302","routes":[[[2,0],"2332122112","230"],[[3,1],"2230011012","200"],[[2,0],"2221100112","302"],[[6,3],"2233233000","101"],[[2,5],"2100001112","112"],[[2,0],"2232321212","123"],[[4,6],"1000033332","011"],[[1,6],"3011000010","330"],[[2,1],"3011121222","020"],[[2,0],"2322211112","133"]]},
    {"size":7,"dots":[51,2,30,13,63,35,12,46,6,15,0,25,54,52,18,41,48,36,38,14,22,55,43,11,8,32,16,37,20,26,19],"arrows":"3022301111233211222131300230320222022001022321202","routes":[[[2,0],"1222112210","122"],[[6,1],"2230003232","000"],[[2,3],"223300122","323"],[[5,4],"2333000123","113"],[[1,0],"1211222211","023"],[[2,0],"1223003321","102"],[[4,6],"1033332100","121"],[[1,0],"2110121122","032"],[[2,0],"2123330122","222"],[[2,6],"1010330322","133"]]},
    {"size":7,"dots":[8,15,13,40,41,53,14,17,55,28,31,5,2,18,46,7,4,22,38,27,33,57,54,51,36,35,26,29,61,39,25],"arrows":"2232310223102003123201013300123202020213032320300","routes":[[[2,0],"3321222123","203"],[[0,2],"2211210121","231"],[[5,6],"1000033211","221"],[[5,6],"1033033230","023"],[[5,3],"3323330100","323"],[[3,1],"2300323212","311"],[[5,6],"1032300000","013"],[[6,2],"0330322221","031"],[[6,1],"2323322230","210"],[[0,0],"2111110123","022"]]},
    {"size":7,"dots":[23,38,48,52,58,61,25,21,20,24,44,37,3,4,45,32,36,14,22,19,39,26,17,56,62,28,55,13,2,34,42],"arrows":"0123120101001311122133233002320220300010131010311","routes":[[[3,4],"2101003010","213"],[[0,0],"1122233221","302"],[[4,6],"0110300100","202"],[[3,6],"1032300112","131"],[[0,1],"2111110033","310"],[[2,2],"2323010001","230"],[[2,4],"2330001003","220"],[[0,0],"1121222123","311"],[[0,0],"1121110332","310"],[[2,3],"2121100000","213"]]},
    {"size":8,"dots":[75,64,42,56,71,78,2,47,33,74,22,70,26,69,66,4,28,3,24,39,49,53,55,1,65,5,20,21,29,6,50,52,44,23,12,80,11,48,73,58],"arrows":"1200301021032101121132000320010020102122320220331102121311132021","routes":[[[7,5],"3301223332","301"],[[5,2],"2303322122","213"],[[5,2],"2210000323","132"],[[1,4],"2221100122","021"],[[3,0],"1221112332","123"],[[5,3],"2321101222","122"],[[0,1],"0121223221","201"],[[6,5],"1232333301","002"],[[4,3],"2232333000","012"],[[1,3],"3011010323","033"],[[7,1],"2333332322","223"],[[0,0],"2121122221","231"]]},
    {"size":8,"dots":[68,66,74,44,18,58,45,24,16,77,60,42,29,1,21,17,19,20,40,4,57,49,15,53,41,9,25,47,73,13,51,59,0,39,36,46,28,61,43,55],"arrows":"3103232213132333132132220330220023031211301212302022300313313230","routes":[[[0,6],"1010000323","001"],[[3,1],"2122110333","033"],[[5,2],"2210003230","113"],[[5,0],"3322323003","231"],[[4,2],"1033332223","330"],[[4,3],"1012322212","301"],[[0,0],"1212230301","002"],[[2,6],"0123230010","100"],[[5,0],"1123232211","211"],[[4,2],"2211123000","221"],[[6,4],"2233230011","101"],[[0,3],"2212211110","300"]]},
    {"size":8,"dots":[12,40,16,47,50,37,32,6,1,25,43,45,2,19,42,68,13,79,5,51,27,71,78,46,33,60,28,73,24,67,72,48,35,63,14,64,65,75,4,57,21,70,76],"arrows":"2220210130303001321310112130001300102032300121302030221122033300","routes":[[[0,6],"0101212323","100"],[[7,4],"2330000103","110"],[[4,1],"3332122233","312"],[[5,7],"3300330321","222"],[[6,0],"1222323221","201"],[[5,6],"0321110033","122"],[[5,6],"0303000303","310"],[[2,2],"2301033222","012"],[[7,4],"332323332","230"],[[4,5],"1030003012","230"],[[4,4],"2121030001","230"],[[4,1],"3333211230","203"]]},
    {"size":8,"dots":[64,60,29,37,48,55,74,0,77,50,66,51,7,43,12,40,24,31,17,6,72,22,9,23,2,27,38,47,79,80,67,45,35,14,49,70,59,13,8,56,61,76,10,54],"arrows":"2230303031100300203001021322222012232332110131311222200330321301","routes":[[[0,7],"0010001121","123"],[[1,0],"3221012223","211"],[[7,1],"0333321111","011"],[[4,0],"1123223210","113"],[[7,3],"2323323323","310"],[[5,0],"2211233233","331"],[[5,7],"103012123","130"],[[2,6],"0111211030","120"],[[2,2],"2322232101","021"],[[0,1],"2212211221","030"]],"requiredCells":[27]},
    {"size":8,"dots":[63,79,47,23,18,57,1,54,50,9,8,15,30,27,43,34,46,5,2,68,52,39,38,48,75,77,78,22,62,16,28,20,12,74,41,33,32,17,60,53,14,42,56,6],"arrows":"3312202213201213020103333013131010230330321113100303030310030131","routes":[[[3,6],"3012123303","103"],[[3,0],"3322223210","133"],[[7,5],"2301033222","013"],[[2,0],"2233011111","330"],[[3,5],"2112103000","110"],[[6,5],"1030330030","113"],[[1,6],"2300100111","213"],[[7,4],"0033011033","030"],[[3,7],"1000332230","001"],[[1,0],"1112111233","021"]]},
    {"size":8,"dots":[64,60,29,37,48,55,74,0,77,50,66,51,7,43,12,40,24,31,17,6,72,22,9,23,2,27,38,47,79,80,67,45,35,14,49,70,59,13,8,56,61,76,10,54],"arrows":"2230303031100300203001021322222012232332110131311222200330321301","routes":[[[0,7],"0010001121","123"],[[1,0],"3221012223","211"],[[7,1],"0333321111","011"],[[4,0],"1123223210","113"],[[7,3],"2323323323","310"],[[5,7],"103012123","130"],[[2,6],"0111211030","120"],[[2,2],"2322232101","021"],[[0,1],"2212211221","030"],[[5,0],"2211233230","331"]]},
    {"size":8,"dots":[64,60,29,37,48,55,74,0,77,50,66,51,7,43,12,40,24,31,17,6,22,9,23,27,38,79,80,67,35,14,49,70,13,8,56,61,10,39,45,46],"arrows":"2230303031100300203001021322222012232332110131311222200330321301","routes":[[[0,7],"0010001121","123"],[[1,0],"3221012223","211"],[[7,1],"0333321111","011"],[[4,0],"1123223210","113"],[[7,3],"2323323323","310"],[[5,0],"2211233233","331"],[[5,7],"103012123","130"],[[2,6],"0111211030","120"],[[2,2],"2322232101","021"],[[0,1],"2212211221","030"]],"requiredCells":[27]},
    {"size":8,"dots":[64,29,37,48,55,74,50,51,12,40,24,31,17,72,22,9,23,27,38,80,67,45,35,70,59,56,61,60,71,8,39,13,46,3,77,7,14,10,6,43],"arrows":"2230303031100300203001021322222012232332110131311222200330321301","routes":[[[0,7],"0010001121","123"],[[1,0],"3221012223","211"],[[7,1],"0333321111","011"],[[4,0],"1123223210","113"],[[7,3],"2323323323","310"],[[5,7],"103012123","130"],[[2,6],"0111211030","120"],[[2,2],"2322232101","021"],[[0,1],"2212211221","030"],[[5,0],"2211233230","331"]]},
  ];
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

  // Complete short source choreographies with legal travelling steps.
  // Try a different ending if the third-step split or a later crossing fails.
  // The caller must re-grade the complete observations after extension.
  function extend(puzzle,rotation){
    // Reopening the same saved round must reproduce its extended steps.
    const order=()=>rotation===undefined?shuffle(dirs.slice()):dirs.map(d=>(d+rotation)%4);
    const {size,dancers}=puzzle,{minSteps,pacingError}=root.WaltzInference;
    const rules=createWaltzRules(size),used=new Set(dancers.filter(t=>t.moves.length>=minSteps).map(t=>String(t.points)));
    function grow(t){
      if(t.moves.length>=minSteps)return used.has(String(t.points))?null:t;
      const from=t.points.at(-1);
      for(const d of order()){
        const to=from.map((v,i)=>v+rules.deltas[d][i]);
        if(to.some(v=>v<0||v>=size))continue;
        const edge=(a,b)=>[String(a),String(b)].sort().join('/');
        if(t.points.some((p,i)=>i&&edge(t.points[i-1],p)===edge(from,to)))continue;
        const points=[...t.points,to],moves=[...t.moves,d];
        if(pacingError(points))continue;
        for(const axis of moves.length%3?[null]:order()){
          const next={...t,points,moves,split:axis===null?t.split:[...t.split,axis]};
          if(rules.submissionTrace(puzzle,next).failure)continue;
          const complete=grow(next);
          if(complete)return complete;
        }
      }
      return null;
    }
    const result=[];
    for(const t of dancers){
      const next=t.moves.length>=minSteps?t:grow(t);
      if(!next)return false;
      used.add(String(next.points));result.push(next);
    }
    puzzle.dancers=result;
    return true;
  }

  // Additional teams dance new, independently legal routes on the same board.
  // No edge can be traversed twice. Returning from a split is not a travel step.
  function fillCast(puzzle,count){
    const {size,dots,arrows,dancers}=puzzle;
    if(dancers.length===count)return true;
    const rules=createWaltzRules(size),{minSteps}=root.WaltzInference;
    const inside=([x,y])=>x>=0&&x<size&&y>=0&&y<size;
    const slot=([x,y])=>x+size*y;
    const used=new Set(dancers.map(t=>t.points.map(slot).join(',')));
    for(let trial=0;trial<size*size*24&&dancers.length<count;trial++){
      const start=rand(size*size),points=[[start%size,Math.floor(start/size)]],moves=[],split=[];
      const visited=new Set([start]);
      let board=new Set(dots);
      const goal=minSteps+rand(size*size-minSteps);
      for(let step=1;step<=goal;step++){
        const from=points.at(-1);
        let found=false;
        for(const d of shuffle(dirs.slice())){
          const next=from.map((v,j)=>v+rules.deltas[d][j]),c=slot(next);
          if(!inside(next)||visited.has(c)||rules.blocked(board,from,d)||rules.sweepsLanding(board,next,arrows[c]))continue;
          let moved=rules.shift(board,arrows[c]);
          if(step%3===0){
            const axis=shuffle(dirs.slice()).find(a=>!rules.splitBlock(moved,next,a)&&!rules.splitSweep(moved,next,a,arrows));
            if(axis===undefined)continue;
            for(const foot of rules.splitFeet(next,axis))moved=rules.shift(moved,arrows[slot(foot)]);
            split.push(axis);
          }
          points.push(next);moves.push(d);visited.add(c);board=moved;found=true;break;
        }
        if(!found)break;
      }
      const key=points.map(slot).join(',');
      if(moves.length<minSteps||used.has(key))continue;
      used.add(key);
      dancers.push({id:dancers.length+1,side:dancers.length%2,points,moves,split});
    }
    return dancers.length===count;
  }
  // A different legal approach to the same first landing changes the dance
  // without affecting the ensuing laser states. The starting tile triggers
  // nothing. Check the original laser edge and keep every route edge distinct.
  function varyStarts({size,dots,dancers}){
    const {deltas,blocked}=createWaltzRules(size),initial=new Set(dots);
    const used=new Set(dancers.map(t=>t.points.join('/')));
    for(const team of dancers){
      const [x,y]=team.points[1];
      for(const dir of shuffle(dirs.slice())){
        const [a,b]=deltas[dir],start=[x-a,y-b];
        if(start.some(v=>v<0||v>=size)||blocked(initial,start,dir))continue;
        if(team.points.slice(1).some(([u,v])=>u===start[0]&&v===start[1]))continue;
        const next=[start,...team.points.slice(1)],key=next.join('/');
        if(used.has(key))continue;
        used.delete(team.points.join('/'));used.add(key);
        team.points=next;team.moves[0]=dir;break;
      }
    }
  }
  // New dots can change the deductions even when using the same choreography.
  // Keep an addition only after replaying every route on the resulting board.
  function varyDots(puzzle){
    const {size,dots,dancers}=puzzle,limit=dots.length+rand(3);
    if(limit===dots.length)return;
    const rules=createWaltzRules(size);
    const free=Array.from({length:(size+1)**2},(_,i)=>i).filter(i=>!dots.includes(i));
    for(const dot of shuffle(free)){
      dots.push(dot);
      if(!dancers.every(t=>rules.submissionTrace(puzzle,t).failure===null))dots.pop();
      if(dots.length===limit)break;
    }
  }
  function candidates({size=5,teamCount=10,clueCount=1,centerDir,suggest},accept){
    if(teamCount!==10&&teamCount!==12)return null;
    const center=root.WaltzInference.centerIndex(size),deadline=Date.now()+8500;
    const offer=puzzle=>{
      if(!puzzle||puzzle.dancers.length>teamCount)return null;
      if(clueCount&&centerDir!==undefined&&puzzle.arrows[center]!==centerDir)return null;
      if(!fillCast(puzzle,teamCount))return null;
      return accept(puzzle);
    };
    const variants=[];
    for(const layout of layouts)if(layout.size===size&&layout.routes.length<=teamCount){
      for(const turns of dirs)for(const mirror of [false,true])variants.push({layout,turns,mirror});
    }
    // Try a fresh board before consulting known layouts. The short first pass
    // leaves time for independent validation of the alternatives below.
    function randomBoards(until){
      const span=(size+1)**2;
      while(Date.now()<until){
        const dots=shuffle(Array.from({length:span},(_,i)=>i))
          .slice(0,Math.round(span*(.41+Math.random()*.16)));
        const arrows=Array.from({length:size*size},()=>rand(4));
        if(clueCount&&dirs.includes(centerDir))arrows[center]=centerDir;
        const result=offer(search(size,dots,arrows,teamCount,until,clueCount,true));
        if(result)return result;
      }
      return null;
    }
    const fresh=randomBoards(Date.now()+(size<=6?320:170));
    if(fresh)return fresh;
    for(const {layout,turns,mirror} of shuffle(variants)){
      if(Date.now()>=deadline)break;
      const puzzle=transform(layout,turns,mirror);
      if(clueCount&&centerDir!==undefined&&puzzle.arrows[center]!==centerDir)continue;
      const needed=new Set(puzzle.requiredCells);
      if(clueCount)needed.add(center);
      if(needed.size>clueCount){
        if(puzzle.dancers.length===teamCount)suggest?.(puzzle);
        continue;
      }
      varyStarts(puzzle);
      varyDots(puzzle);
      const result=offer(puzzle);
      if(result)return result;
    }
    return randomBoards(Math.min(deadline,Date.now()+1600));
  }
  root.WaltzShort={extend,paths:(p,until)=>search(p.size,p.dots,p.arrows,p.dancers.length,until,0,true,true),layouts,transform,varyStarts,varyDots,generate,sample,candidates,fillCast,denseOpening,defaultPuzzle:()=>sample(5,16)};
})(globalThis);
