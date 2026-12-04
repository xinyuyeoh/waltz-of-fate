// The sketch can contain individual hand-drawn segments. A move uses the same
// rule as the stage: translate the dots, then form beams between neighbours.
(function(root){
  function fromDots(dots,size){
    const {finalPattern,laserEnds}=createWaltzRules(size);
    const pattern=finalPattern(dots);
    return {dots:pattern.dots,edges:pattern.lasers.map(laserEnds)};
  }
  function shift(state,size,dir){
    return fromDots(createWaltzRules(size).shift(state.dots,dir),size);
  }
  function svg(tag,attrs){
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    return el;
  }

  function mount(host,size,onChange){
    const {lattice:L,laserKey,laserEnds}=createWaltzRules(size);
    const x=i=>i%L,y=i=>Math.floor(i/L),slot=(a,b)=>a+b*L;
    const inside=(a,b)=>a>=0&&b>=0&&a<=size&&b<=size;
    const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
    const marks=svg('g',{}),guide=svg('g',{}),hover=svg('g',{});
    const layer=svg('svg',{viewBox:'0 0 '+size+' '+size,'aria-hidden':'true'});
    layer.style.cssText='display:block;width:100%;height:100%;overflow:visible;pointer-events:none';
    // Extend the hit area beyond the outer grid lines for fingers near a corner.
    const hit=svg('rect',{x:-.18,y:-.18,width:size+.36,height:size+.36,fill:'transparent'});
    layer.append(hit,guide,marks,hover);
    host.replaceChildren(layer);
    const ac=new AbortController();
    let tool=null,state={dots:[],edges:[]},stroke=null;
    const dot=(i,attrs)=>svg('circle',{cx:x(i),cy:y(i),...attrs});
    const beam=(a,b,attrs)=>svg('line',{x1:x(a),y1:y(a),x2:x(b),y2:y(b),
      'stroke-linecap':'round','vector-effect':'non-scaling-stroke',...attrs});
    const valid=(a,b)=>Math.abs(x(a)-x(b))+Math.abs(y(a)-y(b))===1;
    function paint({dots,edges}){
      const parts=[];
      for(const [a,b] of edges){
        // Opposite boundaries are not joined across the visible board.
        if(!valid(a,b))continue;
        parts.push(beam(a,b,{stroke:'#351521','stroke-width':5}),
          beam(a,b,{stroke:'#ff5169','stroke-width':3,'data-edge':Math.min(a,b)+'-'+Math.max(a,b)}));
      }
      for(const i of dots)parts.push(dot(i,{r:Math.min(.16,.013*size),fill:'#ff6175',
        stroke:'#ffe1de','stroke-width':1,'vector-effect':'non-scaling-stroke','data-dot':i}));
      marks.replaceChildren(...parts);
    }
    function render(next,mode){
      cancel();
      state=next;tool=mode;
      host.style.pointerEvents=tool?'auto':'none';
      host.style.touchAction=tool?'none':'auto';
      host.style.cursor=tool?'crosshair':'';
      hit.style.pointerEvents=tool?'all':'none';
      guide.replaceChildren();
      if(tool){
        const guides=[];
        for(let i=0;i<L*L;i++)guides.push(dot(i,{r:Math.min(.085,.005*size),fill:'#89a6c1'}));
        guide.append(...guides);
      }
      paint(state);
    }

    function position(e){
      const box=host.getBoundingClientRect();
      return [(e.clientX-box.left)*size/box.width,(e.clientY-box.top)*size/box.height];
    }
    function target([a,b]){
      const u=Math.round(a),v=Math.round(b),dx=Math.abs(a-u),dy=Math.abs(b-v);
      if(!inside(u,v))return null;
      const i=slot(u,v);
      if(tool==='dot')return Math.hypot(dx,dy)<=.42?{i}:null;
      if(Math.max(dx,dy)<.23)return tool==='erase'?{i}:null;
      // A cell centre is neither a vertex nor an edge. Leave a dead zone so
      // rounding a corner through a cell never adds a spurious cross stroke.
      if(Math.min(dx,dy)>.29)return null;
      const j=dx>dy?[u+Math.sign(a-u),v]:[u,v+Math.sign(b-v)];
      return inside(...j)?{i,j:slot(...j)}:null;
    }
    function preview(t){
      hover.replaceChildren();
      if(!t)return;
      const {i,j}=t;
      hover.append(j===undefined?dot(i,{r:.19,fill:'none',stroke:'#aff2ff','stroke-width':.035}):
        beam(i,j,{stroke:'#aff2ff','stroke-width':4,opacity:.76}));
    }

    function apply(t){
      if(!t)return;
      const {dots,edges}=stroke,{i,j}=t;
      if(j!==undefined){
        const key=laserKey(i,j);
        if(stroke.remove===undefined)stroke.remove=edges.has(key);
        if(stroke.remove===edges.has(key)){
          if(stroke.remove)edges.delete(key);
          else{dots.add(i);dots.add(j);edges.add(key);}
          stroke.dirty=true;
        }
        return;
      }
      if(stroke.remove===undefined)stroke.remove=dots.has(i);
      if(stroke.remove!==dots.has(i))return;
      if(stroke.remove)dots.delete(i);else dots.add(i);
      for(const [dx,dy] of dirs){
        const a=x(i)+dx,b=y(i)+dy;
        if(!inside(a,b))continue;
        const k=slot(a,b),key=laserKey(i,k);
        if(stroke.remove)edges.delete(key);
        else if(dots.has(k))edges.add(key);
      }
      stroke.dirty=true;
    }
    function snapshot(){
      return {dots:[...stroke.dots],edges:Array.from(stroke.edges,laserEnds)};
    }
    function advance(e){
      // Interpolate sparse pointer events, preserving bends when a browser
      // supplies coalesced samples. An entire drag becomes one undo action.
      for(const p of [...(e.getCoalescedEvents?.()??[]),e]){
        const end=position(p),[a,b]=stroke.last,dx=end[0]-a,dy=end[1]-b;
        const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*8));
        for(let k=1;k<=steps;k++)apply(target([a+dx*k/steps,b+dy*k/steps]));
        stroke.last=end;
      }
      if(stroke.dirty)paint(snapshot());
    }
    function cancel(){
      hover.replaceChildren();
      if(!stroke)return;
      const id=stroke.id;
      stroke=null;
      if(host.hasPointerCapture(id))host.releasePointerCapture(id);
      paint(state);
    }
    function listen(type,fn){host.addEventListener(type,fn,{signal:ac.signal});}
    listen('pointerdown',e=>{
      if(!tool||stroke||!e.isPrimary||e.button!==0)return;
      e.preventDefault();
      hover.replaceChildren();
      host.setPointerCapture(e.pointerId);
      stroke={id:e.pointerId,last:position(e),dots:new Set(state.dots),
        edges:new Set(state.edges.map(([a,b])=>laserKey(a,b))),remove:tool==='erase'?true:undefined,dirty:false};
      apply(target(stroke.last));
      if(stroke.dirty)paint(snapshot());
    });
    listen('pointermove',e=>{
      if(stroke?.id===e.pointerId)advance(e);
      else if(!stroke&&tool&&e.pointerType==='mouse')preview(target(position(e)));
    });
    listen('pointerleave',()=>hover.replaceChildren());
    listen('pointerup',e=>{
      if(stroke?.id!==e.pointerId)return;
      advance(e);
      const changed=stroke.dirty;
      if(changed)state=snapshot();
      stroke=null;
      if(changed)onChange(state);
    });
    for(const type of ['pointercancel','lostpointercapture'])listen(type,e=>{
      if(stroke?.id===e.pointerId)cancel();
    });
    function dispose(){
      ac.abort();cancel();layer.remove();
      host.style.pointerEvents='none';host.style.touchAction='';host.style.cursor='';
    }
    return {render,dispose};
  }
  root.WaltzScratchLasers={mount,fromDots,shift};
})(globalThis);
