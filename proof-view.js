(function(root){
  const get=id=>document.getElementById(id),glyph='↑→↓←',pad=n=>String(n).padStart(2,'0');
  function el(tag,cls,text){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!==undefined)n.textContent=text;
    return n;
  }
  // A fresh sheet starts at the opening, even if another team has read ahead.
  const positions=new WeakMap(),cache=new WeakMap();
  const point=([x,y])=>String.fromCharCode(65+x)+(y+1);
  const arrows=ds=>ds.map(d=>glyph[d]).join(' ');
  const line=(n,value,cls='')=>n.append(el('p',cls,value));
  function board(canvas,puzzle,known,highlight){
    const {size:n,dots}=puzzle,given=new Map(WaltzInference.givens(puzzle));
    const ctx=canvas.getContext('2d'),side=760,unit=660/n,start=64;
    canvas.width=canvas.height=side;
    ctx.fillStyle='#0d1928';ctx.fillRect(0,0,side,side);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const label=(s,x,y,color,px)=>{ctx.fillStyle=color;ctx.font='bold '+px+'px system-ui';ctx.fillText(s,x,y);};
    for(let i=0;i<n;i++){
      label(String.fromCharCode(65+i),start+(i+.5)*unit,31,'#b2c6db',24);
      label(i+1,28,start+(i+.5)*unit,'#b2c6db',24);
    }
    for(let i=0;i<n*n;i++){
      const x=start+i%n*unit,y=start+Math.floor(i/n)*unit,hot=highlight.has(i);
      ctx.fillStyle=given.has(i)?'#614d2b':hot?'#175d63':known.has(i)?'#233b50':'#142235';
      ctx.fillRect(x,y,unit,unit);
      ctx.strokeStyle='#486079';ctx.lineWidth=1.5;ctx.strokeRect(x,y,unit,unit);
      if(known.has(i))label(glyph[known.get(i)],x+unit/2,y+unit*.47,
        given.has(i)?'#ffdc86':hot?'#8affdb':'#c1d4e5',unit*.6);
    }
    const red=new Set(dots);
    for(const dot of dots){
      const col=dot%(n+1),x=start+col*unit,y=start+Math.floor(dot/(n+1))*unit;
      ctx.strokeStyle='#ff6473';ctx.lineWidth=4;
      ctx.beginPath();
      if(col<n&&red.has(dot+1)){ctx.moveTo(x,y);ctx.lineTo(x+unit,y);}
      if(red.has(dot+n+1)){ctx.moveTo(x,y);ctx.lineTo(x,y+unit);}
      ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fillStyle='#ff6473';ctx.fill();
    }
  }
  function open(puzzle,runEngine,{sheet,seat,editable,drawing}){
    const saved=positions.get(sheet)??{index:0,expanded:false,tab:'logic'};
    const {size,dots,dancers}=puzzle,givens=WaltzInference.givens(puzzle);
    const input={size,dots,dancers:dancers.map(WaltzInference.observed),givens,pair:puzzle.early?.pair??[],steps:puzzle.early?.steps};
    const cell=i=>point([i%size,Math.floor(i/size)]);
    const values=list=>list.map(([i,d])=>cell(i)+' '+glyph[d]).join('、');
    const team=id=>input.dancers.find(t=>t.id===id);
    const at=s=>pad(s.team)+' 号第 '+s.step+' 步';
    const modal=get('proof-dialog'),logic=get('proof-logic'),moves=get('proof-replay');
    modal.querySelector('.pv-key span').hidden=!givens.length;
    const nav=get('proof-navigation'),list=get('proof-list'),select=get('proof-index');
    const all=get('proof-all'),prev=get('proof-prev'),next=get('proof-next');
    let rows=[],index=saved.index,expanded=saved.expanded,started=false,closed=false;
    const answerPane=get('proof-sheet'),write=get('proof-write');
    const editor=editable?document.querySelector('#draw-dialog .draw-editor'):null;
    const home=editor?.parentNode;
    let tab=saved.tab;
    const tasks=new Set();
    function stop(){
      tasks.forEach(t=>t.cancel());tasks.clear();
      if(!rows.length)started=false;
    }
    async function compute(args){
      const t=runEngine('explain',args);tasks.add(t);
      try{return await t.promise;}finally{tasks.delete(t);}
    }
    function first(body,start){
      if(givens.length>6){
        const publicList=el('details','pv-more');
        publicList.append(el('summary','',`查看题目给出的 ${givens.length} 个箭头`));
        line(publicList,values(givens)+'。');body.append(publicList);
      }else if(givens.length)line(body,'题目已给出 '+values(givens)+'。');
      if(!start.tables?.length)return;
      line(body,'每队都从同一初始激光盘面出发。这里只看下面各队的前两步。');
      for(const table of start.tables){
        const t=team(table.id);
        body.append(el('h4','',pad(t.id)+' 号　'+['盘外',...t.points.slice(1,3).map(point)].join(' → ')));
        for(const test of table.tests){
          const row=el('div','pv-option '+(test.ok.length?'pv-possible':''));
          const label=cell(table.a)+' '+glyph[test.first]+(givens.some(([i])=>i===table.a)?'（已知）':'');
          const next=cell(table.b)+(givens.some(([i])=>i===table.b)?' 已知为 ':' 可取 ');
          row.append(el('strong','',label+(test.ok.length?' 时，'+next+arrows(test.ok):' 被排除')));
          const reasons=new Set(test.fail.map(f=>'第 '+f.step+' 步，'+f.reason));
          for(const reason of reasons)line(row,reason+'。','pv-note');
          if(!reasons.size)line(row,'这些方向都能完成前两步。','pv-note');
          body.append(row);
        }
      }
      for(const [c,d] of start.accepted){
        const sets=start.tables.map(t=>{
          const choices=[...new Set(t.rows.flatMap(r=>r.filter(([i])=>i===c).map(([,v])=>v)))];
          return choices.length?pad(t.id)+' 号允许 '+arrows(choices.sort()):null;
        }).filter(Boolean);
        line(body,'看 '+cell(c)+' 格，'+sets.join('，')+'。同一格在各队中必须取相同方向，合并后只剩 '+glyph[d]+'。','pv-result');
      }
      if(!start.accepted.length)line(body,'仅凭这几队的前两步，暂时无法确定新的箭头。');
      const details=el('details','pv-more');
      details.append(el('summary','',`查看合并后仍可行的 ${start.matches.length} 种组合`));
      for(const match of start.matches)line(details,values(match)||'这几步只触发了题目给出的箭头。');
      body.append(details);
    }
    const prefixLabel=scope=>scope.pair.map(pad).join('、')+' 号前'+['','','两','三','四','五'][scope.steps]+'步';
    function localLead(body,node,known){
      const {steps}=node.scope,target=cell(node.accepted[0][0]);
      const rules=createWaltzRules(size),deps=new Set();
      line(body,'只看 '+prefixLabel(node.scope)+'，逐队检查 '+target+' 的方向。每队都从初始激光开始。');
      for(const source of node.sources){
        const t=team(source.id),walk=t.points.slice(0,steps+1);
        const row=el('div','pv-option pv-possible');
        row.append(el('strong','',pad(t.id)+' 号　'+['盘外',...walk.slice(1).map(point)].join(' → ')));
        for(let i=1;i<=steps;i++){
          const cells=[walk[i]];
          if(i%3===0){
            const feet=rules.splitFeet(walk[i],t.split[i/3-1]);
            cells.push(...feet);
            line(row,'第 '+i+' 步先落在 '+point(walk[i])+'，再同时点地 '+feet.map(point).join(' 和 ')+'。激光移完后收腿。','pv-note');
          }
          for(const [x,y] of cells)if(known.has(y*size+x))deps.add(y*size+x);
        }
        const claim=source.choices.length?target+' 可取 '+arrows(source.choices):'这队通过其他格子限制方向';
        line(row,'单看这队，有 '+source.count+' 种安全的箭头组合。'+claim+'。');
        body.append(row);
      }
      if(deps.size)line(body,'沿用已经确定的 '+values([...deps].map(c=>[c,known.get(c)]))+'。');
      if(node.sources.length>1)line(body,'不同舞队触发同一格时，箭头必须一致。只保留所有舞队都能安全完成的组合。');
      line(body,'下面逐个检查 '+target+' 的其他方向。展开假设可以追到具体发生碰撞的舞步。');
    }
    function lead(body,node,known){
      if(node.local){localLead(body,node,known);return;}
      const t=team(node.team),step=node.step;
      const walk=['盘外',...t.points.slice(1,step+1).map(point)].join(' → ');
      line(body,at(node)+'　'+walk,'pv-route');
      const rules=createWaltzRules(size),deps=new Set();
      for(let i=1;i<=step;i++){
        const p=t.points[i],coords=[p];
        if(i%3===0)coords.push(...rules.splitFeet(p,t.split[i/3-1]));
        for(const [x,y] of coords)if(known.has(y*size+x))deps.add(y*size+x);
      }
      if(deps.size)line(body,'本次检查沿用 '+values([...deps].map(c=>[c,known.get(c)]))+'。');
      if(step%3===0){
        const feet=rules.splitFeet(t.points[step],t.split[step/3-1]);
        line(body,'先触发 '+point(t.points[step])+'，再同时点地 '+feet.map(point).join('、')+'。激光移完后收腿。');
      }
      if(node.direct)line(body,'逐个尝试四个方向。每队只推到第一个还不知道方向的格子，已经发生的碰撞足以排除对应方向。');
      else if(node.shift){
        const offset=node.shift.map(d=>d>(size+1)/2?d-size-1:d);
        const shifts=[offset[0]&&('向'+(offset[0]>0?'右':'左')+Math.abs(offset[0])+' 格'),offset[1]&&('向'+(offset[1]>0?'下':'上')+Math.abs(offset[1])+' 格')].filter(Boolean);
        line(body,'落脚前，激光'+(shifts.length?'相对初始位置'+shifts.join('、'):'与初始盘面重合')+'。按实际舞步检查每种方向，若中途已违规，后面的方向无需再试。');
      }
    }
    // Reproduce the actual collision using only the assumptions on this branch.
    function collisionSteps(row,r,known){
      const more=el('details','pv-replay');
      more.append(el('summary','','逐步核对这次冲突'));
      more.ontoggle=()=>{
        if(!more.open||more.children.length>1)return;
        const rules=createWaltzRules(size),t=team(r.team),map=new Map([...known,...r.values]);
        const trial=Array.from({length:size*size},(_,i)=>map.get(i)??-1);
        const trace=rules.submissionTrace({dots,arrows:trial},t);
        const seq=el('ol','pv-sequence');
        for(const {land,split} of trace.steps){
          for(const action of [land,split].filter(Boolean)){
            const i=action.step,p=t.points[i],tap=action.kind==='split';
            const feet=tap?rules.splitFeet(p,t.split[i/3-1]):[p];
            const path=tap?'在 '+feet.map(point).join('、')+' 点地':(i===1?"盘外":point(t.points[i-1]))+' → '+point(p);
            const used=feet.map(([x,y])=>[x+y*size,trial[x+y*size]]);
            const move=action.motions.length?'，触发 '+values(used):'';
            const end=action.failure?'。'+action.failure.reason:tap?'，安全后收腿。':'，安全。';
            seq.append(el('li','',path+move+end));
          }
        }
        more.append(seq);
      };
      row.append(more);
    }
    function exclude(body,node,known){
      const groups=new Map();
      for(const r of node.rejected){
        if(!r.reason)continue;
        const reason=at(r)+(r.kind==='split'?'点地':'')+'，'+r.reason;
        if(!groups.has(reason))groups.set(reason,[]);
        groups.get(reason).push(r);
      }
      for(const [why,choices] of groups){
        const row=el('div','pv-option');
        row.append(el('strong','','排除 '+choices.map(r=>values(r.values)).join(' 或 ')));
        line(row,why+'。');
        if(choices.length>1)line(row,'以下用第一组方向演示相同的冲突。','pv-note');
        collisionSteps(row,choices[0],known);body.append(row);
      }
      for(const r of node.rejected.filter(r=>!r.reason)){
        const sub=el('details','pv-more pv-branch');
        let reason='沿 '+at(r)+' 继续检查，所有组合均冲突';
        if(r.impossible)reason=r.impossible.map(pad).join('、')+' 号无法安全完成这些舞步';
        else if(r.clash)reason=cell(r.clash.cell)+' 的方向冲突。'+r.clash.choices.map(s=>pad(s.id)+' 号只允许 '+arrows(s.dirs)).join('，');
        else if(node.scope)reason='各队允许的方向组合无法同时成立';
        sub.append(el('summary','','排除 '+values(r.values)+'　'+reason));
        const inner=el('div','pv-inside');
        sub.append(inner);body.append(sub);
        sub.ontoggle=async()=>{
          if(!sub.open||inner.dataset.done)return;
          inner.dataset.done='1';inner.textContent='正在核对后续舞步…';
          const assumed=new Map([...known,...r.values]);
          try{
            const child=await compute({...input,assumptions:[...assumed],scope:node.scope});
            if(!child){delete inner.dataset.done;sub.open=false;return;}
            inner.replaceChildren();
            line(inner,'暂时假设 '+values(r.values)+'。','pv-assume');
            if(child.reason)line(inner,at(child)+'，'+child.reason+'。');
            else{
              lead(inner,child,assumed);
              exclude(inner,child,assumed);
              line(inner,'这里没有能继续完成舞步的方向，因此上面的假设不成立。');
            }
          }catch(e){delete inner.dataset.done;inner.textContent='未能展开，请收起后重试。';console.error(e);}
        };
      }
    }
    function paint(){
      if(!rows.length)return;
      const item=rows[index],known=new Map([...item.before,...item.node.accepted]);
      board(get('proof-map'),puzzle,known,new Set(item.node.accepted.map(([c])=>c)));
      get('proof-tally').textContent='已确定 '+known.size+' / '+size*size+' 格'+(givens.length?'（含 '+givens.length+' 格已知）':'');
      get('proof-map').setAttribute('aria-label',values([...known]));
      select.value=String(index);prev.disabled=!index;next.disabled=index===rows.length-1;
      all.textContent=expanded?'逐步查看':'展开全部步骤';
      rows.forEach((row,i)=>{
        row.el.classList.toggle('pv-active',i===index);
        row.el.querySelector('summary').setAttribute('aria-current',i===index?'step':'false');
        row.el.open=expanded||i===index;
      });
    }
    function go(i,scroll=true){
      index=Math.min(rows.length-1,Math.max(0,i));paint();
      if(scroll&&rows[index])list.scrollTop=rows[index].el.offsetTop-list.offsetTop;
    }
    // Keep each conditional deduction local to its own branch. The main
    // board advances only when the other three directions have been ruled out.
    function branch(body,c,d,tree,prior){
      const trial=new Map(prior).set(c,d),assume='假设 '+values([[c,d]]);
      if(tree.team!==undefined){
        const arrows=Array.from({length:size*size},(_,i)=>trial.get(i)??-1);
        const hit=createWaltzRules(size).submissionTrace({dots,arrows},team(tree.team)).failure;
        if(!hit||hit.step!==tree.step||!['blocked','sweep'].includes(hit.type))throw Error('冲突复核失败');
        const row=el('div','pv-branch');
        line(row,assume+'，'+at(tree)+'。'+hit.reason);
        collisionSteps(row,{...tree,values:[]},trial);body.append(row);
        return;
      }
      const box=el('details','pv-branch');
      box.append(el('summary','',assume+'，展开下一层排除过程'));
      box.ontoggle=()=>{
        if(!box.open||box.children.length>1)return;
        function explain(t){
          if(t.chain){
            for(const s of t.chain){
              line(box,'在上述假设下，先判断 '+cell(s.cell)+'。');
              for(const r of s.rejected)branch(box,s.cell,r.dir,r.tree,trial);
              trial.set(s.cell,s.dir);
              line(box,'仅在这个分支中可确定 '+values([[s.cell,s.dir]])+'。','pv-result');
            }
            explain(t.end);
          }else if(t.branches){
            line(box,'逐一尝试 '+cell(t.cell)+' 的四个方向。');
            t.branches.forEach((sub,d)=>branch(box,t.cell,d,sub,trial));
            line(box,cell(t.cell)+' 四个方向均不成立。');
          }else{
            const arrows=Array.from({length:size*size},(_,i)=>trial.get(i)??-1);
            const hit=createWaltzRules(size).submissionTrace({dots,arrows},team(t.team)).failure;
            line(box,at(t)+'。'+hit.reason);
            collisionSteps(box,{...t,values:[]},new Map(trial));
          }
        }
        explain(tree);line(box,'排除 '+values([[c,d]])+'。');
      };
      body.append(box);
    }
    function populate(data){
      let known=new Map(givens);
      rows=[];list.replaceChildren();select.replaceChildren();
      const graded=!!puzzle.grade,counts=[0,0,0,0];
      const info=get('proof-grade');
      const usage=get('proof-usage');
      usage.hidden=!graded;usage.open=false;
      if(graded){
        const last=WaltzDifficulty.lastUsed(data);
        usage.querySelector('ul').replaceChildren(...dancers.map(t=>{
          const k=last.get(t.id)??0,n=t.moves.length;
          const note=!k?'本次未引用':k===n?'用到第 '+n+' 步':'用到第 '+k+' 步，后 '+(n-k)+' 步未引用';
          return el('li','',pad(t.id)+' 号 · 共 '+n+' 步 · '+note);
        }));
      }
      info.hidden=!graded;
      info.textContent=graded?WaltzDifficulty.summary(data)+'。层数按同时假设的格子数计算。分支内暂定的箭头仅在该分支有效。':'';
      const steps=graded?data.path.map(s=>({...s,accepted:[[s.cell,s.dir]]})):data.start.accepted.length?[data.start,...data.path]:data.path;
      if(!steps.length){
        board(get('proof-map'),puzzle,known,new Set());
        get('proof-map').setAttribute('aria-label',values([...known]));
        get('proof-tally').textContent='全部 '+known.size+' 格均已给出';
        nav.hidden=true;
        list.textContent='本题已公开全盘方向，无需继续推理。';
        return;
      }
      // A split may fix several arrows together. Keep its original proof and
      // assumptions, but advance the visible board by one cell at a time.
      const cards=[];
      let prior=known;
      for(const step of steps){
        for(const accepted of step.accepted)cards.push({step,accepted,prior});
        prior=new Map([...prior,...step.accepted]);
      }
      cards.forEach(({step,accepted,prior},i)=>{
        const node={...step,accepted:[accepted]};
        const card=el('details','pv-card'),body=el('div','pv-body');
        const text=(i+1)+'　'+values(node.accepted);
        const openingLabel=step.openingRound===1?'开局直推 · ':step.openingRound?'前两步接推 · ':'';
        const depth=graded?openingLabel+['','单层','双层','三层'][step.depth]+' · 第 '+(++counts[step.depth])+' 次':'';
        const label=graded?depth:openingLabel?openingLabel+'前两步':node.local?prefixLabel(node.scope):step===data.start?input.pair.map(pad).join('、')+' 号前两步':at(node);
        const summary=el('summary');
        summary.append(el('strong','',text),el('span','',label));
        summary.onclick=e=>{
          e.preventDefault();go(i,!expanded);
          if(!expanded&&matchMedia('(max-width:720px)').matches)summary.scrollIntoView({block:'start'});
        };
        card.append(summary,body);list.append(card);
        rows.push({node,before:known,el:card});
        select.add(new Option(graded?text+' · '+depth:openingLabel?text+' · '+label:text,String(i)));
        if(graded){
          if(step.openingRound){
            const e=WaltzDifficulty.evidence(step);
            line(body,(step.openingRound===1?'只用初始盘面和公开箭头，':'沿用前面已推出的箭头，')+
              '观察 '+e.pair.map(pad).join('、')+' 号舞队的'+(e.steps===1?'第 1 步':'前 2 步')+'，就能确定 '+cell(step.cell)+'。');
          }else line(body,'结合已确定的箭头，逐一排除 '+cell(step.cell)+' 的其他方向。');
          if(step.parents?.length)line(body,"这一步用到 "+values(step.parents.map(c=>[c,prior.get(c)]))+"。","pv-note");
          for(const r of step.rejected)branch(body,step.cell,r.dir,r.tree,prior);
          line(body,'只剩 '+values(node.accepted)+'，可以填入盘面。','pv-result');
          known=new Map([...known,...node.accepted]);
          return;
        }
        if(step===data.start)first(body,node);
        else if(!i)first(body,data.start);
        if(step!==data.start||node.local){
          if(step.accepted.length>1)line(body,'这次点地同时约束多个格子。下面核对同一组方向组合，先看 '+cell(accepted[0])+'。');
          if(node.openingRound)line(body,node.openingRound===1?"只用初始盘面、公开箭头和前两步，就能直接确定这一格。":"沿用已推出的箭头，继续检查前两步。");
          else lead(body,node,prior);
          exclude(body,node,prior);
          line(body,'其余可能均被排除，可以确定 '+values(node.accepted)+'。','pv-result');
        }
        known=new Map([...known,...node.accepted]);
      });
      if(!puzzle.arrows.every((d,i)=>known.get(i)===d))throw new Error('推导与独立校验不一致');
      nav.hidden=false;go(index);
    }
    async function show(which){
      tab=which;
      modal.classList.remove('pv-writing');
      write.setAttribute('aria-pressed','false');
      const replay=tab==='moves';
      get('proof-by-cell').setAttribute('aria-pressed',String(!replay));
      get('proof-by-team').setAttribute('aria-pressed',String(replay));
      logic.hidden=replay;moves.hidden=!replay;
      modal.scrollTop=0;
      if(replay||started)return;
      started=true;nav.hidden=true;list.textContent='正在逐格核对方向…';
      try{
        const answer=puzzle.grade??cache.get(puzzle)??await compute(input);
        if(answer&&!closed&&modal.open){
          populate(answer);
          cache.set(puzzle,answer);
        }
      }catch(e){
        if(closed)return;
        started=false;rows=[];nav.hidden=true;
        list.textContent='未能生成完整推理，请关闭后重试。';console.error(e);
      }
    }
    get('proof-map').getContext('2d').clearRect(0,0,760,760);
    get('proof-usage').hidden=true;get('proof-grade').hidden=true;get('proof-tally').textContent='';list.replaceChildren();
    WaltzMoveNotes.mount(moves,puzzle);
    const replayTeam=moves.querySelector('.mn-team');
    if(saved.team){
      replayTeam.value=saved.team;
      replayTeam.dispatchEvent(new Event('change'));
    }
    get('proof-by-cell').onclick=()=>show('logic');
    get('proof-by-team').onclick=()=>show('moves');
    prev.onclick=()=>go(index-1);next.onclick=()=>go(index+1);
    select.onchange=()=>go(Number(select.value));
    all.onclick=()=>{expanded=!expanded;go(index);};
    modal.classList.toggle('pv-editable',editable);
    answerPane.hidden=!editable;
    modal.querySelector('form button').textContent=drawing?'返回答卷':'关闭';
    if(editor){
      // Move the existing controls so the selected tool, handlers and draft
      // remain identical when returning to the drawing dialog.
      get('proof-sheet-title').textContent='第 '+(seat+1)+' 队作答';
      answerPane.style.setProperty('--board-size',size);
      answerPane.append(editor);
    }
    write.onclick=()=>{
      modal.classList.add('pv-writing');
      write.setAttribute('aria-pressed','true');
      get('proof-by-cell').setAttribute('aria-pressed','false');
      get('proof-by-team').setAttribute('aria-pressed','false');
      modal.scrollTop=0;
    };
    const compact=matchMedia('(max-width:1000px)');
    const resize=()=>{if(!compact.matches&&modal.classList.contains('pv-writing'))show(tab);};
    compact.addEventListener('change',resize);
    modal.onclose=()=>{
      compact.removeEventListener('change',resize);
      closed=true;
      positions.set(sheet,{index,expanded,tab,team:replayTeam.value});
      stop();
      if(editor)home.append(editor);
      answerPane.hidden=true;
      modal.classList.remove('pv-editable','pv-writing');
      moves.replaceChildren();list.replaceChildren();rows=[];
    };
    modal.showModal();show(tab);
  }
  root.WaltzProofView={open};
})(globalThis);
