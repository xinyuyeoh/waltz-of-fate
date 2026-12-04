// Necessary conditions only. A surviving route is not a uniqueness certificate.
// The exact search remains responsible for assigning one direction per cell.
(function(root){
  function create(size,dots,dancers){
    const {lattice:L,deltas,blocked,splitBlock,splitSweep,sweepsLanding}=createWaltzRules(size);
    const states=Array.from({length:L*L},(_,i)=>i),dirs=[0,1,2,3];
    // A laser layout is determined by its total translation from the initial one.
    const shift=states.map(i=>deltas.map(([dx,dy])=>(i%L+dx+L)%L+L*((Math.floor(i/L)+dy+L)%L)));
    const lasers=states.map(i=>new Set(dots.map(d=>
      (d%L+i%L)%L+L*((Math.floor(d/L)+Math.floor(i/L))%L))));
    const splitCache=new Map(),arrows=Array(size*size).fill(-1);
    const tables=new WeakMap();

    // Each row joins the layouts before and after one observed step. x,y,z
    // are direction bits for the landing and, when applicable, both toes.
    function table(team){
      if(tables.has(team))return tables.get(team);
      let before=[0];
      const steps=team.triggers.map(([a,b,c],step)=>{
        const from=team.points[step],pos=team.points[step+1],axis=team.split[(step-2)/3];
        const rows=[],after=new Set();
        for(const s of before){
          if(blocked(lasers[s],from,team.moves[step]))continue;
          for(const d of dirs){
            if(sweepsLanding(lasers[s],pos,d))continue;
            const u=shift[s][d];
            if(b===undefined){
              rows.push({s,t:u,x:1<<d,y:1,z:1});after.add(u);
              continue;
            }
            const key=(a*4+axis)*L*L+u;
            let allowed=splitCache.get(key);
            if(!allowed){
              allowed=[];
              if(!splitBlock(lasers[u],pos,axis)){
                for(const e of dirs)for(const f of dirs){
                  arrows[b]=e;arrows[c]=f;
                  if(!splitSweep(lasers[u],pos,axis,arrows))
                    allowed.push({y:1<<e,z:1<<f,t:shift[shift[u][e]][f]});
                }
              }
              splitCache.set(key,allowed);
            }
            for(const {y,z,t} of allowed){
              rows.push({s,t,x:1<<d,y,z});after.add(t);
            }
          }
        }
        before=[...after];
        return {a,b,c,rows,valid:new Array(rows.length),length:0};
      });
      tables.set(team,steps);
      return steps;
    }

    const reachable=new Uint8Array(L*L);
    function check(partial){
      const domains=partial.map(d=>d<0?15:1<<d);
      let changed=true;
      while(changed){
        changed=false;
        for(const team of dancers){
          const steps=table(team);
          // Propagate reachable layouts from the actual initial pattern.
          reachable.fill(0);reachable[0]=1;
          for(let i=0;i<steps.length;i++){
            const h=steps[i],{a,b,c,rows,valid}=h;
            const A=domains[a],B=b===undefined?15:domains[b],C=c===undefined?15:domains[c];
            let n=0;
            for(const row of rows){
              if(!reachable[row.s]||!(row.x&A)||!(row.y&B)||!(row.z&C))continue;
              valid[n++]=row;
            }
            if(!n){
              const [x,y]=team.points[i+1],cell=String.fromCharCode(65+x)+(y+1);
              const action=b===undefined?'跨格、落脚和激光移动':'跨格、落脚、双分点地和激光移动';
              return {team:team.id,step:i+1,reason:`把各队能走完全程的候选方向取交集后，第 ${team.id} 队第 ${i+1} 步到 ${cell} 时，已没有一种盘面能安全完成${action}。`};
            }
            reachable.fill(0);
            for(let j=0;j<n;j++)reachable[valid[j].t]=1;
            h.length=n;
          }
          // Keep only layouts that can also finish this route. Intersect
          // directions across visits and teams, repeating until stable. Two
          // visits may still disagree inside one candidate trajectory. That
          // relaxation can miss contradictions, never remove a legal solution.
          reachable.fill(1);
          for(let i=steps.length-1;i>=0;i--){
            const {a,b,c,valid,length}=steps[i];
            let A=0,B=0,C=0,n=0;
            for(let j=0;j<length;j++){
              const row=valid[j];
              if(!reachable[row.t])continue;
              A|=row.x;B|=row.y;C|=row.z;
              valid[n++]=row;
            }
            reachable.fill(0);
            for(let j=0;j<n;j++)reachable[valid[j].s]=1;
            if((domains[a]&A)!==domains[a]){domains[a]&=A;changed=true}
            if(b!==undefined){
              if((domains[b]&B)!==domains[b]){domains[b]&=B;changed=true}
              if((domains[c]&C)!==domains[c]){domains[c]&=C;changed=true}
            }
          }
        }
      }
      return null;
    }
    return {check};
  }
  root.WaltzPropagation={create};
})(globalThis);
