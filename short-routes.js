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
      const cells=[start],moves=[],split=[],visited=new Set(),seen=new Set();
      for(let i=1;i<=limit;i++){
        let best=null,score=-Infinity;
        for(const dir of dirs){
          const next=neighbors[cell][dir],dots=states[state].dots;
          if(next<0||blocked(dots,points[cell],dir)||sweepsLanding(dots,points[next],arrows[next]))continue;
          const moved=shift(state,next,arrows),key=(moved*n+next)*3+i%3;
          if(seen.has(key))continue;
          for(const axis of i%3===0?dirs:[-1]){
            if(axis>=0&&!safeSplit(moved,next,axis,arrows))continue;
            const touched=axis<0?[next]:[next,...feet[next][axis]];
            const quality=Math.random()*3+touched.filter(v=>!visited.has(v)).length;
            if(quality>score){best={next,moved,key,dir,axis,touched};score=quality;}
          }
        }
        if(!best)break;
        seen.add(best.key);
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
    {"size":5,"dots":[11,23,20,2,10,28,26,35,7,29,13,3,6,15,9,14],"centers":[0,1,2,3],"routes":[[[2,0],"320","0"],[[2,0],"31311313","00"],[[3,2],"132233031","002"],[[4,2],"022","2"],[[0,2],"021","0"],[[4,2],"030322303","032"],[[4,2],"321","2"],[[2,3],"20300101","01"],[[1,4],"00122","1"],[[4,3],"032030","02"]]},
    {"size":5,"dots":[8,29,21,17,26,16,15,1,25,19,12,9,23],"centers":[3,0,1,2],"routes":[[[0,2],"112","0"],[[1,3],"020","0"],[[3,3],"1310030312","230"],[[1,0],"312","0"],[[0,4],"001002102","221"],[[0,4],"020113211","210"],[[4,0],"3312332002","000"],[[4,4],"020320330","220"],[[1,3],"130","0"],[[2,2],"320013021","000"]]},
    {"size":6,"dots":[14,41,15,39,37,42,2,30,11,26,23,18,8,36,28,7,6,5,32,25,13,17],"centers":[2,null,null,null],"routes":[[[3,2],"31231003","31"],[[4,1],"2300","3"],[[2,0],"3222232011","022"],[[4,5],"10300100","32"],[[1,0],"2311021123","132"],[[1,3],"2210111022","022"],[[5,2],"0302230222","000"],[[4,3],"2233310111","002"],[[5,0],"3223032322","221"],[[1,1],"2322213113","200"]]},
    {"size":6,"dots":[27,29,15,30,37,33,20,38,6,22,44,11,34,21,47,40,32,18,10,23,4,36],"centers":[0,null,null,null],"routes":[[[3,2],"12311","1"],[[3,2],"132","0"],[[4,3],"0123202312","213"],[[2,0],"323122321","233"],[[5,2],"0032333220","020"],[[3,4],"2100102203","122"],[[1,1],"2132212000","333"],[[3,4],"3103001212","130"],[[3,1],"3330120121","202"],[[0,2],"0013212230","002"]]},
    {"size":6,"dots":[5,24,20,0,28,38,25,19,32,7,43,45,22,8,42,16,9,13,27,15,40,37,12,30,6],"centers":[3,0,2,3],"routes":[[[2,4],"133","0"],[[2,3],"210","2"],[[0,1],"2211000111","200"],[[3,5],"103233300","302"],[[4,2],"122300013","212"],[[0,1],"213001","20"],[[1,5],"02110033","03"],[[3,4],"0033200021","112"],[[1,0],"1121130","11"],[[4,4],"333031111","021"]]},
    {"size":7,"dots":[5,26,48,38,1,44,47,21,53,30,43,51,32,40,19,36,12,55,61,23,4,10,34,8,6,46,2,9,11,63,33],"centers":[2,3,0,1],"routes":[[[2,2],"122332121","200"],[[4,5],"201033","22"],[[6,3],"202322","20"],[[4,5],"210333","13"],[[5,5],"01321323","31"],[[1,1],"3123222210","020"],[[2,1],"223031222","320"],[[4,1],"212","0"],[[2,2],"311203222","020"],[[0,2],"0011121113","032"],[[0,5],"120000","22"],[[5,1],"2003122302","000"],[[2,1],"331011232","202"],[[4,2],"21012","1"],[[6,0],"233","1"]]},
    {"size":8,"dots":[41,30,74,9,3,68,54,80,6,57,67,42,56,35,4,64,31,55,29,26,38,13,32,19,24,34,61,65,20,52,46,17,72,15,60,48,79,16,76,37],"centers":[1,null,null,3],"routes":[[[2,2],"1010","3"],[[6,2],"200013133","000"],[[3,7],"020233110","003"],[[7,7],"0003303001","233"],[[7,7],"003000","30"],[[1,1],"0321","2"],[[2,6],"112110","02"],[[1,2],"220210003","202"],[[7,0],"323230230","010"],[[7,1],"2320013","02"],[[4,2],"03012","0"],[[5,4],"233332301","112"],[[6,6],"132130","02"],[[2,1],"230133","32"],[[1,3],"032021","23"],[[4,3],"311","3"],[[0,7],"113","0"],[[0,2],"122111222","330"],[[6,7],"103","0"]]}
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
