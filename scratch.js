// The live answer array identifies one seat in one round. Notes never enter
// that array or the puzzle passed to scoring, playback, and proof generation.
(function(root){
  const sheets=new WeakMap();
  const get=id=>document.getElementById(id);
  const dirs=[0,1,2,3],names=['上','右','下','左'],glyphs='↑→↓←';
  const empty=()=>({dots:[],edges:[]});
  function newPad(size){
    return {mode:'answer',exclude:0,laser:'line',visible:true,focus:-1,
      current:{masks:Array(size*size).fill(0),lasers:empty()},past:[],future:[]};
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
    const overlay=get('scratch-lasers'),visible=get('scratch-visible');
    const show=()=>mode()!=='answer'||visible.checked;
    const editor=overlay.closest('.draw-editor');
    const layer=root.WaltzScratchLasers.mount(overlay,size,lasers=>change({lasers}));
    axes(overlay.parentElement,size);
    axes(get('reference-cells').parentElement,size);
    visible.checked=editable&&pad.visible;
    visible.onchange=()=>{if(editable)pad.visible=visible.checked;render();};
    function change(part){
      const previous=pad.current;
      const key=part.masks?'masks':'lasers';
      if(JSON.stringify(previous[key])===JSON.stringify(part[key]))return;
      pad.past.push(previous);
      if(pad.past.length>120)pad.past.shift();
      pad.future.length=0;
      pad.current={...previous,...part};render();
    }
    function restore(from,to){
      if(!from.length)return;
      const next=from.pop();
      pad.mode=next.masks===pad.current.masks?'laser':'exclude';
      to.push(pad.current);pad.current=next;render();
    }
    get('scratch-undo').onclick=()=>restore(pad.past,pad.future);
    get('scratch-redo').onclick=()=>restore(pad.future,pad.past);
    get('scratch-clear').onclick=()=>change(mode()==='exclude'?{masks:Array(size*size).fill(0)}:{lasers:empty()});
    get('scratch-copy').onclick=()=>change({lasers:root.WaltzScratchLasers.fromDots(dots,size)});
    const tabs=[...get('pad-tabs').querySelectorAll('[data-pad-mode]')];
    const pens=[...get('laser-tools').querySelectorAll('[data-laser]')];
    const shifts=[...get('laser-tools').querySelectorAll('[data-shift]')];
    for(const b of tabs)b.onclick=()=>{pad.mode=b.dataset.padMode;render();};
    for(const b of pens)b.onclick=()=>{pad.laser=b.dataset.laser;render();};
    for(const b of shifts)b.onclick=()=>change({lasers:root.WaltzScratchLasers.shift(pad.current.lasers,size,Number(b.dataset.shift))});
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
      if(editable)cell.tabIndex=mode()==='laser'?-1:0;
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
      const {masks,lasers}=pad.current,marked=masks.filter(Boolean).length;
      const conflicts=masks.filter((m,i)=>m===15||(answers[i]>=0&&!!(m&(1<<answers[i])))).length;
      const hasNotes=marked>0||lasers.dots.length>0||lasers.edges.length>0;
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
      }else if(mode()==='laser'){
        text=({line:'点格线或沿格线拖动画激光，再点可删线。',dot:'点交叉处增删红点，新增红点会连接相邻红点。',erase:'点或拖过红点、激光即可擦除。'})[pad.laser];
        text+=' 平移后按相邻红点重新连线。当前 '+lasers.dots.length+' 点、'+lasers.edges.length+' 段。';
      }else if(hasNotes&&show())text=editable?'四周的小箭头是草稿。只有填在格子中央的箭头计分。':'四周的小箭头和红色点线是草稿，中央箭头是已提交的作答或已知箭头。';
      if(show()&&conflicts)text+=' 有 '+conflicts+' 格排除了全部方向或与自己的填写冲突。';
      note.textContent=text;note.hidden=!text;
      note.classList.toggle('has-warning',show()&&!!conflicts);
    }
    function render(){
      const active=mode(),laser=active==='laser',exclude=active==='exclude';
      editor.dataset.pad=active;
      get('pad-tabs').hidden=!editable;
      get('arrow-tools').hidden=!editable||active!=='answer';
      get('exclude-tools').hidden=!exclude;
      get('laser-tools').hidden=!laser;
      get('scratch-history').hidden=active==='answer';
      for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.padMode===active));
      for(const b of pens)b.setAttribute('aria-pressed',String(b.dataset.laser===pad.laser));
      for(const b of exclusions)b.setAttribute('aria-pressed',String(Number(b.dataset.exclude)===pad.exclude));
      for(const b of shifts)b.disabled=!pad.current.lasers.dots.length;
      get('scratch-undo').disabled=!pad.past.length;
      get('scratch-redo').disabled=!pad.future.length;
      get('scratch-clear').textContent=exclude?'清空排除':'清空激光';
      get('scratch-clear').disabled=exclude?!pad.current.masks.some(Boolean):!pad.current.lasers.dots.length;
      layer.render(show()?pad.current.lasers:empty(),laser?pad.laser:null);
      refresh();hint();
    }
    return {handle,decorate,hint,render,dispose:()=>layer.dispose()};
  }
  root.WaltzScratch={mount};
})(globalThis);
