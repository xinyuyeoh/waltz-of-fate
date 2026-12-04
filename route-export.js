// Render from choreography alone. No board snapshot, answer or laser data is used.
(function(root){
  const get=id=>document.getElementById(id);
  const dialog=get('route-export'),preview=get('export-preview'),picker=get('export-team');
  const numbers=get('export-numbers'),status=get('export-status');
  const buttons=['export-single','export-overview','export-all'].map(get);
  const pad=id=>String(id).padStart(2,'0');
  const ink='#182e47',blue='#2164a4',amber='#b96506',green='#087860',purple='#7144a1';
  const colors={start:green,end:purple,walk:blue,tap:amber};
  let size,teams,draft,busy=false;
  function describe(n,{id,points,split}){
    const {splitFeet}=createWaltzRules(n);
    const visits=new Map(),branches=[];
    let error='';
    const add=(p,step,kind)=>{
      const key=p[1]*n+p[0];
      if(!visits.has(key))visits.set(key,{p,marks:[]});
      visits.get(key).marks.push({step,kind});
    };
    points.forEach((p,i)=>{
      add(p,i,i===0?'start':i===points.length-1?'end':'walk');
      if(!i||i%3)return;
      const axis=split[i/3-1];
      const feet=axis>=0&&axis<4?splitFeet(p,axis):[];
      if(!feet.length||feet.some(f=>f.some(v=>v<0||v>=n))){
        error=`第 ${i} 步的双分点地超出盘面，请先调整路线或点地方向。`;
        return;
      }
      for(const foot of feet){branches.push([p,foot]);add(foot,i,'tap');}
    });
    if(!points.length)error='这组舞队还没有路线。';
    return {id,points,visits,branches,error};
  }

  // Draw each visit separately, including a return to the starting tile.
  // A numbered point on either side carries the step that triggered the split.
  function draw(ctx,team,labels,collection){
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
    if(header){
      text(pad(team.id)+' 号舞队',58,72,48,ink,'left',750);
      if(labels)text(`${size} × ${size}    /    ${team.points.length-1} 步    /    ${team.branches.length/2} 次双分点地`,940,75,26,'#475e75','right',500);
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
      line(xy(a),xy(b),width,blue);
    }
    for(const [a,b] of team.branches){
      let [x,y]=xy(a),[u,v]=xy(b);
      // Keep the ordinary path visible if a tap reuses exactly the same edge.
      if(edges.has(edge(a,b))){
        if(x===u){x+=width*1.45;u=x;}
        else{y-=width*1.45;v=y;}
      }
      line([x,y],[u,v],width*.67,amber,[width*1.14,width*1.12]);
    }
    for(const {p,marks} of team.visits.values()){
      const [x,y]=xy(p);
      if(!labels){
        const kinds=new Set(marks.map(m=>m.kind));
        const fill=kinds.has('start')?green:kinds.has('end')?purple:kinds.has('walk')?blue:'#fff1d5';
        disc(x,y,width*1.38,fill,kinds.has('tap')?amber:'white',width*.30);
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
        disc(cx,cy,radius,tap?'#fff2da':colors[kind],tap?amber:'#fff',radius*.095);
        text(step,cx,cy+radius*.035,Math.min(radius*1.06,radius*2.56/String(step).length),tap?'#884300':'white','center',720);
      });
    }
    if(labels){
      const y=top+grid+60;
      disc(116,y,14,green);text('起点 0',144,y,24,ink,'left');
      disc(310,y,14,purple);text('终点',338,y,24,ink,'left');
      line([472,y],[520,y],8,blue);text('落脚步序',538,y,24,ink,'left');
      line([704,y],[758,y],6,amber,[9,10]);text('同一步点地',775,y,24,ink,'left');
    }
  }

  function render(canvas,list,labels,collection=false){
    const cols=collection?Math.min(2,list.length):1,rows=Math.ceil(list.length/cols);
    const height=labels?1148:collection?1102:1000;
    // Keep the ten-panel composite within mobile canvas limits.
    const scale=collection?1.08:2;
    canvas.width=Math.round(cols*1000*scale);canvas.height=Math.round(rows*height*scale);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.scale(scale,scale);
    list.forEach((team,i)=>{
      ctx.save();ctx.translate(i%cols*1000,Math.floor(i/cols)*height);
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
    get('export-hint').textContent=(draft?'当前出题草稿':'当前题目')+` · ${size} × ${size} · 可导出 ${valid.length} 组。图中不含箭头、红点和激光。`+
      (skipped.length?' 批量导出会跳过未完成的 '+skipped.join('、')+' 号。':'');
    message(team.error,!!team.error);controls();
  }
  function open(n,dancers,id,isDraft){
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
