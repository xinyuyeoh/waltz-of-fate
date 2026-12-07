// The proof input deliberately contains no hidden arrows. The opening uses
// only the cited prefixes. Later deductions prefer short local explanations.
(function(root){
  const dirs=[0,1,2,3];
  const one=m=>m!==0&&(m&(m-1))===0;
  const bits=m=>dirs.filter(d=>m&(1<<d));
  const publicPairs=({size,givens,centerDir})=>givens??(centerDir===undefined?[]:[[WaltzInference.centerIndex(size),centerDir]]);
  const take=(team,steps)=>({...team,points:team.points.slice(0,steps+1),
    moves:team.moves?.slice(0,steps),split:team.split?.slice(0,Math.floor(steps/3))??[]});

  // Enumerate one team's actual prefix. Never look at the crossing after its
  // last landing. A third landing includes the simultaneous two-foot shift.
  function tablesFor({size,dots,dancers},given,steps){
    const r=createWaltzRules(size),slot=([x,y])=>y*size+x;
    const board=Array(size*size).fill(-1);
    for(const [c,d] of given)board[c]=d;
    const shifted=new Map(),initial=new Set(dots);
    const shift=(s,d)=>{
      let next=shifted.get(s);
      if(!next){next=[];shifted.set(s,next);}
      return next[d]??(next[d]=r.shift(s,d));
    };
    return dancers.flatMap((team,index)=>{
      const pts=team.points.slice(0,steps+1);
      if(pts.length!==steps+1)return [];
      const cells=[],events=[];
      for(let i=1;i<=steps;i++){
        const from=pts[i-1],to=pts[i];
        const dir=r.deltas.findIndex(([dx,dy])=>from[0]+dx===to[0]&&from[1]+dy===to[1]);
        if(dir<0||to.some(v=>v<0||v>=size))return [];
        const axis=i%3===0?team.split?.[i/3-1]:undefined;
        if(i%3===0&&!dirs.includes(axis))return [];
        const foot=axis===undefined?[]:r.splitFeet(to,axis);
        if(foot.some(p=>p.some(v=>v<0||v>=size)))return [];
        const triggers=[slot(to),...foot.map(slot)];
        for(const c of triggers)if(board[c]<0&&!cells.includes(c))cells.push(c);
        events.push({from,to,dir,axis,triggers});
      }
      const rows=[],masks=new Map(cells.map(c=>[c,0]));
      function visit(i,state){
        if(i===steps){
          rows.push(cells.map(c=>{
            const d=board[c];masks.set(c,masks.get(c)|(1<<d));return d;
          }));
          return;
        }
        const {from,to,dir,axis,triggers}=events[i];
        if(r.blocked(state,from,dir))return;
        function choose(j,s){
          if(j===triggers.length){
            if(axis!==undefined){
              if(r.splitSweep(s,to,axis,board))return;
              s=shift(shift(s,board[triggers[1]]),board[triggers[2]]);
            }
            visit(i+1,s);return;
          }
          const c=triggers[j],old=board[c];
          for(const d of old<0?dirs:[old]){
            if(!j&&r.sweepsLanding(s,to,d))continue;
            const moved=j?s:shift(s,d);
            if(!j&&axis!==undefined&&r.splitBlock(moved,to,axis))continue;
            board[c]=d;choose(j+1,moved);
          }
          board[c]=old;
        }
        choose(0,state);
      }
      visit(0,initial);
      return [{id:team.id??index+1,cells,rows,masks}];
    });
  }

  // Join exactly on shared cells. Private columns need no Cartesian product.
  // Once shared values are fixed, every remaining row has a compatible row
  // in every other team, so all of its directions are witnessed.
  function joined(group,budget){
    if(!group.length||group.some(t=>!t.rows.length))return new Map();
    if(group.length===1)return group[0].masks;
    const refs=new Map(),out=new Map(),upper=new Map();
    group.forEach((t,i)=>t.cells.forEach((c,j)=>{
      if(!refs.has(c))refs.set(c,[]);
      refs.get(c).push([i,j]);out.set(c,0);
      upper.set(c,(upper.get(c)??15)&t.masks.get(c));
    }));
    const shared=[...refs.keys()].filter(c=>refs.get(c).length>1)
      .sort((a,b)=>bits(upper.get(a)).length-bits(upper.get(b)).length);
    function join(depth,rows){
      if(depth===shared.length){
        for(let i=0;i<group.length;i++){
          const {cells}=group[i];
          for(let j=0;j<cells.length;j++){
            const c=cells[j],target=upper.get(c);
            let mask=out.get(c);
            if(mask===target)continue;
            for(const row of rows[i]){mask|=1<<row[j];if(mask===target)break;}
            out.set(c,mask);
          }
        }
        return [...out].every(([c,m])=>m===upper.get(c));
      }
      const c=shared[depth];
      next:for(const d of bits(upper.get(c))){
        const subset=rows.slice();
        for(const [i,j] of refs.get(c)){
          budget.left-=rows[i].length;
          if(budget.left<0)return true;
          subset[i]=rows[i].filter(row=>row[j]===d);
          if(!subset[i].length)continue next;
        }
        if(join(depth+1,subset))return true;
      }
      return false;
    }
    join(0,group.map(t=>t.rows));
    // A limited search can miss an opening, never certify an incomplete one.
    return budget.left<0?null:out;
  }
  const forced=masks=>[...masks].filter(([,mask])=>one(mask)).map(([c])=>c);
  function findGroup(tables,steps,limit=1500000){
    const useful=tables.filter(t=>t.cells.length&&t.rows.length);
    const budget={left:limit},memo=new Map();
    const merge=group=>{
      const key=group.map(t=>t.id).join(',');
      if(!memo.has(key))memo.set(key,joined(group,budget));
      return memo.get(key);
    };
    let single=null;
    for(const t of useful){
      const cells=forced(t.masks);
      if(cells.length&&(!single||cells.length>single.cells.length))single={pair:[t.id],cells,joint:[],steps};
    }
    const edges=useful.map(t=>useful.filter(u=>u!==t&&u.cells.some(c=>t.masks.has(c))));
    const index=new Map(useful.map((t,i)=>[t,i]));
    let groups=useful.map(t=>[t]);
    for(let n=2;n<=4&&groups.length&&budget.left>=0;n++){
      const seen=new Set(),next=[];
      for(const group of groups)for(const t of group)for(const u of edges[index.get(t)]){
        if(group.includes(u))continue;
        const g=[...group,u].sort((a,b)=>a.id-b.id),pair=g.map(v=>v.id),key=pair.join(',');
        if(seen.has(key))continue;
        seen.add(key);
        const masks=merge(g);
        if(!masks)return single;
        if(!masks.size||[...masks.values()].some(m=>!m))continue;
        if(n<4)next.push(g);
        const cells=forced(masks);
        if(!cells.length)continue;
        const smaller=g.map(t=>merge(g.filter(v=>v!==t)));
        if(smaller.includes(null))return single;
        const joint=cells.filter(c=>smaller.every(m=>!one(m.get(c)||0)));
        if(joint.length)return {pair,cells,joint,steps};
      }
      groups=next;
    }
    return single;
  }
  function opening(input){
    const {size,dots,dancers}=input,givens=publicPairs(input),given=new Map(givens);
    const early=root.WaltzEarly.analyze(size,dots,dancers,givens);
    if(early.joint.length)return {...early,steps:2};
    let single=null;
    for(let steps=2;steps<=5;steps++){
      const match=findGroup(tablesFor(input,given,steps),steps);
      if(match?.joint.length)return match;
      if(match&&!single)single=match;
    }
    return single;
  }
  function prefixTeams(input,pair,steps){
    return pair.map(id=>take(input.dancers.find(t=>t.id===id),steps));
  }
  // A local proof never reads a later crossing. To inspect a rejected direction
  // lazily, branch on the first unknown needed by an observed move. A complete
  // assignment would be a counterexample, not a contradiction.
  function localBranch(input,known,scope){
    const {size,dots}=input,r=createWaltzRules(size);
    const teams=prefixTeams(input,scope.pair,scope.steps);
    const arrows=Array(size*size).fill(-1);
    for(const [c,d] of known)arrows[c]=d;
    function inspect(){
      let pending;
      for(const team of teams){
        const hit=r.submissionTrace({dots,arrows},team).failure;
        if(!hit)continue;
        const detail={team:team.id,step:hit.step,kind:hit.kind};
        if(hit.type!=='missing')return {...detail,reason:hit.reason};
        if(!pending||pending.step>hit.step)pending={...detail,cell:hit.cell[0]+size*hit.cell[1]};
      }
      if(!pending)throw new Error('这组假设仍能完成指定舞步');
      return pending;
    }
    const hit=inspect();
    if(hit.reason)return hit;
    const rejected=dirs.map(d=>{
      arrows[hit.cell]=d;
      const why=inspect();arrows[hit.cell]=-1;
      return {values:[[hit.cell,d]],...why};
    });
    return {...hit,cells:[hit.cell],rejected,scope};
  }
  function localStep(input,known,scope,cell,dir,tables){
    const {size,dots}=input,r=createWaltzRules(size),teams=prefixTeams(input,scope.pair,scope.steps);
    const arrows=Array(size*size).fill(-1);
    for(const [c,d] of known)arrows[c]=d;
    const validRows=tables.map(t=>t.rows.filter(row=>t.cells.every((c,i)=>!known.has(c)||known.get(c)===row[i])));
    const rejected=dirs.filter(d=>d!==dir).map(d=>{
      arrows[cell]=d;
      let pending;
      for(const t of teams){
        const hit=r.submissionTrace({dots,arrows},t).failure;
        if(!hit)continue;
        const info={values:[[cell,d]],team:t.id,step:hit.step,kind:hit.kind};
        if(hit.type!=='missing')return {...info,reason:hit.reason};
        pending??=info;
      }
      if(!pending)throw new Error('前几步未能唯一确定此格');
      const rows=tables.map((t,i)=>{
        const col=t.cells.indexOf(cell);
        return col<0?validRows[i]:validRows[i].filter(row=>row[col]===d);
      });
      const impossible=tables.filter((_,i)=>!rows[i].length);
      if(impossible.length)pending.impossible=impossible.map(t=>t.id);
      else{
        for(const c of new Set(tables.flatMap(t=>t.cells))){
          const choices=tables.flatMap((t,i)=>{
            const col=t.cells.indexOf(c);
            if(col<0)return [];
            return [{id:t.id,dirs:[...new Set(rows[i].map(row=>row[col]))].sort()}];
          });
          if(!dirs.some(d=>choices.every(s=>s.dirs.includes(d)))){
            pending.clash={cell:c,choices};break;
          }
        }
      }
      return pending;
    });
    return {local:true,scope,cells:[cell],accepted:[[cell,dir]],rejected,
      sources:tables.map((t,k)=>{
        const rows=validRows[k];
        const i=t.cells.indexOf(cell);
        return {id:t.id,choices:i<0?[]:[...new Set(rows.map(row=>row[i]))].sort(),count:rows.length};
      })};
  }
  function localSteps(input,known,pair,steps){
    const tables=tablesFor({...input,dancers:prefixTeams(input,pair,steps)},known,steps);
    const merged=joined(tables,{left:Infinity});
    const accepted=forced(merged).sort((a,b)=>{
      const alone=c=>tables.some(t=>one(t.masks.get(c)||0));
      return Number(alone(b))-Number(alone(a));
    });
    const result=[],prior=new Map(known);
    for(const c of accepted){
      const d=bits(merged.get(c))[0],scope={pair,steps};
      result.push(localStep(input,prior,scope,c,d,tables));
      prior.set(c,d);
    }
    return result;
  }
  function twoSteps({size,dots,dancers,pair=[]},given){
    const rules=createWaltzRules(size);
    const board={dots,arrows:Array(size*size).fill(-1)};
    for(const [c,d] of given)board.arrows[c]=d;
    const choices=c=>given.has(c)?[given.get(c)]:dirs;
    const slot=([x,y])=>x+size*y;
    const tables=pair.map(id=>{
      const t=dancers.find(v=>v.id===id);
      const team={id,points:t.points.slice(0,3),moves:t.moves.slice(0,2),split:[]};
      const [a,b]=team.points.slice(1).map(slot);
      const rows=[],tests=[];
      for(const first of choices(a)){
        board.arrows[a]=first;
        const ok=[],fail=[];
        for(const second of choices(b)){
          board.arrows[b]=second;
          const hit=rules.submissionTrace(board,team).failure;
          if(hit)fail.push({dir:second,reason:hit.reason,step:hit.step});
          else {ok.push(second);rows.push([[a,first],[b,second]]);}
        }
        if(!given.has(b))board.arrows[b]=-1;
        tests.push({first,ok,fail});
      }
      if(!given.has(a))board.arrows[a]=-1;
      return {id,a,b,rows,tests};
    });
    // A common arrow must agree in every occurrence, including when it is
    // the second landing of one team and the first landing of another.
    let matches=[new Map(given)];
    for(const {rows} of tables){
      const next=[];
      for(const known of matches)for(const row of rows){
        if(row.every(([c,d])=>!known.has(c)||known.get(c)===d))next.push(new Map([...known,...row]));
      }
      matches=next;
    }
    if(!matches.length)throw new Error('开局舞步互相矛盾');
    const accepted=[...matches[0]].filter(([c,d])=>!given.has(c)&&matches.every(m=>m.get(c)===d));
    return {tables,accepted,matches:matches.map(m=>[...m].filter(([c])=>!given.has(c)))};
  }
  // Prefer deductions which need no assumptions about other unknown tiles.
  // Stop each replay at its first missing arrow. A later move cannot be used
  // until all the arrows that affect it have already been established.
  function direct(input,known){
    const {size,dots,dancers}=input,rules=createWaltzRules(size);
    const arrows=Array(size*size).fill(-1);
    for(const [c,d] of known)arrows[c]=d;
    const frontier=new Map();
    for(const team of dancers){
      const hit=rules.submissionTrace({arrows,dots},team).failure;
      if(!hit)continue;
      if(hit.type!=='missing')throw new Error('已推得的方向与舞步冲突');
      const c=hit.cell[1]*size+hit.cell[0];
      if(!frontier.has(c))frontier.set(c,[]);
      frontier.get(c).push({team,hit});
    }
    for(const [c,uses] of frontier){
      const rejected=[];
      for(const d of dirs){
        arrows[c]=d;
        for(const {team} of uses){
          const hit=rules.submissionTrace({arrows,dots},team).failure;
          if(!hit||hit.type==='missing')continue;
          rejected.push({values:[[c,d]],team:team.id,step:hit.step,kind:hit.kind,reason:hit.reason});
          break;
        }
      }
      arrows[c]=-1;
      if(rejected.length!==3)continue;
      const d=dirs.find(d=>!rejected.some(r=>r.values[0][1]===d));
      const {team,hit}=uses[0];
      return {direct:true,team:team.id,step:hit.step,kind:hit.kind,cells:[c],accepted:[[c,d]],rejected};
    }
    return null;
  }
  function explain(input){
    input=WaltzInference.observations(input);
    const {size,dots,dancers,assumptions}=input;
    const given=new Map(publicPairs(input));
    const solve=known=>{
      const all=new Map(given);
      for(const [cell,dir] of known){
        if(all.has(cell)&&all.get(cell)!==dir)throw new Error('假设与已知箭头冲突');
        all.set(cell,dir);
      }
      const proof={known:[...all],path:[],root:null};
      const check=WaltzInference.validatePrefix(size,dancers.map(t=>t.points),dots,Infinity,
        dancers.map(t=>t.split),[...given],proof);
      return {proof,check};
    };
    if(assumptions){
      if(input.scope){
        const known=new Map(given);
        for(const [c,d] of assumptions){
          if(known.has(c)&&known.get(c)!==d)throw new Error('假设与已知箭头冲突');
          known.set(c,d);
        }
        return localBranch(input,known,input.scope);
      }
      const {proof,check}=solve(assumptions);
      if(!proof.root||check.arrows||check.code==='timeout')throw new Error('无法验证这组假设的矛盾');
      return proof.root;
    }
    const pair=input.pair??[],path=[];
    let queue=[];
    let requested=input.steps;
    // Legacy callers may provide just the witness team IDs. Determine how
    // many observations those teams need instead of assuming two landings.
    if(!requested&&pair.length){
      const selected=dancers.filter(t=>pair.includes(t.id));
      requested=opening({...input,dancers:selected})?.steps;
    }
    // Even an unrestricted proof starts with the independently verifiable
    // two-landing deductions. Keep the same collision witnesses as the grader.
    const early=root.WaltzDifficulty.openingTests(input)(given).path;
    const prior=new Map(given),rules=createWaltzRules(size);
    for(const s of early){
      const rejected=s.rejected.map(({dir,tree})=>{
        const arrows=Array(size*size).fill(-1);
        for(const [i,d] of prior)arrows[i]=d;
        arrows[s.cell]=dir;
        const t=dancers.find(t=>t.id===tree.team);
        const hit=rules.submissionTrace({arrows,dots},take(t,2)).failure;
        if(!hit||hit.step!==tree.step||hit.type==='missing')throw Error('开局排除未通过复核');
        return {values:[[s.cell,dir]],team:t.id,step:hit.step,kind:hit.kind,reason:hit.reason};
      });
      queue.push({direct:true,openingRound:s.openingRound,team:rejected[0].team,step:rejected[0].step,
        cells:[s.cell],accepted:[[s.cell,s.dir]],rejected});
      prior.set(s.cell,s.dir);
    }
    let start=early.length||requested>2?{accepted:[]}:twoSteps(input,given);
    if(!early.length&&(requested>2||(!requested&&!start.accepted.length))){
      for(let steps=requested||3;steps<=5;steps++){
        queue=localSteps(input,given,pair,steps);
        if(queue.length){start=queue.shift();break;}
        if(requested)break;
      }
    }
    const known=new Map([...given,...start.accepted]);
    // A short-prefix explanation is often easier than a global case split.
    // Prefer one action without assumptions, then a small group of prefixes.
    // Reuse a certified global path when local deductions run out.
    let remaining=[],answer,localBudget=36;
    while(known.size<size*size){
      let step=queue.shift()??direct(input,known);
      if(!step&&localBudget>0){
        localBudget--;
        for(let steps=2;steps<=5;steps++){
          const tables=tablesFor(input,known,steps);
          const single=tables.find(t=>forced(t.masks).length);
          const match=single?{pair:[single.id]}:findGroup(tables,steps,100000);
          if(!match)continue;
          queue=localSteps(input,known,match.pair,steps);
          step=queue.shift();
          if(step)break;
        }
      }
      if(step)remaining=[];
      else{
        if(!remaining.length){
          const {proof,check}=solve([...known]);
          if(!check.arrows)throw new Error(check.error);
          answer=check.arrows;remaining=proof.path;
        }
        step=remaining.shift();
      }
      if(!step?.accepted?.length)throw new Error('推理未覆盖完整盘面');
      path.push(step);
      for(const [c,d] of step.accepted)known.set(c,d);
    }
    if(!answer)answer=solve([...known]).check.arrows;
    if(!answer?.every((d,c)=>known.get(c)===d))throw new Error('推理未覆盖完整盘面');
    return {start,path};
  }
  root.WaltzProof={opening,explain};
})(globalThis);
