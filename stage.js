(function(root){
  const TAU=2*Math.PI;
  const colors=['#77ddff','#fdd58d'];
  const costumes=[
    ['#77ddff','#287d9f'],
    ['#ffc470','#935247'],
    ['#96edbb','#367c62'],
    ['#f6a8e9','#895084']
  ];
  const costume=team=>costumes[(team.id-1)%costumes.length];
  const teamColor=team=>costume(team)[0];
  const lerp=(a,b,t)=>a+(b-a)*t;
  const clamp=t=>Math.max(0,Math.min(1,t));
  const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
  const wrapAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  // Contact, laser travel and recovery never overlap. The small rests also
  // give a paused verification an unambiguous view of the planted feet.
  const timing={
    land:{contact:2/3,shiftStart:.70,shiftEnd:.985,recover:Infinity},
    split:{contact:1/3,shiftStart:.38,shiftEnd:.62,recover:2/3}
  };
  const shiftEnd=kind=>timing[kind].shiftEnd;
  function actionPhase(kind,progress){
    const {contact,shiftStart,shiftEnd,recover}=timing[kind]??timing.land;
    if(progress<contact)return 'move';
    if(progress>=recover)return 'return';
    return progress>=shiftStart&&progress<shiftEnd?'shift':'hold';
  }
  // Invert smoothstep so the displayed beam reaches the same grid coordinate
  // as the continuous collision test, even on a two-square split shift.
  const inverseEase=t=>.5-Math.sin(Math.asin(1-2*clamp(t))/3);
  function failureProgress(failure){
    if(!failure)return 1;
    const split=failure.kind==='split';
    const {contact,shiftStart,shiftEnd}=timing[failure.kind];
    if(failure.type==='blocked')return contact*inverseEase(split?.45:.23);
    if(failure.type==='missing')return contact;
    const fraction=clamp(failure.fraction??.5);
    if(fraction===0)return shiftStart;
    if(fraction===1)return shiftEnd;
    return lerp(shiftStart,shiftEnd,inverseEase(fraction));
  }
  // Two travelling half-turns and a change of feet, then mirror the phrase.
  // Store an unwrapped facing in floor coordinates. A U-turn in the puzzle
  // just exchanges the advancing partner. It must not cancel the dance turn.
  const dances=new WeakMap();
  function choreography(team){
    if(dances.has(team))return dances.get(team);
    const bearings=team.points.slice(1).map(([x,y],i)=>
      Math.atan2(x-team.points[i][0],team.points[i][1]-y));
    let angle=(bearings[0]??0)-.19;
    const plans=bearings.map((heading,i)=>{
      const sign=Math.floor(i/3)%2?-1:1;
      const change=i%3===2;
      const next=bearings[i+1]??heading;
      const corner=Math.abs(Math.cos(next-heading))<.5;
      // Take a corner across two bars and let the next change step realign
      // the hold. On a straight run each turning bar covers exactly 180°.
      const desired=next-(change?-sign:sign)*.19;
      const correction=wrapAngle(2*angle,2*desired)/2;
      const steer=change?correction:Math.max(-.82,Math.min(.82,correction*(corner?.5:1)));
      const turn=(change?0:sign*Math.PI)+steer;
      const advancing=Math.cos(angle-heading)>=0;
      const plan={start:angle,end:angle+turn,turn,sign,change,advancing};
      angle=plan.end;
      return plan;
    });
    dances.set(team,plans);
    return plans;
  }

  // Finish both the travelling turn and the shoe transfer before the shift.
  function turnFrame(plan,phase){
    const t=clamp(phase/timing.land.contact);
    const travel=ease(t);
    const swing=Math.sin(Math.PI*t)**2;
    const angle=plan.start+plan.turn*travel+plan.sign*(plan.change?.29:.065)*swing;
    const bend=plan.sign*(plan.change?.041:.067)*Math.sin(Math.PI*travel);
    return {angle,travel,bend};
  }
  const danceScores=new WeakMap();
  function danceBars(team){
    if(!danceScores.has(team)){
      const score=team.moves.flatMap((_,index)=>{
        const step=index+1;
        const land={kind:'land',step};
        return step%3===0&&team.split?.[step/3-1]!==undefined?[land,{kind:'split',step}]:[land];
      });
      danceScores.set(team,score);
    }
    return danceScores.get(team);
  }
  // The vertex lattice repeats every N+1 units. Treat each right/down link
  // as a unit segment, including neighbours on opposite edges. Move it in
  // one continuous coordinate system, then clip it to the visible board.
  // Wrapping endpoints separately would stretch a beam across the whole floor.
  function latticePattern(before,N){
    const period=N+1,slots=new Set(before);
    return [...slots].map(slot=>{
      const x=slot%period,y=Math.floor(slot/period);
      return {x,y,right:slots.has(y*period+(x+1)%period),down:slots.has(((y+1)%period)*period+x)};
    });
  }
  function translatedPattern(nodes,N,dx,dy){
    const period=N+1;
    const wrap=v=>((v%period)+period)%period;
    const points=[],beams=[];
    for(const node of nodes){
      const x=wrap(node.x+dx),y=wrap(node.y+dy);
      if(x<=N&&y<=N)points.push([x,y]);
      if(node.right&&y<=N){
        const start=x>N?x-period:x;
        if(start<N)beams.push([[Math.max(0,start),y],[Math.min(N,start+1),y]]);
      }
      if(node.down&&x<=N){
        const start=y>N?y-period:y;
        if(start<N)beams.push([[x,Math.max(0,start)],[x,Math.min(N,start+1)]]);
      }
    }
    return {points,beams};
  }

  function create(canvas,board,{mini=false,camera='audience'}={}) {
    const {N,lattice,key,splitFeet,dotDelta}=createWaltzRules(board.size);
    const givens=new Map(board.inference?root.WaltzInference.givens(board):[]);
    // Keep the public symbols above all routes without redrawing every
    // glyph on each frame of a dense board.
    const clues=givens.size?document.createElement('canvas'):null;
    const H=620,W=mini?H:960;
    function project(x,y){
      const depth=y/N;
      x=x/N*10;
      y=y/N*10;
      if(mini)return [36+x*54.8,36+y*54.8];
      if(camera==='overhead')return [230+x*50,60+y*50];
      if(camera==='close')return [480+(x-5)*(62+22*depth),52+depth*(407+101*depth)];
      return [480+(x-5)*(49+25*depth),83+depth*(329+124*depth)];
    }
    const center=([x,y])=>project(x+.5,y+.5);
    const ctx=canvas.getContext('2d');
    const still=document.createElement('canvas');
    still.width=W;still.height=H;
    const bg=still.getContext('2d');
    const dots=new Set(board.dots);
    const trailLayer=document.createElement('canvas');
    trailLayer.width=W;trailLayer.height=H;
    const trailContext=trailLayer.getContext('2d');
    let trailKey=null,trailTeams=null;
    const markers=document.createElement('canvas');
    const initial=document.createElement('canvas');
    initial.width=W;initial.height=H;
    const verificationSymbols=document.createElement('canvas');
    verificationSymbols.width=W;verificationSymbols.height=H;
    const verificationLasers=document.createElement('canvas');
    verificationLasers.width=W;verificationLasers.height=H;
    const laserContext=verificationLasers.getContext('2d');
    let lastTraceDots;
    let width=W,height=H;
    let previousStatic;
    const focusAnchor=[W*.5,H*.57];
    let focus=null;
    let trackedTeam=null;
    let cameraTime=0;
    const path=(c,points)=>{
      c.beginPath();
      points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    };
    function poly(c,pts,fill,stroke) {
      path(c,pts);c.closePath();
      if(fill){c.fillStyle=fill;c.fill();}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}
    }
    function line(c,a,b,color,w) {
      path(c,[a,b]); c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.stroke();
    }
    function ellipse(c,x,y,rx,ry,fill,angle=0) {
      c.beginPath();c.ellipse(x,y,rx,ry,angle,0,TAU);c.fillStyle=fill;c.fill();
    }
    function resize(){
      const dpr=Math.min(2,window.devicePixelRatio||1);
      width=Math.round(canvas.clientWidth*dpr);height=Math.round(canvas.clientHeight*dpr);
      canvas.width=width;canvas.height=height;
      previousStatic=undefined;
    }
    function prepare(){
      bg.fillStyle='#101a2a';
      bg.fillRect(0,0,W,H);
      if(!mini){
        const wall=bg.createRadialGradient(480,87,10,480,200,583);
        wall.addColorStop(0,'#243a58');wall.addColorStop(.52,'#10192a');wall.addColorStop(1,'#05080e');
        bg.fillStyle=wall;bg.fillRect(0,0,W,H);
        for(const [x,slant] of [[98,1],[862,-1]]){
          const beam=bg.createLinearGradient(x,3,x+slant*200,498);
          beam.addColorStop(0,'#8eeaff38');beam.addColorStop(1,'#8eeaff00');
          poly(bg,[[x-11,3],[x+11,3],[x+slant*286+95,501],[x+slant*286-95,501]],beam);
          ellipse(bg,x,6,21,3,'#6ad9ff');
        }
        for(const y of [24,38,588]){
          line(bg,[32,y],[928,y],'#344961',1);
          for(let x=43;x<928;x+=36)ellipse(bg,x,y,2,2,y===38?'#4b6e8b':'#b7d8e4');
        }
      }
      const left=project(0,N),right=project(N,N);
      if(!mini&&camera!=='overhead'){
        poly(bg,[left,right,[right[0],right[1]+22],[left[0],left[1]+22]],'#11243a','#344f6b');
        line(bg,[left[0],left[1]+9],[right[0],right[1]+9],'#388ea8',2);
      }
      poly(bg,[project(0,0),project(N,0),right,left],'#101a2b','#274c61');
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){
        const start=board.starts.findIndex(v=>v[0]===x&&v[1]===y);
        const end=board.goal[0]===x&&board.goal[1]===y;
        const fill=givens.has(y*N+x)?'#49391e':end?'#5a4427':start>=0?(start?'#403221':'#1a5365'):(x+y)%2?'#142337':'#192b40';
        poly(bg,[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)],fill,'#365168');
      }
    }
    // Reserve the centre for route numbers and the corner for public arrows.
    function prepareClues(resolution){
      if(!clues)return;
      clues.width=W*resolution;clues.height=H*resolution;
      const c=clues.getContext('2d');
      c.setTransform(resolution,0,0,resolution,0,0);
      for(const [index,direction] of givens){
        const col=index%N,row=Math.floor(index/N);
        const [x,y]=project(col+.8,row+.8);
        const height=project(col,row+1)[1]-project(col,row)[1];
        const r=height*.16;
        c.save();
        c.translate(x,y);
        c.rotate(direction*Math.PI/2);
        ellipse(c,0,0,r,r,'#ffdc85');
        c.strokeStyle='#392d14';c.lineWidth=Math.max(1,r*.09);c.stroke();
        const w=r*.21;
        line(c,[0,.53*r],[0,-.51*r],'#2c210f',w);
        line(c,[-.42*r,-.09*r],[0,-.51*r],'#2c210f',w);
        line(c,[.42*r,-.09*r],[0,-.51*r],'#2c210f',w);
        c.restore();
      }
    }
    function drawSymbols(target,verification=false){
      target.textAlign='center';
      target.textBaseline='middle';
      if(mini&&(verification||board.inference)){
        target.font='600 20px system-ui';
        target.fillStyle='#b4c9df';
        for(let i=0;i<N;i++){
          target.fillText(String.fromCharCode(65+i),project(i+.5,0)[0],17);
          target.fillText(String(i+1),17,project(0,i+.5)[1]);
        }
      }
      if(board.inference&&!verification)return;
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){
        const direction=givens.get(y*N+x)??board.arrows[y*N+x];
        const [cx,cy]=project(x+.5,y+(verification&&!mini ? .82 : .5));
        if(direction<0&&board.submission){
          target.fillStyle='#ffdb83';
          target.font=mini?'700 23px system-ui':'700 18px system-ui';
          target.strokeStyle='#102034';target.lineWidth=3;
          target.strokeText('?',cx,cy);
          target.fillText('?',cx,cy);
        }else if(direction<0){
          const isStart=board.starts[0][0]===x&&board.starts[0][1]===y;
          const isGoal=board.goal[0]===x&&board.goal[1]===y;
          target.fillStyle=isStart?'#b5edff':'#ffdda3';
          target.font=mini?'700 24px system-ui':'700 18px system-ui';
          target.fillText(isGoal?'终':isStart?'甲':'乙',cx,cy);
        }else{
          const symbol='↑→↓←'[direction];
          target.font=mini?'700 23px system-ui':verification?'700 16px system-ui':'19px system-ui';
          target.fillStyle=givens.has(y*N+x)?'#ffdc85':verification?'#d3e8fe':'#adc4de9b';
          if(verification){
            target.lineWidth=2.5;
            target.strokeStyle='#102034';
            target.strokeText(symbol,cx,cy);
          }
          target.fillText(symbol,cx,cy);
        }
      }
    }
    function drawLasers(target,positions){
      target.save();
      target.shadowBlur=10;target.shadowColor='#f74562';
      for(const d of positions){
        const x=d%lattice,y=Math.floor(d/lattice),a=project(x,y);
        if(x<N&&positions.has(key(x+1,y)))line(target,a,project(x+1,y),'#fd627a',2.5);
        if(y<N&&positions.has(key(x,y+1)))line(target,a,project(x,y+1),'#fd627a',2.5);
        ellipse(target,a[0],a[1],2.7,2.7,'#ffa2ac');
      }
      target.restore();
    }

    const mixPoint=([ax,ay],[bx,by],t)=>[lerp(ax,bx,t),lerp(ay,by,t)];
    function splitReach(phase,start,land,returnAt,end){
      return ease((phase-start)/(land-start))*(1-ease((phase-returnAt)/(end-returnAt)));
    }
    function drawDance(figure,fade=1,outfit=costume(figure.team),size=1){
      root.WaltzDancers.draw(ctx,figure,outfit,fade,size,camera,gridDiagonals);
    }
    let gridDiagonals;

    // Only reveal contacts that have happened. In particular, landing on
    // step three must not reveal the split axis before the dancers extend.
    function visibleRoute(team,bars,trace){
      if(trace)return {team,...trace,live:true};
      const local=bars-team.startBar;
      if(local<0)return null;
      const cue=danceBars(team)[Math.floor(local)],phase=local%1;
      const moving=cue?.kind==='land'&&phase<timing.land.contact;
      const landed=cue?cue.step-Number(moving):team.moves.length;
      const waiting=cue?.step===landed&&landed%3===0&&
        (cue.kind==='land'||phase<timing.split.contact);
      return {team,landed,waiting,live:bars<team.endBar,
        travel:moving?ease(phase/timing.land.contact):0};
    }

    function routePoint(team,point,solo){
      // Parallel lanes keep overlapping teams visible in the full view.
      const lane=solo?0:((team.id-1)%7-3)*.045;
      return project(point[0]+.5+lane,point[1]+.5+lane);
    }
    function segment(c,a,b,color,w,arrow){
      line(c,a,b,'#091524',w+1.8);
      line(c,a,b,color,w);
      if(!arrow)return;
      const [x,y]=mixPoint(a,b,.61),angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const h=Math.min(Math.hypot(b[0]-a[0],b[1]-a[1])*.14,w*2.1);
      c.save();c.translate(x,y);c.rotate(angle);
      poly(c,[[-h,-h*.87],[h,0],[-h,h*.87],[-h*.52,0]],color,'#0a1929');
      c.restore();
    }
    function routeLabels(c,groups){
      for(const {point:[col,row],marks} of groups.values()){
        const [x,y]=center([col,row]),height=project(col,row+1)[1]-project(col,row)[1];
        const cols=Math.ceil(Math.sqrt(marks.length)),rows=Math.ceil(marks.length/cols);
        const r=Math.min(15,height*.19,height*.33/Math.max(rows,cols));
        marks.forEach(({step,tap,end},i)=>{
          const count=Math.min(cols,marks.length-Math.floor(i/cols)*cols);
          const px=x+(i%cols-(count-1)/2)*r*2.13,py=y+(Math.floor(i/cols)-(rows-1)/2)*r*2.13;
          c.beginPath();
          if(tap)c.roundRect(px-r,py-r,r*2,r*2,r*.24);
          else c.arc(px,py,r,0,TAU);
          c.fillStyle=tap?'#ffcd87':!step?'#65ecc2':end?'#cfabff':'#a2e5ff';
          c.fill();c.lineWidth=Math.max(1,r*.14);c.strokeStyle='#0a1929';c.stroke();
          c.textAlign='center';c.textBaseline='middle';c.fillStyle='#091a2b';
          c.font='bold '+r*(step>=100 ? .89 : 1.14)+'px system-ui';
          c.fillText(String(step),px,py+r*.035);
        });
      }
    }
    function paintRoute(c,{team,landed,waiting,live},solo,numbered){
      const at=p=>routePoint(team,p,solo),color=solo&&numbered?'#85dcff':teamColor(team);
      const w=Math.min(5,Math.max(1.6,(solo?25:16)/N)),groups=new Map();
      function mark(point,step,tap=false){
        const pos=String(point);
        if(!groups.has(pos))groups.set(pos,{point,marks:[]});
        groups.get(pos).marks.push({step,tap,end:step===team.moves.length});
      }
      c.save();c.globalAlpha=live||solo?1:.36;
      for(let i=3;i<=landed;i+=3){
        if((i===landed&&waiting)||team.split[i/3-1]===undefined)continue;
        const a=at(team.points[i]);
        for(const foot of splitFeet(team.points[i],team.split[i/3-1])){
          const b=at(foot);
          c.setLineDash([w*1.45,w*1.1]);
          line(c,a,b,'#ffbb67',w*.64);c.setLineDash([]);
          if(numbered)mark(foot,i,true);
          else {c.fillStyle='#ffbb67';c.fillRect(b[0]-w,b[1]-w,w*2,w*2);}
        }
      }
      for(let i=0;i<=landed;i++){
        const b=at(team.points[i]);
        if(i)segment(c,at(team.points[i-1]),b,color,w,live||solo);
        if(numbered)mark(team.points[i],i);
      }
      if(numbered)routeLabels(c,groups);
      else if(live){
        const a=at(team.points[0]);
        ellipse(c,...a,w*1.45,w*1.45,'#65ecc2');
      }
      c.restore();
    }
    function drawRoutes({teams,bars,trace=null},selected,opacity=1){
      const routes=(selected?[selected]:teams).map(t=>visibleRoute(t,bars,trace)).filter(Boolean);
      const solo=Boolean(selected||trace);
      // Cache completed segments and labels. Only the advancing ends change
      // continuously. Rewinding a verification rebuilds its exact prefix.
      const key=[solo,!!trace,...routes.map(r=>[r.team.id,r.landed,!!r.waiting,r.live].join('/'))].join('|');
      if(key!==trailKey||teams!==trailTeams){
        trailKey=key;trailTeams=teams;
        trailContext.clearRect(0,0,W,H);
        routes.sort((a,b)=>Number(a.live)-Number(b.live));
        for(const r of routes)paintRoute(trailContext,r,solo,!!selected);
      }
      ctx.save();ctx.globalAlpha=opacity;
      ctx.drawImage(trailLayer,0,0,W,H);
      for(const {team,landed,travel} of routes){
        if(!travel)continue;
        const a=routePoint(team,team.points[landed],solo),b=routePoint(team,team.points[landed+1],solo);
        segment(ctx,a,mixPoint(a,b,travel),selected?'#85dcff':teamColor(team),
          Math.min(5,Math.max(1.6,(solo?25:16)/N)),false);
      }
      ctx.restore();
    }

    function waltzFigure(team,step,phase,from,to){
      const plan=choreography(team)[step-1];
      const dx=to[0]-from[0],dy=to[1]-from[1];
      const at=t=>{
        const {angle,travel,bend}=turnFrame(plan,t);
        return {angle,travel,x:dx*travel-dy*bend,y:dy*travel+dx*bend};
      };
      const now=at(phase);
      return {team,x:from[0]+now.x,y:from[1]+now.y,angle:now.angle,phase,split:0,
        walk:{...plan,step,phase:clamp(phase/timing.land.contact),travel:now.travel,dx,dy,now,
          startFrame:at(0),weightFrame:at(.395*timing.land.contact),endFrame:at(1)}};
    }

    function splitFigure(team,step,phase,[x,y]){
      const position=team.points[step];
      const orientation=team.split[Math.floor((step-1)/3)];
      const split=splitReach(phase,0,timing.split.contact,timing.split.recover,1);
      return {team,x,y,angle:choreography(team)[step-1].end,phase,split,
        feet:split?splitFeet(position,orientation).map(center):null};
    }

    function pose({team,local}){
      const score=danceBars(team),bar=Math.floor(local),phase=local-bar;
      const cue=score[bar];
      const last=team.points.length-1;
      const fade=clamp(Math.min(ease(local/.34),1-ease((local-score.length-.64)/.95)));
      if(!cue){
        const [x,y]=center(team.points[last]);
        return {team,x,y,angle:choreography(team).at(-1)?.end??0,phase:0,split:0,fade};
      }
      const target=center(team.points[cue.step]);
      const figure=cue.kind==='split'?splitFigure(team,cue.step,phase,target):
        waltzFigure(team,cue.step,phase,center(team.points[cue.step-1]),target);
      return {...figure,fade};
    }

    function miniTag(team,x,y,color=teamColor(team)){
      ctx.beginPath();ctx.roundRect(x-11,y-8,22,16,4);
      ctx.fillStyle=color;ctx.fill();
      ctx.fillStyle='#132233';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 13px system-ui';
      ctx.fillText(String(team.id).padStart(2,'0'),x,y+.4);
    }

    function performanceFigures(performances){
      const figures=performances.map(pose).sort((a,b)=>a.y-b.y);
      for(const figure of figures){
        let offset=0;
        for(const other of figures){
          if(figure===other)continue;
          const proximity=1-clamp(Math.hypot(figure.x-other.x,figure.y-other.y)/43);
          offset+=Math.sign(figure.team.id-other.team.id)*17*proximity*other.fade;
        }
        // Separate overlapping silhouettes only in travel. A planted couple
        // must remain on its actual tile even when another team moves nearby.
        const passing=figure.walk?Math.sin(Math.PI*figure.walk.phase)**2:0;
        figure.displayX=figure.x+offset*passing;
      }
      return figures;
    }

    function drawPerformances(figures){
      if(mini){
        for(const {team,x,y,fade,feet,split} of figures){
          ctx.save();ctx.globalAlpha=fade;
          drawDanceMarkers(team,x,y,feet,split);
          ctx.restore();
        }
        return;
      }
      for(const figure of figures)drawDance({...figure,centerX:figure.x,x:figure.displayX},figure.fade);
      if(camera==='close')return;
      for(const figure of figures){
        const {team,displayX:x,y,fade}=figure;
        ctx.save();
        ctx.globalAlpha=fade;
        const tagX=x+(team.id%2?-16:16);
        const tagY=y-32;
        ctx.beginPath();ctx.roundRect(tagX-13,tagY-9,26,18,6);
        ctx.fillStyle='#08101d';ctx.fill();
        ctx.strokeStyle=teamColor(team);ctx.lineWidth=1.4;ctx.stroke();
        ctx.fillStyle=teamColor(team);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 12px system-ui';
        ctx.fillText(String(team.id).padStart(2,'0'),tagX,tagY+.3);
        ctx.restore();
      }
    }

    function drawDanceMarkers(team,x,y,feet,split,color=teamColor(team),contact=null){
      const mark=(px,py)=>{
        if(contact){
          const [cx,cy]=project(...contact.point);
          if(Math.hypot(px-cx,py-cy)<27){
            px=cx+25;
            py=cy-25;
          }
        }
        miniTag(team,px,py,color);
      };
      if(feet){
        for(const foot of feet){
          const [px,py]=mixPoint([x,y],foot,split);
          mark(px,py-14);
        }
      }else mark(x+(team.id%2?-9:9),y-14);
    }

    function traceCenter(positions,side){
      const [x,y]=positions[side];
      const other=positions[1-side];
      const offset=x===other?.[0]&&y===other?.[1]?(side ? .235 : -.235):0;
      return project(x+.5+offset,y+.5);
    }

    const laserMoves=new WeakMap();
    function movingLasers(before,motion,progress){
      let move=laserMoves.get(motion);
      if(!move){
        const directions=motion.directions??[motion.direction];
        const [dx,dy]=directions.reduce(([a,b],dir)=>{
          const [u,v]=dotDelta(0,0,dir);
          return [a+u,b+v];
        },[0,0]);
        move={nodes:latticePattern(before,N),dx,dy};
        laserMoves.set(motion,move);
      }
      const t=ease(progress);
      const {points,beams}=translatedPattern(move.nodes,N,move.dx*t,move.dy*t);
      laserContext.save();
      laserContext.shadowBlur=8;
      laserContext.shadowColor='#f74562';
      for(const [a,b] of beams)line(laserContext,project(...a),project(...b),'#fd627a',2.5);
      for(const p of points)ellipse(laserContext,...project(...p),2.7,2.7,'#ffa2ac');
      laserContext.restore();
    }

    function traceFigures({event,teams,previous,progress}){
      return teams.map((team,side)=>{
        const destination=traceCenter(event.positions,side);
        if(previous&&event.team===team.id){
          if(event.kind==='split')return {...splitFigure(team,event.step,progress,destination),side};
          if(event.kind==='land')return {...waltzFigure(team,event.step,progress,
            traceCenter(previous.positions,side),destination),side};
        }
        const [x,y]=destination;
        const plans=choreography(team);
        const angle=plans[event.step-1]?.end??plans[0]?.start??0;
        return {team,side,x,y,angle,split:0,phase:0};
      }).sort((a,b)=>a.y-b.y);
    }

    // Draw on top of the couple as well as the laser layer. In close-up a
    // dancer's dress can otherwise hide both the point of contact and the edge.
    function markFailure({cell:[x,y],point,beam,type}){
      const missing=type==='missing';
      const accent=missing?'#ffd36a':'#ff536c';
      const p=project(...point);
      const corners=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(v=>project(...v));
      const inset=corners.map(v=>mixPoint(v,center([x,y]),.085));
      const radius=Math.min(mini?15:11,(mini?180:112)/N);
      ctx.save();
      ctx.lineJoin='round';
      path(ctx,inset);ctx.closePath();
      ctx.fillStyle=accent+'22';ctx.fill();
      ctx.lineWidth=mini?7:5;ctx.strokeStyle='#200f1c';ctx.stroke();
      ctx.lineWidth=mini?4:2.6;ctx.strokeStyle='#ffdb76';ctx.stroke();
      if(beam){
        const [a,b]=beam.map(v=>project(...v));
        line(ctx,a,b,'#381321',mini?12:9);
        line(ctx,a,b,'#ff4966',mini?9:6);
        line(ctx,a,b,'#fff4b4',mini?3:2);
      }
      ellipse(ctx,...p,radius+3,radius+3,'#190d19');
      ellipse(ctx,...p,radius+1,radius+1,'#fff4b4');
      ellipse(ctx,...p,radius-1,radius-1,missing?'#59401d':'#be1638');
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';
      ctx.font='bold '+Math.round(radius*1.5)+'px system-ui';
      ctx.fillText(missing?(mini?'?':'!'):'×',p[0],p[1]);
      // Keep the submitted direction legible when the contact is the cell
      // centre or the close-up dancer covers the original symbol.
      const arrow=givens.get(y*N+x)??board.arrows[y*N+x];
      const atCentre=point[0]===x+.5&&point[1]===y+.5;
      if(arrow>=0&&(!mini||atCentre)){
        const lowerEdge=point[0]===x+.5&&point[1]===y+1;
        const label=project(x+(lowerEdge?.76:.5),y+.82);
        const glyph='↑→↓←'[arrow];
        ctx.font='bold '+Math.min(mini?23:16,Math.round(180/N))+'px system-ui';
        ctx.lineWidth=4;ctx.strokeStyle='#102034';
        ctx.strokeText(glyph,...label);
        if(givens.has(y*N+x))ctx.fillStyle='#ffdc85';
        ctx.fillText(glyph,...label);
      }
      ctx.restore();
    }

    function drawTrace({event,previous,progress,teams,contact},figures){
      const moving=previous&&progress<1;
      const splitting=event.kind==='split';
      const {contact:trigger,shiftStart,shiftEnd}=timing[event.kind]??timing.land;
      const motions=event.motions;
      if(board.inference&&!mini){
        const landed=event.step-(event.kind==='land'&&progress<trigger?1:0);
        const waiting=landed===event.step&&landed%3===0&&(!splitting||progress<trigger);
        drawRoutes({teams,trace:{landed,waiting}},null,.42);
      }
      const noShift=contact&&contact.type!=='sweep';
      // Only while verifying a point, show the two occupied legs underneath
      // the arrows and beams. This overlay leaves no permanent route marks.
      if(mini&&splitting){
        for(const {team,x,y,feet,split} of figures){
          if(!feet||!split)continue;
          for(const foot of feet)line(ctx,[x,y],mixPoint([x,y],foot,split),teamColor(team)+'59',Math.min(12,64/N));
        }
      }
      const changing=!noShift&&moving&&motions?.length&&progress>=shiftStart&&progress<shiftEnd;
      if(changing){
        const sweep=(progress-shiftStart)/(shiftEnd-shiftStart)*motions.length;
        const index=Math.min(motions.length-1,Math.floor(sweep));
        const baseline=index===0?previous.dots:motions[index-1].dots;
        lastTraceDots=null;
        laserContext.clearRect(0,0,W,H);
        movingLasers(baseline,motions[index],sweep-index);
      }else{
        const shown=previous&&(noShift||moving&&progress<shiftStart)?previous:event;
        if(lastTraceDots!==shown.dots){
          lastTraceDots=shown.dots;
          laserContext.clearRect(0,0,W,H);
          drawLasers(laserContext,new Set(shown.dots));
        }
      }
      ctx.drawImage(verificationLasers,0,0);
      ctx.drawImage(verificationSymbols,0,0,W,H);
      if(!mini)for(const figure of figures)
        drawDance(figure,1,board.inference?costume(figure.team):costumes[figure.side],1);
      if(mini||camera!=='close')for(const {team,side,x,y,split,feet} of figures){
        if(mini){
          drawDanceMarkers(team,x,y,feet,split,board.inference?teamColor(team):colors[side],contact);
          continue;
        }
        const bx=x+(side ? 16 : -16),by=y-29;
        ctx.beginPath();ctx.roundRect(bx-9,by-6,18,12,3);
        ctx.fillStyle=colors[side];ctx.fill();
        ctx.fillStyle='#132233';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 9.5px system-ui';
        ctx.fillText(String(team.id).padStart(2,'0'),bx,by+.2);
      }
      if(contact)markFailure(contact);
    }

    function prepareView(){
      const mid=N/2;
      gridDiagonals=[-1,1].map(sign=>{
        const [ax,ay]=project(mid-.5,mid-sign/2);
        const [bx,by]=project(mid+.5,mid+sign/2);
        return [bx-ax,by-ay];
      });
      const resolution=!mini&&camera==='close'?2:1;
      for(const layer of [still,initial,markers,trailLayer,verificationSymbols]){
        layer.width=W*resolution;
        layer.height=H*resolution;
        layer.getContext('2d').setTransform(resolution,0,0,resolution,0,0);
      }
      prepare();
      prepareClues(resolution);
      const initialContext=initial.getContext('2d');
      initialContext.drawImage(still,0,0,W,H);
      drawSymbols(initialContext);
      const symbols=verificationSymbols.getContext('2d');
      symbols.clearRect(0,0,W,H);
      drawSymbols(symbols,true);
      drawLasers(markers.getContext('2d'),dots);
      trailKey=null;
      lastTraceDots=null;
      previousStatic=undefined;
    }

    function followCamera(state,figures){
      if(mini||camera!=='close')return false;
      let target;
      if(state?.trace){
        const {event,teams}=state.trace;
        target=figures.find(figure=>figure.team.id===(event.team??teams[0].id));
      }else if(state?.performances){
        target=figures.find(figure=>figure.team.id===trackedTeam&&figure.fade>.12);
        if(!target){
          target=figures.reduce((first,figure)=>{
            if(figure.fade<=.12)return first;
            return !first||figure.team.id<first.team.id?figure:first;
          },null)??figures.find(figure=>figure.team.id===trackedTeam)??figures[0];
        }
        trackedTeam=target?.team.id??null;
        target=figures.find(figure=>figure.team.id===state.manualFollow)??target;
      }else trackedTeam=null;
      const targetFrame=target
        ? {x:target.displayX??target.x,y:target.y-57,zoom:Math.min(4.2,Math.max(1.8,N*.38))}
        : {x:focusAnchor[0],y:focusAnchor[1],zoom:1};
      if(state?.trace?.contact){
        const [px,py]=project(...state.trace.contact.point);
        targetFrame.x=lerp(targetFrame.x,px,.42);
        targetFrame.y=lerp(targetFrame.y,py,.52);
      }
      const time=performance.now();
      const blend=focus?1-Math.exp(-Math.min(50,time-cameraTime)/78):1;
      cameraTime=time;
      focus=focus?{
        x:lerp(focus.x,targetFrame.x,blend),
        y:lerp(focus.y,targetFrame.y,blend),
        zoom:lerp(focus.zoom,targetFrame.zoom,blend)
      }:targetFrame;
      const settling=Math.hypot(focus.x-targetFrame.x,focus.y-targetFrame.y)>.28||
        Math.abs(focus.zoom-targetFrame.zoom)>.006;
      if(!settling)focus=targetFrame;
      return settling;
    }

    prepareView();
    resize();
    const observer=new ResizeObserver(resize); observer.observe(canvas);
    function frame(state) {
      if(!width||!height)return;
      if(state?.trace?.event.failure){
        const {failure}=state.trace.event;
        const stop=failureProgress(failure);
        if(state.trace.progress>=stop-1e-8)
          state={...state,trace:{...state.trace,progress:stop,contact:failure}};
      }
      // A held collision can be in the middle of a sweep. Cache the exact
      // pose, not just the event, so rewinding it always clears the overlay.
      const trace=state?.trace;
      const token=trace?.event??state?.team??state?.routes??null;
      if(previousStatic&&previousStatic.token===token&&previousStatic.progress===trace?.progress&&
         previousStatic.before===trace?.previous&&previousStatic.teams===trace?.teams&&!state?.performances)return;
      const figures=state?.trace?traceFigures(state.trace):
        state?.performances?performanceFigures(state.performances):null;
      const settling=followCamera(state,figures);
      previousStatic=!state?.performances&&!settling&&(!trace||trace.progress>=1||trace.contact)
        ?{token,progress:trace?.progress,before:trace?.previous,teams:trace?.teams}:undefined;
      const scale=Math.min(width/W,height/H);
      ctx.resetTransform();
      ctx.clearRect(0,0,width,height);
      const zoom=focus?.zoom??1;
      const x=focus?focusAnchor[0]-focus.x*zoom:0;
      const y=focus?focusAnchor[1]-focus.y*zoom:0;
      ctx.setTransform(scale*zoom,0,0,scale*zoom,(width-W*scale)/2+x*scale,(height-H*scale)/2+y*scale);
      ctx.drawImage(state?.trace?still:initial,0,0,W,H);
      if(state?.routes&&!state.trace)drawRoutes(state.routes,state.team);
      if(!state?.trace)ctx.drawImage(markers,0,0,W,H);
      if(state?.trace){
        drawTrace(state.trace,figures);
        return;
      }
      if(state?.performances){
        if(clues)ctx.drawImage(clues,0,0,W,H);
        drawPerformances(figures);
        return;
      }
      if(clues)ctx.drawImage(clues,0,0,W,H);
    }
    frame.setCamera=next=>{
      if(camera===next)return;
      camera=next;
      focus=null;
      trackedTeam=null;
      prepareView();
    };
    frame.dispose=()=>observer.disconnect();
    return frame;
  }

  root.WaltzStage={create,teamColor,danceBars,failureProgress,actionPhase,shiftEnd};
})(globalThis);
