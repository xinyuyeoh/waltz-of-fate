// Short choreography is selected for what it can rule out. Only the full
// solver can certify uniqueness; the faster single-cell checks just rank paths.
(function(root){
  const dirs=[0,1,2,3],limit=10;
  const rand=n=>Math.floor(Math.random()*n);
  function shuffle(a){
    for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
    return a;
  }
  function pack(size,dots,result){
    return {size,dots,arrows:result.arrows,dancers:result.dancers,inference:true,
      starts:[],goal:[-1,-1],ruleVersion:root.WaltzInference.ruleVersion};
  }
  function solve(size,dots,center,paths,deadline){
    return root.WaltzInference.validate(size,paths.map(p=>p.points),dots,deadline,paths.map(p=>p.split),center);
  }
  function search(size,dots,arrows,maxTeams,deadline){
    const rules=createWaltzRules(size);
    const {lattice:L,deltas,splitFeet,splitBlock,splitSweep,sweepsLanding,blocked}=rules;
    const center=root.WaltzInference.centerIndex(size),given=arrows[center],n=size*size;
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
      if(cells.length<4)return null;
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
    const need=new Set([centerToken]);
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
      board[center]=given;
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
          for(const [token,hit] of path.evidence)if(left.has(token))gain[Math.max(3,hit)]+=counts[token]**-.45;
          const noise=.83+Math.random()*.34;
          let sum=0;
          for(let i=3;i<=path.moves.length;i++){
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
      domains[center]=1<<given;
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
          const p=paths[i];let lo=3,hi=p.points.length-1;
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
  // Each seed stores public centre directions by rotation (null skips an
  // unverified rotation) and [start, movement digits, split-axis digits].
  const seeds=[
    {"size":5,"dots":[2,22,34,8,23,14,20,30,10,33,6,11,35,21,31,3],"centers":[2,3,0,1],"routes":[[[3,3],"321","0"],[[2,1],"221","0"],[[0,0],"221001212","001"],[[1,0],"2223","3"],[[1,3],"211010003","020"],[[2,3],"300101221","002"],[[1,0],"322","2"],[[3,4],"103","1"],[[1,1],"2101210","22"],[[2,1],"223","2"]]},
    {"size":5,"dots":[13,14,20,22,21,4,8,18,34,5,2,3,28],"centers":[2,3,0,1],"routes":[[[2,2],"032","1"],[[1,0],"232","2"],[[2,0],"223","0"],[[3,2],"301012223","022"],[[2,4],"330001221","233"],[[3,1],"221003303","220"],[[2,3],"321100033","000"],[[4,4],"003032212","300"],[[2,4],"030","0"],[[3,3],"230330","12"]]},
    {"size":6,"dots":[17,25,12,32,5,3,28,42,44,48,23,15,1,33,39,37,24,31,16,13,43,36],"centers":[3,2,2,2],"routes":[[[2,5],"003030112","023"],[[3,4],"321","0"],[[0,3],"221010101","012"],[[4,3],"001033223","201"],[[4,5],"103300101","312"],[[2,0],"321212","20"],[[1,2],"322111110","222"],[[1,4],"101112","22"],[[4,1],"3233","2"],[[0,4],"11033","1"],[[2,4],"210030321","111"],[[2,0],"232221210","101"],[[1,1],"32101103","03"],[[0,4],"210101110","122"]]},
    {"size":6,"dots":[42,23,12,34,7,0,25,32,22,1,46,43,8,13,31,14,30,19,20,9,27,41,33,15,40],"centers":[1,null,null,null],"routes":[[[1,2],"100121103","020"],[[1,1],"121121233","221"],[[0,2],"212321101","100"],[[2,5],"101","1"],[[3,0],"223303011","220"],[[5,5],"333","0"],[[4,1],"0323322","01"],[[2,4],"101223330","002"],[[4,3],"03032222","13"],[[0,5],"00101","0"],[[2,0],"12122223","31"],[[1,0],"12210012","30"]]},
    {"size":6,"dots":[43,39,14,48,42,37,36,41,16,20,22,33,9,24,23,11,10,19,3,1,4,44,25,40,7],"centers":[0,2,3,null],"routes":[[[3,2],"001","0"],[[2,1],"121","0"],[[0,4],"211101","01"],[[0,5],"01030011","12"],[[5,4],"003222103","300"],[[5,0],"323032223","112"],[[1,2],"01112222","11"],[[1,4],"011122303","100"],[[0,1],"12210103","22"],[[1,3],"32111003","10"],[[1,0],"111233221","013"]]},
    {"size":7,"dots":[20,4,25,50,36,28,38,31,47,10,0,29,60,24,59,56,26,17,54,9,57,5,33,12,53,48,8,19,11,41,35],"centers":[1,2,3,0],"routes":[[[3,2],"323","1"],[[1,2],"11012222","22"],[[6,3],"0033303323","200"],[[6,4],"230033","02"],[[3,5],"3303011001","022"],[[0,6],"01211103","00"],[[3,5],"3303000012","020"],[[4,1],"1122223003","222"],[[6,1],"0321233032","230"],[[0,6],"0121103010","000"],[[3,3],"01210","1"],[[3,4],"3032221111","100"],[[2,4],"11000110","22"],[[4,6],"0000103033","110"],[[3,4],"2103333212","020"],[[6,5],"3333323000","102"],[[2,6],"0000032211","101"],[[3,4],"21100012","32"]]},
    {"size":8,"dots":[41,73,47,79,65,28,23,58,6,18,38,61,21,54,25,56,76,71,12,33,69,44,75,49,35,51,63,11,77,4,40,37,36,10,17,14,70,31,43,9],"centers":[2,3,0,3],"routes":[[[2,5],"010103","23"],[[3,4],"330","0"],[[5,0],"233033222","201"],[[7,4],"22333211","20"],[[1,7],"3011","2"],[[7,3],"30012333","31"],[[2,5],"03301000","21"],[[4,6],"001112232","120"],[[4,2],"10032333","01"],[[3,7],"30303","2"],[[6,3],"330321211","333"],[[7,4],"223000300","110"],[[2,2],"212110112","122"],[[2,6],"103010111","320"],[[2,5],"000100111","000"],[[3,1],"23030","1"],[[3,3],"233221210","122"],[[5,7],"30333032","10"],[[3,4],"32332123","12"]]},
  ];
  // On even boards each rotation can expose a different central tile.
  // Re-solve each variant under its own public clue instead of trusting a seed.
  function sample(size,dotCount,rotation=0,maxTeams=40,centerDir){
    const {deltas}=createWaltzRules(size);
    for(const seed of seeds){
      if(seed.size!==size||seed.dots.length!==dotCount||seed.routes.length>maxTeams)continue;
      for(let offset=0;offset<8;offset++){
        const turns=(rotation+Math.floor(offset/2))%4,mirror=offset%2;
        if(seed.centers[turns]===null)continue;
        const direction=d=>mirror?3-d:d;
        const given=direction(seed.centers[turns]);
        if(centerDir!==undefined&&given!==centerDir)continue;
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
        if(result.arrows&&root.WaltzEarly.analyze(size,dots,result.dancers,given).joint.length)
          return pack(size,dots,result);
      }
    }
    return null;
  }
  function generate({size=5,dotCount=16,maxTeams=20,centerDir}={}){
    // A route can constrain at most ten landings plus six split feet.
    if(maxTeams*(limit+2*Math.floor(limit/3))+1<size*size)return null;
    const deadline=Date.now()+3600,center=root.WaltzInference.centerIndex(size);
    for(let trial=0;trial<160&&Date.now()<deadline;trial++){
      const dots=shuffle(Array.from({length:(size+1)**2},(_,i)=>i)).slice(0,dotCount);
      const arrows=Array.from({length:size*size},()=>rand(4));
      if(dirs.includes(centerDir))arrows[center]=centerDir;
      const puzzle=search(size,dots,arrows,maxTeams,deadline);
      if(puzzle&&root.WaltzEarly.analyze(size,dots,puzzle.dancers,arrows[center]).joint.length)return puzzle;
    }
    return sample(size,dotCount,rand(4),maxTeams,centerDir);
  }
  root.WaltzShort={generate,sample,defaultPuzzle:()=>sample(5,16)};
})(globalThis);
