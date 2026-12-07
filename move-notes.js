// A conditional replay: only previously triggered arrows and public clues
// are fixed. Each alternative is tested by the same rules used on stage.
(function(root){
  const glyph='↑→↓←',dirs=[0,1,2,3];
  const name=([x,y])=>String.fromCharCode(65+x)+(y+1);
  const pad=n=>String(n).padStart(2,'0');
  function offset([x,y]){
    return [x&&`向${x>0?'右':'左'} ${Math.abs(x)} 格`,y&&`向${y>0?'下':'上'} ${Math.abs(y)} 格`].filter(Boolean).join('、')||'没有位移';
  }
  function describe(puzzle,team){
    team=WaltzInference.observed(team);
    const {size,arrows}=puzzle,r=createWaltzRules(size);
    const slot=([x,y])=>x+y*size;
    const fixed=new Map(WaltzInference.givens(puzzle).map(([i])=>[i,'已知格']));
    const notes=[];
    let dots=new Set(puzzle.dots),total=[0,0];
    for(let i=1;i<team.points.length;i++){
      const from=team.points[i-1],to=team.points[i],direction=team.moves[i-1];
      const axis=i%3===0?team.split[i/3-1]:undefined;
      const next=team.points[i+1];
      function nextBlocked(after){
        return next&&r.blocked(after,to,team.moves[i])?`第 ${i+1} 步从 ${name(to)} 到 ${name(next)} 时，公共边有激光`:'';
      }
      function record(split){
        const cells=split?r.splitFeet(to,axis):[to];
        const actual=cells.map(c=>arrows[slot(c)]);
        const trials=split?dirs.flatMap(a=>dirs.map(b=>[a,b])):dirs.map(d=>[d]);
        const rejected=new Map(),possible=[];
        let result;
        for(const choices of trials){
          const trial=arrows.map(()=>-1);
          let reason='';
          cells.forEach((c,k)=>{
            const index=slot(c);
            trial[index]=choices[k];
            if(!reason&&fixed.has(index)&&choices[k]!==arrows[index])
              reason=`${name(c)} 是${fixed.get(index)}，须沿用 ${glyph[arrows[index]]}`;
          });
          const code=choices.map(d=>glyph[d]).join(' ');
          if(!reason){
            const action=split?r.pointSplit({arrows:trial},dots,to,axis,null,true):
              r.land({arrows:trial},dots,from,direction,true);
            if(action.failure)reason=action.failure.reason;
            else if(!split&&axis!==undefined){
              const block=r.splitBlock(action.dots,to,axis);
              if(block)reason=`接着要从 ${name(to)} 向两侧点地，但${block}`;
            }else reason=nextBlocked(action.dots);
            if(!reason&&choices.every((d,k)=>d===actual[k]))result=action.dots;
          }
          if(reason){
            if(!rejected.has(reason))rejected.set(reason,[]);
            rejected.get(reason).push(code);
          }else possible.push(code);
        }
        if(!result)throw new Error(`${pad(team.id)} 号第 ${i} 步无法按标准答案复盘`);
        const delta=actual.reduce(([x,y],d)=>[x+r.deltas[d][0],y+r.deltas[d][1]],[0,0]);
        total=[total[0]+delta[0],total[1]+delta[1]];
        const end=next?`平移后，通往 ${name(next)} 的边畅通。`:'本队推理到这里结束。';
        const intro=split?`从 ${name(to)} 向 ${cells.map(name).join(' 和 ')} 伸腿，途中没有碰到红点或激光。两格同时触发，平移时两腿保持伸展。`:
          `${i===1?"盘外":name(from)} 与 ${name(to)} 的公共边没有激光，可以跨过。落脚后只触发 ${name(to)} 的箭头。`;
        const outcome=split?`平移期间没有扫到中间格、点地格或伸出的腿。两人收回到 ${name(to)}，不再触发该格。${end}`:
          `平移期间没有扫到 ${name(to)} 的舞者。${axis!==undefined?'接下来可以沿指定方向伸腿点地。':end}`;
        notes.push({step:i,split,from,to,cells,actual,intro,outcome,possible,rejected,
          before:[...dots],after:[...result],delta,total});
        for(const c of cells)if(!fixed.has(slot(c)))fixed.set(slot(c),`第 ${i} 步已触发的格子`);
        dots=result;
      }
      record(false);
      if(axis!==undefined)record(true);
    }
    return notes;
  }

  function node(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  const svgNS='http://www.w3.org/2000/svg';
  function svg(tag,attributes){
    const el=document.createElementNS(svgNS,tag);
    for(const [key,value] of Object.entries(attributes))el.setAttribute(key,value);
    return el;
  }
  // Only the board changes between the two panels. Blue marks the landing,
  // orange marks the two toes for the duration of the simultaneous shift.
  function diagram(size,action,after,given){
    const side=size*32,r=createWaltzRules(size);
    const frame=node('figure','mn-figure');
    const caption=after?'平移后':'平移前';
    const board=svg('svg',{viewBox:`-23 -23 ${side+30} ${side+30}`,role:'img','aria-label':caption+'的红点与激光'});
    const line=(x1,y1,x2,y2,stroke,width)=>board.append(svg('line',{x1,y1,x2,y2,stroke,'stroke-width':width}));
    function label(x,y,value,fill='#c3d3e4',font=13){
      const t=svg('text',{x,y,fill,'text-anchor':'middle','dominant-baseline':'central','font-size':font,'font-weight':650});
      t.textContent=value;board.append(t);
    }
    const tile=([x,y],fill)=>board.append(svg('rect',{x:x*32+1,y:y*32+1,width:30,height:30,fill,rx:3}));
    tile(action.to,'#28728b');
    if(action.split)for(const c of action.cells)tile(c,'#995b22');
    for(let i=0;i<=size;i++){
      line(i*32,0,i*32,side,'#486079',1);
      line(0,i*32,side,i*32,'#486079',1);
      if(i<size){label(i*32+16,-12,String.fromCharCode(65+i));label(-12,i*32+16,i+1);}
    }
    const active=new Set([action.to,...action.cells].map(([x,y])=>x+y*size));
    for(const [index,d] of given){
      const x=index%size,y=Math.floor(index/size);
      if(!active.has(index))tile([x,y],'#614d2b');
      label(x*32+16,y*32+16,glyph[d],'#ffdc86',23);
    }
    if(action.split&&!given.has(action.to[0]+action.to[1]*size))
      label(action.to[0]*32+16,action.to[1]*32+16,'中','#fff',15);
    action.cells.forEach(([x,y],i)=>{
      if(!given.has(x+y*size))label(x*32+16,y*32+16,glyph[action.actual[i]],'#fff',23);
    });
    const xy=k=>[(k%r.lattice)*32,Math.floor(k/r.lattice)*32];
    const pattern=r.finalPattern(after?action.after:action.before);
    for(const edge of pattern.lasers){
      const [a,b]=r.laserEnds(edge);line(...xy(a),...xy(b),'#ff576c',2.6);
    }
    for(const point of pattern.dots){
      const [cx,cy]=xy(point);
      board.append(svg('circle',{cx,cy,r:2.45,fill:'#ff6378',stroke:'#ffb5ac','stroke-width':.55}));
    }
    frame.append(node('figcaption','',caption),board);
    return frame;
  }
  function card(size,action,given){
    const {step,split,from,to,cells,actual,intro,outcome,possible,rejected,delta,total}=action;
    const entry=node('details','mn-action');
    const title=split?`双分点地 · ${cells.map(name).join(' 和 ')}`:`合步 · ${step===1?"盘外":name(from)} → ${name(to)}`;
    const summary=node('summary','',`第 ${step} 步　${title}`);
    const answer=cells.map((c,i)=>name(c)+' '+glyph[actual[i]]).join('、');
    summary.append(node('span','mn-answer',answer));
    entry.append(summary);
    const body=node('div','mn-body');
    body.append(node('p','',intro));
    const movement=delta.every(d=>!d)?'两箭头抵消，盘面不动':`整盘${delta.every(Boolean)?'同时':''}${offset(delta)}`;
    const net=total.every(d=>!d)?'盘面与初始位置相同':`相对初始盘面，累计${offset(total)}`;
    body.append(node('p','mn-result',`按标准答案 ${answer}，${movement}。${net}。`));
    const diagrams=node('div','mn-diagrams');
    if(size>8)diagrams.classList.add('mn-large');
    diagrams.append(diagram(size,action,false,given),diagram(size,action,true,given));
    body.append(diagrams,node('p','',outcome));
    const options=node('div','mn-options');
    if(split)options.append(node('p','mn-subtle',`每组箭头依次对应 ${cells.map(name).join('、')}，两箭头同时生效。`));
    const groups=node('dl','mn-groups');
    function group(label,values,reason,valid){
      const row=node('div',valid?'mn-valid':'mn-invalid');
      const dt=node('dt','',label);
      for(const v of values)dt.append(node('span','mn-token',v));
      row.append(dt,node('dd','',reason));groups.append(row);
    }
    for(const [reason,values] of rejected)group('排除',values,reason+'。',false);
    group('保留',possible,possible.length>1?'这些选择都能通过本次检查，还需结合其他舞步。':'在上述条件下只剩这一种选择。',true);
    options.append(groups);body.append(options);entry.append(body);
    return entry;
  }
  function mount(container,puzzle){
    const root=node('section','mn-root'),given=new Map(WaltzInference.givens(puzzle));
    root.append(node('p','mn-intro','这里只复盘每队前 5 步，完整舞步请看答案演示。每队都从初始激光出发，越界的红点从另一侧回到盘面。'));
    root.append(node('p','mn-subtle',(given.size?'金色箭头由题目给出，始终固定。':'')+'每一步沿用本队此前触发过的标准箭头，只检查当前动作是否安全、接下来能否跨格或伸腿。保留的方向仍需结合全盘核对。'));
    const controls=node('div','mn-controls'),label=node('label','','选择舞队 ');
    const select=node('select','mn-team');
    for(const team of puzzle.dancers)select.add(new Option(pad(team.id)+' 号 · 前 '+Math.min(WaltzInference.proofSteps,team.moves.length)+' 步 / 共 '+team.moves.length+' 步',String(team.id)));
    label.append(select);
    const toggle=node('button','quiet','全部展开');toggle.type='button';
    controls.append(label,toggle);
    const route=node('p','mn-route'),list=node('div','mn-list');
    root.append(controls,route,list);
    function setToggle(){
      toggle.textContent=list.querySelector('.mn-action:not([open])')?'全部展开':'全部收起';
    }
    function render(){
      const team=WaltzInference.observed(puzzle.dancers.find(t=>String(t.id)===select.value));
      route.textContent='盘外 → '+team.points.slice(1).map(name).join(' → ')+'。蓝格为落脚位置，橙格为点地位置。';
      const cards=describe(puzzle,team).map(action=>card(puzzle.size,action,given));
      list.replaceChildren(...cards);
      if(cards.length)cards[0].open=true;
      setToggle();
    }
    select.addEventListener('change',render);
    list.addEventListener('toggle',setToggle,true);
    toggle.addEventListener('click',()=>{
      const open=!!list.querySelector('.mn-action:not([open])');
      for(const card of list.children)card.open=open;
      setToggle();
    });
    render();container.replaceChildren(root);
  }
  root.WaltzMoveNotes={mount,describe};
})(globalThis);
