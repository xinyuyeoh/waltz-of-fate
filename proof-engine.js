// The proof input deliberately contains no hidden arrows. The opening uses
// just two landings per cited team. Later deductions use the full observations.
(function(root){
  const dirs=[0,1,2,3];
  function opening({size,dots,dancers,centerDir,pair}){
    const rules=createWaltzRules(size),center=WaltzInference.centerIndex(size);
    const board={dots,arrows:Array(size*size).fill(-1)};
    board.arrows[center]=centerDir;
    const slot=([x,y])=>x+size*y;
    const tables=pair.map(id=>{
      const t=dancers.find(v=>v.id===id);
      const team={id,points:t.points.slice(0,3),moves:t.moves.slice(0,2),split:[]};
      const [a,b]=team.points.slice(1).map(slot);
      const rows=[],tests=[];
      for(const first of a===center?[centerDir]:dirs){
        board.arrows[a]=first;
        const ok=[],fail=[];
        for(const second of b===center?[centerDir]:dirs){
          board.arrows[b]=second;
          const hit=rules.submissionTrace(board,team).failure;
          if(hit)fail.push({dir:second,reason:hit.reason,step:hit.step});
          else {ok.push(second);rows.push([[a,first],[b,second]]);}
        }
        if(b!==center)board.arrows[b]=-1;
        tests.push({first,ok,fail});
      }
      if(a!==center)board.arrows[a]=-1;
      return {id,a,b,rows,tests};
    });
    // A common arrow must agree in every occurrence, including when it is
    // the second landing of one team and the first landing of another.
    let matches=[new Map([[center,centerDir]])];
    for(const {rows} of tables){
      const next=[];
      for(const known of matches)for(const row of rows){
        if(row.every(([c,d])=>!known.has(c)||known.get(c)===d))next.push(new Map([...known,...row]));
      }
      matches=next;
    }
    if(!matches.length)throw new Error('开局舞步互相矛盾');
    const accepted=[...matches[0]].filter(([c,d])=>c!==center&&matches.every(m=>m.get(c)===d));
    return {tables,accepted,matches:matches.map(m=>[...m].filter(([c])=>c!==center))};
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
    const {size,dots,dancers,centerDir,assumptions}=input;
    const solve=known=>{
      const proof={known,path:[],root:null};
      const check=WaltzInference.validate(size,dancers.map(t=>t.points),dots,Infinity,
        dancers.map(t=>t.split),centerDir,proof);
      return {proof,check};
    };
    if(assumptions){
      const {proof,check}=solve(assumptions);
      if(!proof.root||check.arrows||check.code==='timeout')throw new Error('无法验证这组假设的矛盾');
      return proof.root;
    }
    const start=opening(input),path=[];
    const known=new Map([[WaltzInference.centerIndex(size),centerDir],...start.accepted]);
    // Reuse the rest of a certified path until a simpler deduction changes
    // the order. On large boards keep the original proof to bound repeat work.
    let remaining=[],answer;
    while(known.size<size*size){
      let step=size<=6?direct(input,known):null;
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
  root.WaltzProof={explain};
})(globalThis);
