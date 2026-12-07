// The live answer array identifies one seat in one round. Notes never enter
// that array or the puzzle passed to scoring, playback, and proof generation.
(function(root){
  const sheets=new WeakMap();
  const get=id=>document.getElementById(id);
  const dirs=[0,1,2,3],names=['上','右','下','左'],glyphs='↑→↓←';
  function newPad(size){
    return {mode:'answer',exclude:0,visible:true,focus:-1,
      current:{masks:Array(size*size).fill(0)},past:[],future:[]};
  }
  function axes(board,size){
    board.querySelector('.pad-axes')?.remove();
    const layer=document.createElement('div');
    layer.className='pad-axes';layer.setAttribute('aria-hidden','true');
    for(let i=0;i<size;i++){
      const at=(i+.5)*100/size+'%';
      const col=document.createElement('span'),row=document.createElement('span');
      col.textContent=String.fromCharCode(65+i);col.style.left=at;col.className='pad-col';
      row.textContent=i+1;row.style.top=at;row.className='pad-row';
      layer.append(col,row);
    }
    board.append(layer);
  }
  function mount({size,dots,answers,editable,refresh}){
    const pad=sheets.get(answers)??newPad(size);
    if(editable)sheets.set(answers,pad);
    const mode=()=>editable?pad.mode:'answer';
    const overlay=get('arrow-cells'),visible=get('scratch-visible');
    const show=()=>mode()!=='answer'||visible.checked;
    const editor=overlay.closest('.draw-editor');
    axes(overlay.parentElement,size);
    axes(get('reference-cells').parentElement,size);
    visible.checked=editable&&pad.visible;
    visible.onchange=()=>{if(editable)pad.visible=visible.checked;render();};
    function change(part){
      const previous=pad.current;
      const key='masks';
      if(JSON.stringify(previous[key])===JSON.stringify(part[key]))return;
      pad.past.push(previous);
      if(pad.past.length>120)pad.past.shift();
      pad.future.length=0;
      pad.current={...previous,...part};render();
    }
    function restore(from,to){
      if(!from.length)return;
      const next=from.pop();
      pad.mode='exclude';
      to.push(pad.current);pad.current=next;render();
    }
    get('scratch-undo').onclick=()=>restore(pad.past,pad.future);
    get('scratch-redo').onclick=()=>restore(pad.future,pad.past);
    get('scratch-clear').onclick=()=>change({masks:Array(size*size).fill(0)});
    const tabs=[...get('pad-tabs').querySelectorAll('[data-pad-mode]')];
    for(const b of tabs)b.onclick=()=>{pad.mode=b.dataset.padMode;render();};
    const exclusions=[...dirs,-1].map(d=>{
      const b=document.createElement('button');
      b.className='quiet';b.type='button';b.dataset.exclude=String(d);
      b.textContent=d<0?'整格擦除':glyphs[d];
      b.setAttribute('aria-label',d<0?'清除一格的排除标记':'排除向'+names[d]);
      b.onclick=()=>{pad.exclude=d;render();};
      return b;
    });
    get('exclude-tools').replaceChildren(...exclusions);
    function handle(i){
      if(mode()==='answer')return false;
      if(mode()==='exclude'){
        pad.focus=i;
        const masks=pad.current.masks.slice();
        masks[i]=pad.exclude<0?0:masks[i]^(1<<pad.exclude);
        change({masks});
      }
      return true;
    }
    function decorate(cell,i){
      const mask=pad.current.masks[i],answer=answers[i];
      cell.classList.remove('pad-conflict','pad-single','pad-noted','pad-center-answer');
      cell.classList.toggle('pad-focus',mode()==='exclude'&&i===pad.focus);
      if(editable)cell.tabIndex=0;
      delete cell.dataset.excluded;
      if(!mask||!show())return;
      cell.dataset.excluded=String(mask);
      const excluded=dirs.filter(d=>mask&(1<<d)),left=dirs.filter(d=>!(mask&(1<<d)));
      const conflict=!left.length||(answer>=0&&!!(mask&(1<<answer)));
      cell.classList.toggle('pad-conflict',conflict);
      cell.setAttribute('aria-label',cell.getAttribute('aria-label')+'，草稿已排除'+excluded.map(d=>names[d]).join('、')+
        (left.length?'，剩余'+left.map(d=>names[d]).join('、'):'，所有方向均已排除'));
      // A formal entry stays prominent. The corner mark points back to notes.
      if(answer>=0&&editable&&mode()!=='exclude'){cell.classList.add('pad-noted');return;}
      if(answer>=0)cell.classList.add('pad-center-answer');
      cell.classList.toggle('pad-single',left.length===1);
      const compass=document.createElement('span');
      compass.className='pad-compass';compass.setAttribute('aria-hidden','true');
      for(const d of dirs){
        const mark=document.createElement('span');
        mark.dataset.glyph=glyphs[d];
        if(mask&(1<<d))mark.className='ruled-out';
        compass.append(mark);
      }
      cell.append(compass);
    }
    function hint(){
      const {masks}=pad.current,marked=masks.filter(Boolean).length;
      const conflicts=masks.filter((m,i)=>m===15||(answers[i]>=0&&!!(m&(1<<answers[i])))).length;
      const hasNotes=marked>0;
      get('scratch-visibility').hidden=mode()!=='answer'||!hasNotes;
      const note=get('scratch-hint');
      let text='';
      if(mode()==='exclude'){
        text=pad.exclude<0?'点格子清除该格的排除标记。':
          '点格排除「'+glyphs[pad.exclude]+'」，再点恢复。划掉的方向已排除，绿色单箭头仍需手动填写。';
        if(pad.focus>=0){
          const i=pad.focus,cell=String.fromCharCode(65+i%size)+(1+Math.floor(i/size));
          const left=dirs.filter(d=>!(masks[i]&(1<<d))).map(d=>glyphs[d]);
          text+=' '+cell+(left.length?' 可选 '+left.join(' '):' 已全部排除')+'。';
        }else text+=' 已标记 '+marked+' 格。';
      }else if(hasNotes&&show())text=editable?'四周的小箭头是草稿。只有填在格子中央的箭头计分。':'四周的小箭头是草稿，中央箭头是已提交的作答或已知箭头。';
      if(show()&&conflicts)text+=' 有 '+conflicts+' 格排除了全部方向或与自己的填写冲突。';
      note.textContent=text;note.hidden=!text;
      note.classList.toggle('has-warning',show()&&!!conflicts);
    }
    function render(){
      const active=mode(),exclude=active==='exclude';
      editor.dataset.pad=active;
      get('pad-tabs').hidden=!editable;
      get('arrow-tools').hidden=!editable||active!=='answer';
      get('exclude-tools').hidden=!exclude;
      get('scratch-history').hidden=active==='answer';
      for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.padMode===active));
      for(const b of exclusions)b.setAttribute('aria-pressed',String(Number(b.dataset.exclude)===pad.exclude));
      get('scratch-undo').disabled=!pad.past.length;
      get('scratch-redo').disabled=!pad.future.length;
      get('scratch-clear').textContent='清空排除';
      get('scratch-clear').disabled=!pad.current.masks.some(Boolean);
      refresh();hint();
    }
    return {handle,decorate,hint,render,dispose(){}};
  }
  root.WaltzScratch={mount};
})(globalThis);
