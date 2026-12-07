// Render from choreography alone. No board snapshot, answer or laser data is used.
(function(root){
  const get=id=>document.getElementById(id);
  const dialog=get('route-export'),preview=get('export-preview'),picker=get('export-team');
  const numbers=get('export-numbers'),status=get('export-status');
  const buttons=['export-single','export-overview','export-all'].map(get);
  const pad=id=>String(id).padStart(2,'0');
  const ink='#182e47',green='#087860',purple='#7144a1';
  const perRow=6,orderTop=1174,rowHeight=66;
  const stepKind=(i,count)=>i===0?'start':i===count-1?'end':'walk';
  const coordinate=([x,y])=>String.fromCharCode(65+x)+(y+1);
  let size,teams,draft,limit,busy=false;
  function describe(n,{id,points,split}){
    const {splitFeet}=createWaltzRules(n);
    const visits=new Map(),branches=[];
    let error='';
    const add=(p,step,kind)=>{
      const key=p[1]*n+p[0];
      if(!visits.has(key))visits.set(key,{p,marks:[]});
      visits.get(key).marks.push({step,kind});
    };
    points.slice(1).forEach((p,index)=>{
      const i=index+1;
      add(p,i,stepKind(index,points.length-1));
      if(!i||i%3)return;
      const axis=split[i/3-1];
      const feet=axis>=0&&axis<4?splitFeet(p,axis):[];
      if(!feet.length||feet.some(f=>f.some(v=>v<0||v>=n))){
        error=`第 ${i} 步的双分点地超出盘面，请先调整路线或点地方向。`;
        return;
      }
      for(const foot of feet){branches.push([p,foot]);add(foot,i,'tap');}
    });
    if(points.length<2)error='这组舞队还没有路线。';
    return {id,points:points.slice(1),visits,branches,error};
  }

  // Draw each visit separately, including a return to the starting tile.
  // A numbered point on either side carries the step that triggered the split.
  function draw(ctx,team,labels,collection){
    const hue=root.WaltzStage.teamColor(team);
    const dark='#'+hue.slice(1).match(/../g).map(x=>Math.round(parseInt(x,16)*.43).toString(16).padStart(2,'0')).join('');
    const colors={start:green,end:purple,walk:dark,tap:dark};
    const header=labels||collection;
    const left=labels?100:32,top=labels?190:header?134:32;
    const grid=labels?840:936,cell=grid/size;
    const xy=([x,y])=>[left+(x+.5)*cell,top+(y+.5)*cell];
    function text(value,x,y,fontSize,color=ink,align='center',weight=600){
      ctx.font=weight+' '+fontSize+'px "PingFang SC","Microsoft YaHei",Arial,sans-serif';
      ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;
      ctx.fillText(String(value),x,y);
    }
    function line(a,b,width,color,dash=[]){
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineWidth=width;
      ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
    }
    function disc(x,y,r,fill,stroke,width){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
      ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
    }
    function tapMark(x,y,r){
      ctx.beginPath();ctx.roundRect(x-r,y-r,2*r,2*r,r*.28);
      ctx.fillStyle=hue;ctx.fill();
      ctx.lineWidth=r*.10;ctx.strokeStyle=dark;ctx.stroke();
    }
    if(header){
      text(pad(team.id)+' 号舞队',58,72,48,ink,'left',750);
      if(labels)text(`${size} × ${size}    /    ${team.points.length} 步    /    ${team.branches.length/2} 次双分点地`,940,75,26,'#475e75','right',500);
    }
    for(let i=0;i<=size;i++){
      const x=left+i*cell,y=top+i*cell;
      const border=i===0||i===size;
      const w=border?2.4:1.5,c=border?'#73869a':'#bbc9d6';
      line([x,top],[x,top+grid],w,c);line([left,y],[left+grid,y],w,c);
      if(labels&&i<size){
        text(String.fromCharCode(65+i),x+cell/2,top-30,24,'#53687d');
        text(i+1,left-32,y+cell/2,24,'#53687d');
      }
    }
    const width=Math.min(12,cell*.094);
    const edges=new Set();
    const edge=(a,b)=>[a.join(','),b.join(',')].sort().join('/');
    ctx.lineCap='round';
    for(let i=1;i<team.points.length;i++){
      const a=team.points[i-1],b=team.points[i];
      edges.add(edge(a,b));
      line(xy(a),xy(b),width+2,dark);line(xy(a),xy(b),width,hue);
    }
    for(const [a,b] of team.branches){
      let [x,y]=xy(a),[u,v]=xy(b);
      // Keep the ordinary path visible if a tap reuses exactly the same edge.
      if(edges.has(edge(a,b))){
        if(x===u){x+=width*1.45;u=x;}
        else{y-=width*1.45;v=y;}
      }
      for(const [w,c] of [[width*.67+2,dark],[width*.67,hue]])line([x,y],[u,v],w,c,[width*1.14,width*1.12]);
    }
    for(const {p,marks} of team.visits.values()){
      const [x,y]=xy(p);
      if(!labels){
        const kinds=new Set(marks.map(m=>m.kind));
        const fill=kinds.has('start')?green:kinds.has('end')?purple:kinds.has('walk')?dark:hue;
        disc(x,y,width*1.38,fill,kinds.has('tap')?dark:'white',width*.30);
        if(kinds.has('start')&&kinds.has('end'))disc(x,y,width*.68,purple);
        continue;
      }
      const cols=Math.ceil(Math.sqrt(marks.length)),rows=Math.ceil(marks.length/cols);
      const spacing=Math.min(cell*.44,cell*.91/cols);
      const radius=spacing*.435;
      if(marks.length>1){
        const w=cols*spacing,h=rows*spacing;
        ctx.fillStyle='#f3f7fb';ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,spacing*.34);ctx.fill();
        ctx.strokeStyle='#8da6be';ctx.lineWidth=1.5;ctx.stroke();
      }
      marks.forEach(({step,kind},i)=>{
        const row=Math.floor(i/cols),items=Math.min(cols,marks.length-row*cols);
        const cx=x+(i%cols-(items-1)/2)*spacing,cy=y+(row-(rows-1)/2)*spacing;
        const tap=kind==='tap';
        if(tap)tapMark(cx,cy,radius*.86);
        else disc(cx,cy,radius,colors[kind],'#fff',radius*.095);
        text(step,cx,cy+radius*.035,Math.min(radius*1.14,radius*2.42/String(step).length),tap?ink:'white','center',720);
      });
    }
    if(labels){
      const y=top+grid+60;
      disc(114,y,14,green);text('入场 1',140,y,25,ink,'left');
      disc(267,y,14,dark);text('按序落脚',293,y,25,ink,'left');
      disc(459,y,14,purple);text('终点',485,y,25,ink,'left');
      tapMark(610,y,13);text('同号双分点地，随后收回',636,y,25,ink,'left');
      // Keep the route readable even when the same edge is traversed both ways.
      // Chevrons belong to the itinerary only. The grid never shows answer arrows.
      line([60,1140],[940,1140],2,'#d6dfe7');
      team.points.forEach((p,i)=>{
        const col=i%perRow,x=94+col*152;
        const cy=orderTop+rowHeight*(Math.floor(i/perRow)+.5);
        disc(x,cy,23,colors[stepKind(i,team.points.length)]);
        text(i+1,x,cy+1,String(i+1).length>2?19:24,'white');
        text(coordinate(p),x+34,cy+1,27,ink,'left');
        if(col<perRow-1&&i+1<team.points.length){
          line([x+98,cy-8],[x+106,cy],4,'#73869a');
          line([x+106,cy],[x+98,cy+8],4,'#73869a');
        }
      });
    }
  }

  function render(canvas,list,labels,collection=false){
    const cols=collection?Math.min(2,list.length):1,rows=Math.ceil(list.length/cols);
    // Allow long routes to wrap without clipping the next pair of diagrams.
    const offsets=[0];
    for(let row=0;row<rows;row++){
      const count=Math.max(...list.slice(row*cols,(row+1)*cols).map(t=>t.points.length));
      const height=labels?orderTop+Math.ceil(count/perRow)*rowHeight+40:collection?1102:1000;
      offsets.push(offsets[row]+height);
    }
    const width=cols*1000,height=offsets[rows];
    const scale=Math.min(collection?1.08:2,8192/height,Math.sqrt(15000000/(width*height)));
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.scale(scale,scale);
    list.forEach((team,i)=>{
      ctx.save();ctx.translate(i%cols*1000,offsets[Math.floor(i/cols)]);
      draw(ctx,team,labels,collection);
      ctx.restore();
    });
  }
  const selected=()=>teams.find(t=>String(t.id)===picker.value);
  function message(value,error=false){
    status.textContent=value;status.dataset.error=String(error);
  }
  function controls(){
    picker.disabled=numbers.disabled=busy;
    buttons[0].disabled=busy||!!selected().error;
    buttons[1].disabled=buttons[2].disabled=busy||!teams.some(t=>!t.error);
  }
  function refresh(){
    const team=selected(),valid=teams.filter(t=>!t.error);
    preview.hidden=!!team.error;
    if(!team.error)render(preview,[team],numbers.checked);
    const skipped=teams.filter(t=>t.error).map(t=>pad(t.id));
    get('export-hint').textContent=(draft?'当前出题草稿':'当前题目')+` · ${size} × ${size} · 可导出 ${valid.length} 组。图中不含答案箭头、红点和激光。`+
      (skipped.length?' 批量导出会跳过未完成的 '+skipped.join('、')+' 号。':'');
    const unfinished=draft&&root.WaltzInference.lengthError([null,...team.points],team.id,limit);
    message(team.error||(unfinished?'仅供草稿预览和导出。'+unfinished:''),!!team.error);controls();
  }
  function open(n,dancers,id,isDraft,maxSteps){
    limit=maxSteps;
    if(busy)return;
    size=n;draft=isDraft;teams=dancers.map(team=>describe(n,team));
    picker.replaceChildren(...teams.map(t=>new Option(pad(t.id)+' 号舞队',String(t.id))));
    if(teams.some(t=>t.id===id))picker.value=String(id);
    refresh();dialog.showModal();
  }
  const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>
    blob?resolve(blob):reject(new Error('PNG 生成失败')),'image/png'));
  function download(blob,name){
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=name;document.body.append(link);
    link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function save(mode){
    if(busy)return;
    busy=true;controls();
    const list=teams.filter(t=>!t.error),labels=numbers.checked;
    const prefix='命运华尔兹-'+(draft?'草稿-':'');
    const name=team=>prefix+pad(team.id)+'号舞队路径.png';
    const canvas=document.createElement('canvas');
    try{
      message('正在生成图片…');
      if(mode==='single')download(await png(preview),name(selected()));
      else if(mode==='overview'){
        render(canvas,list,labels,true);
        download(await png(canvas),prefix+'舞者路径总览.png');
      }else{
        const files=[];
        for(const team of list){
          message(`正在生成第 ${files.length+1} / ${list.length} 张路径图…`);
          render(canvas,[team],labels);
          files.push({name:name(team),data:new Uint8Array(await (await png(canvas)).arrayBuffer())});
        }
        download(WaltzRouteZip(files),prefix+'舞者路径图.zip');
      }
      message('文件已生成，请在浏览器下载列表中查看。');
    }catch(error){
      console.error(error);message('导出失败，请尝试单队下载。',true);
    }finally{
      canvas.width=canvas.height=1;busy=false;controls();
    }
  }
  picker.addEventListener('change',refresh);
  numbers.addEventListener('change',refresh);
  buttons.forEach((button,i)=>button.addEventListener('click',()=>save(['single','overview','all'][i])));
  root.WaltzRouteExport={open};
})(globalThis);
