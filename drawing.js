(function(root){
  const get=id=>document.getElementById(id);
  const glyphs=['↑','→','↓','←'];
  const names=['上','右','下','左'];
  const dialog=get('draw-dialog');
  const status=get('draw-description');
  const tools=get('arrow-tools');
  const done=get('draw-save');
  const selectedTools=new WeakMap();
  let pad;

  function make(tag,className,text){
    const node=document.createElement(tag);
    node.className=className;
    if(text)node.textContent=text;
    return node;
  }
  function place(node,slot,N,lattice){
    node.style.left=`${(slot%lattice)/N*100}%`;
    node.style.top=`${Math.floor(slot/lattice)/N*100}%`;
    return node;
  }
  function prepare(puzzle,answers,{title='画箭头',editable=false,result=null,onVerify=null}={}){
    pad?.dispose();pad=null;
    const {N,lattice,laserEnds,finalPattern}=createWaltzRules(puzzle.size);
    const givens=new Map(root.WaltzInference.givens(puzzle));
    const clueLabel=i=>`已知箭头，向${names[givens.get(i)]}，固定不可修改`;
    dialog.style.setProperty('--board-size',N);
    get('draw-title').textContent=title;
    dialog.dataset.editing='true';
    tools.hidden=!editable;
    done.hidden=!editable;
    const verify=get('draw-verify');
    verify.hidden=!onVerify;
    verify.onclick=onVerify?()=>{dialog.close();onVerify();}:null;
    let tool=selectedTools.get(answers)??0;
    const pattern=finalPattern(puzzle.dots);
    get('reference-cells').replaceChildren(...Array.from({length:N*N},(_,i)=>
      givens.has(i)?make('span','draw-cell given',glyphs[givens.get(i)]):make('span','draw-cell')));
    get('reference-points').replaceChildren(...pattern.dots.map(dot=>place(make('span','draw-point marked'),dot,N,lattice)));
    get('reference-beams').replaceChildren(...pattern.lasers.map(edge=>{
      const [a,b]=laserEnds(edge);
      return place(make('span',`draw-beam ${b===a+1?'horizontal':'vertical'}`),a,N,lattice);
    }));
    const buttons=Array.from({length:N*N},(_,i)=>{
      const cell=make(editable?'button':'span','draw-cell arrow-cell');
      if(editable)cell.type='button';
      if(givens.has(i)){
        cell.classList.add('given');
        cell.title=clueLabel(i);
        if(editable)cell.disabled=true;
      }else if(editable){
        cell.addEventListener('click',()=>{
          if(pad.handle(i))return;
          answers[i]=tool;
          updateCell(cell,i);
          updateStatus();pad.hint();
        });
      }
      updateCell(cell,i);
      return cell;
    });
    get('arrow-cells').replaceChildren(...buttons);
    function updateCell(cell,i){
      const value=givens.get(i)??answers[i];
      cell.textContent=glyphs[value]??'';
      cell.classList.toggle('has-arrow',value>=0);
      cell.classList.toggle('wrong',Boolean(result)&&value!==result[i]);
      cell.setAttribute('aria-label',`第 ${Math.floor(i/N)+1} 行，第 ${i%N+1} 列，${givens.has(i)?clueLabel(i):names[value]??'空白'}`);
      pad?.decorate(cell,i);
    }
    function updateStatus(){
      const count=answers.filter((value,i)=>!givens.has(i)&&value>=0).length;
      const guide=editable?`草稿不计分。已填 ${count} / ${N*N-givens.size} 格。`:
        result?'红框标出不同的箭头。点「按我的箭头演示」查看舞者在哪一步遇到问题。':onVerify?'已提交。点「按我的箭头演示」查看舞步和激光变化。':'箭头表示这个格子触发的整盘激光平移方向。';
      status.textContent=(givens.size?`金色的 ${givens.size} 格已给出，无需填写。`:'本题没有已知箭头。')+guide;
    }
    function selectTool(){
      for(const button of tools.children)button.setAttribute('aria-pressed',String(Number(button.dataset.arrow)===tool));
    }
    tools.replaceChildren(...[0,1,2,3,-1].map(value=>{
      const button=make('button','quiet',glyphs[value]??'擦除');
      button.type='button';
      button.dataset.arrow=String(value);
      button.setAttribute('aria-label',names[value]??'擦除箭头');
      button.addEventListener('click',()=>{tool=value;selectedTools.set(answers,value);selectTool();});
      return button;
    }));
    selectTool();
    pad=root.WaltzScratch.mount({size:N,dots:puzzle.dots,answers,editable,refresh:()=>buttons.forEach(updateCell)});
    pad.render();updateStatus();
  }
  function open(...args){
    prepare(...args);
    dialog.showModal();
  }
  done.addEventListener('click',()=>dialog.close());
  root.WaltzDrawing={open,prepare};
})(globalThis);
