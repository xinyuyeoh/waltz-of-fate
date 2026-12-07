function createWaltzRules(N=10) {
  const lattice = N + 1;
  const deltas = [[0,-1],[1,0],[0,1],[-1,0]];
  const splits = [[1,0],[1,1],[0,1],[-1,1]];
  const key = (x, y) => x + y * lattice;
  const equal = (a,b) => a[0] === b[0] && a[1] === b[1];
  const inside = ([x,y]) => x>=0 && y>=0 && x<N && y<N;
  const hasLaser = (dots,a,b) => dots.has(key(...a)) && dots.has(key(...b));
  const center=([x,y])=>[x+.5,y+.5];
  const label=([x,y])=>String.fromCharCode(65+x)+(y+1);
  const missing=cell=>({type:'missing',cell,point:center(cell),reason:`${label(cell)} 漏填箭头，无法继续平移`});
  const hasArrow=arrow=>Number.isInteger(arrow)&&arrow>=0&&arrow<4;

  // Contacts are in lattice coordinates, including fractional positions during a shift.
  function contact(cell,point,axis){
    const [x,y]=point;
    if(axis==='vertical')return {cell,point,beam:[[x,y-.5],[x,y+.5]]};
    if(axis==='horizontal')return {cell,point,beam:[[x-.5,y],[x+.5,y]]};
    return {cell,point};
  }
  function crossing(from,cell){
    const [x,y]=from,[u,v]=cell;
    return contact(cell,[(x+u+1)/2,(y+v+1)/2],x!==u&&y!==v?null:x!==u?'vertical':'horizontal');
  }

  function blocked(dots,[x,y],dir) {
    if(dir===0) return hasLaser(dots,[x,y],[x+1,y]);
    if(dir===1) return hasLaser(dots,[x+1,y],[x+1,y+1]);
    if(dir===2) return hasLaser(dots,[x,y+1],[x+1,y+1]);
    return hasLaser(dots,[x,y],[x,y+1]);
  }

  const outside=(p,d)=>p.map((v,j)=>v+deltas[d][j]);
  function ports(p,dots=new Set()){
    return inside(p)?[0,1,2,3].filter(d=>!inside(outside(p,d))&&!blocked(dots,p,d)):[];
  }
  function isEntry([from,to]){
    return Array.isArray(from)&&from.length===2&&Array.isArray(to)&&ports(to).some(d=>equal(from,outside(to,d)));
  }

  function dotDelta(_x,_y,direction) {
    return deltas[direction];
  }

  function sweepsLanding(dots,dest,direction) {
    // Both feet have closed inside the landing tile before the shift starts.
    // A one-unit axial translation can enter its interior only through the
    // trailing edge. Points travelling along the outer grid lines stay outside.
    return direction>=0&&blocked(dots,dest,(direction+2)%4);
  }

  function shift(dots,direction) {
    const [dx,dy]=deltas[direction];
    const moved=new Set();
    for(const dot of dots){
      const x=dot%lattice,y=Math.floor(dot/lattice);
      moved.add(key((x+dx+lattice)%lattice,(y+dy+lattice)%lattice));
    }
    return moved;
  }

  function route(board,dancer) {
    let [x,y] = board.starts[dancer.side];
    return [[x,y],...dancer.moves.map(dir=>{
      x+=deltas[dir][0]; y+=deltas[dir][1];
      return [x,y];
    })];
  }

  function land(board,dots,[x,y],dir,submission=false) {
    const [dx,dy]=deltas[dir];
    const dest=[x+dx,y+dy];
    if(!inside(dest)||blocked(dots,[x,y],dir)){
      const reason=inside(dest)?'撞上激光':'舞步越出地台';
      if(!submission)return {reason};
      const hit=crossing([x,y],dest);
      if(!inside(dest))delete hit.beam;
      return {dest,dots,failure:{type:'blocked',...hit,reason:inside(dest)?
        `${label([x,y])} 到 ${label(dest)} 的公共边有激光，不能穿过`:reason}};
    }
    const arrow=board.arrows[dest[1]*N+dest[0]];
    if(submission&&!hasArrow(arrow))return {dest,dots,failure:missing(dest)};
    const swept=sweepsLanding(dots,dest,arrow);
    if(swept&&!submission)return {reason:'落脚后被平移的激光扫到'};
    const result={dest,arrow,dots:arrow>=0?shift(dots,arrow):dots};
    if(swept)result.failure={type:'sweep',...contact(dest,center(dest),arrow%2?'vertical':'horizontal'),
      fraction:.5,reason:`${label(dest)} 落脚后，激光向${'上右下左'[arrow]}平移时扫到舞者的腿`};
    return result;
  }

  function splitFeet([x,y],index) {
    const [dx,dy]=splits[index];
    return [[x+dx,y+dy],[x-dx,y-dy]];
  }

  function splitBarrier(dots,dest,index) {
    const vector=splits[index];
    if(!vector)return {cell:dest,point:center(dest),reason:'缺少双分点地动作'};
    const [dx,dy]=vector,[x,y]=dest,feet=splitFeet(dest,index);
    const outside=feet.find(cell=>!inside(cell));
    if(outside)return {cell:outside,point:crossing(dest,outside).point,reason:'双分点地越出地台'};
    for(let i=0;i<2;i++){
      const cell=feet[i];
      if(dx&&dy){
        if(dots.has(key(Math.max(x,cell[0]),Math.max(y,cell[1]))))
          return {...crossing(dest,cell),reason:'双分点地碰到红点'};
      }else if(blocked(dots,dest,((dx?1:2)+i*2)%4))
        return {...crossing(dest,cell),reason:'双分点地向外时穿过激光'};
    }
    return null;
  }

  function splitBlock(dots,dest,index) {
    return splitBarrier(dots,dest,index)?.reason??null;
  }

  // Work backwards from the planted legs to the original lattice. Doubled
  // coordinates represent both grid vertices and edge midpoints exactly.
  const wrap=value=>(value%lattice+lattice)%lattice;
  function obstacleAt(dots,x2,y2){
    const halfX=x2&1,halfY=y2&1;
    if(halfX&&halfY)return null;
    const x=Math.floor(x2/2),y=Math.floor(y2/2);
    if(!dots.has(key(wrap(x),wrap(y))))return null;
    if(!halfX&&!halfY)return 'point';
    if(!dots.has(key(wrap(x+halfX),wrap(y+halfY))))return null;
    return halfX?'horizontal':'vertical';
  }

  function sweepsSplit(dots,cells,directions,details=false) {
    let dx=0,dy=0;
    for(const direction of directions){
      const [x,y]=deltas[direction];
      dx+=x;dy+=y;
    }
    const distance=Math.max(Math.abs(dx),Math.abs(dy));
    if(!distance)return false;
    // The two legs stay extended from the middle to the opposite toes for
    // the entire translation. The first contact of a moving unit edge with
    // either leg occurs at an endpoint of one of the segments (including
    // collinear contact). With axial/diagonal motion and 0°, 45° or 90° legs,
    // those intersections lie on the half-grid: three centres and the two
    // places where a leg crosses a tile boundary. Include the final instant.
    const [cx,cy]=cells[0];
    for(let tick=1;tick<=2*distance;tick++){
      const tx=tick*dx/distance,ty=tick*dy/distance;
      for(let i=0;i<5;i++){
        const joint=i>=3,cell=cells[joint?i-2:i];
        const x2=1+cell[0]+(joint?cx:cell[0]);
        const y2=1+cell[1]+(joint?cy:cell[1]);
        const obstacle=obstacleAt(dots,x2-tx,y2-ty);
        if(!obstacle)continue;
        if(!details)return true;
        return {...contact(cell,[x2/2,y2/2],obstacle),fraction:tick/(2*distance)};
      }
    }
    return false;
  }

  function splitArrows(feet,arrows) {
    return feet.map(([u,v])=>arrows[v*N+u]).filter(arrow=>arrow>=0);
  }

  function splitSweep(dots,dest,index,arrows) {
    const feet=splitFeet(dest,index);
    return sweepsSplit(dots,[dest,...feet],splitArrows(feet,arrows));
  }

  function pointSplit(board,dots,dest,index,motions,submission=false) {
    const barrier=splitBarrier(dots,dest,index);
    if(barrier){
      if(!submission)return {reason:barrier.reason};
      return {dots,failure:{type:'blocked',...barrier,reason:inside(barrier.cell)?
        `从 ${label(dest)} 向 ${label(barrier.cell)} 点地时，${barrier.reason}`:barrier.reason}};
    }
    const feet=splitFeet(dest,index);
    // Both feet must reach their cells before either arrow can be read.
    if(submission){
      const blank=feet.find(([x,y])=>!hasArrow(board.arrows[y*N+x]));
      if(blank)return {dots,failure:missing(blank)};
    }
    const directions=splitArrows(feet,board.arrows);
    const hit=sweepsSplit(dots,[dest,...feet],directions,submission);
    if(hit&&!submission)return {reason:'双分点地保持伸腿时，红点或激光扫到舞者'};
    for(const direction of directions)dots=shift(dots,direction);
    if(motions&&directions.length)motions.push({directions,dots:[...dots]});
    if(hit){
      const where=equal(hit.point,center(hit.cell))
        ?`${equal(hit.cell,dest)?'中间格':'点地格'} ${label(hit.cell)}`
        :`${label(dest)} 与 ${label(hit.cell)} 之间`;
      return {dots,failure:{type:'sweep',...hit,
        reason:`双分点地尚未收腿，${hit.beam?'激光':'红点'}平移时扫过${where}，碰到舞者的腿`}};
    }
    return {dots};
  }

  function danceTrace(board,team,submission) {
    let dots=new Set(board.dots);
    const start=team.points[0];
    const [dx,dy]=deltas[team.moves[0]];
    let from=[start[0]-dx,start[1]-dy],position=start;
    const event=(step,kind,motions=[])=>({
      team:team.id,step,kind,positions:[position],facingFrom:[from],dots:[...dots],motions
    });
    const initial=event(0,'start');
    const steps=[];
    function fail(action,detail){
      action.failure={step:action.step,kind:action.kind,...detail};
      return {initial,steps,failure:action.failure};
    }
    for(const [index,dir] of team.moves.entries()){
      from=position;
      const landing=land(board,dots,position,dir,submission);
      if(landing.reason)return {error:`第 ${team.id} 组第 ${index+1} 步：${landing.reason}`};
      position=landing.dest;
      dots=landing.dots;
      const landEvent=event(index+1,'land',landing.arrow>=0?[{direction:landing.arrow,dots:[...dots]}]:[]);
      const entry={land:landEvent};
      steps.push(entry);
      if(landing.failure)return fail(landEvent,landing.failure);
      if((index+1)%3===0){
        const motions=[];
        const split=pointSplit(board,dots,position,team.split[Math.floor(index/3)],motions,submission);
        if(split.reason)return {error:`第 ${team.id} 组第 ${index+1} 步：${split.reason}`};
        dots=split.dots;
        entry.split=event(index+1,'split',motions);
        if(split.failure)return fail(entry.split,split.failure);
      }
    }
    if(hasArrow(team.exitDir)){
      from=position;
      position=outside(from,team.exitDir);
      const exit=event(steps.length,'exit');
      steps.at(-1).exit=exit;
      if(!ports(from,dots).includes(team.exitDir)){
        const reason=label(from)+' 离场边界有激光，不能穿过';
        if(!submission)return {error:reason};
        return fail(exit,{type:'blocked',...crossing(from,position),reason});
      }
    }
    return submission?{initial,steps,failure:null}:{initial,steps};
  }

  const soloTrace=(board,team)=>danceTrace(board,team,false);
  const submissionTrace=(board,team)=>danceTrace(board,team,true);

  function check(board,first,second,trace) {
    if(first.side===second.side) return {ok:false,reason:'两队须从不同起点出发'};
    const teams = first.side===0 ? [first,second] : [second,first];
    const pos = board.starts.map(p=>p.slice());
    let dots = new Set(board.dots);
    const final = [];
    function record(team,step,kind,detail,motions) {
      if(trace)trace.push({positions:pos.map(p=>p.slice()),dots:[...dots],team:team?.id,step,kind,detail,motions});
    }
    function fail(team,step,reason) {
      record(team,step,'failure',reason);
      return {ok:false,team:team.id,step,reason};
    }
    record(null,0,'start','初始盘面');
    for(let k=0;k<Math.max(...teams.map(t=>t.moves.length));k++) {
      for(let side=0;side<2;side++) {
        const team=teams[side], dir=team.moves[k];
        if(dir===undefined) continue;
        const step=land(board,dots,pos[side],dir);
        if(step.reason)return fail(team,k+1,step.reason);
        const {dest,arrow}=step;
        pos[side]=dest;
        dots=step.dots;
        const movement=trace&&arrow>=0?[{direction:arrow,dots:[...dots]}]:undefined;
        record(team,k+1,'land',arrow>=0?'落足并平移红点':'落足',movement);
        if((k+1)%3===0){
          const movements=trace?[]:undefined;
          const split=pointSplit(board,dots,dest,team.split[Math.floor(k/3)],movements);
          if(split.reason)return fail(team,k+1,split.reason);
          dots=split.dots;
          record(team,k+1,'split','双分点地后归位',movements);
        }
        if (equal(dest,board.goal)) {
          if(k+1!==team.moves.length) return fail(team,k+1,'提前经过终点');
          final.push(team.id);
          record(team,k+1,'arrival',final.length===1?'率先抵达终点':'随后抵达终点');
        }
      }
    }
    return final.length===2 ? {ok:true,order:final} : {ok:false,reason:'两队都须抵达终点'};
  }

  function footprintCells(board,dancers=board.dancers) {
    const covered=new Set();
    for(const team of dancers){
      const points=route(board,team);
      for(let i=1;i<points.length;i++){
        const marks=i%3===0?[points[i],...splitFeet(points[i],team.split[i/3-1])]:[points[i]];
        for(const [x,y] of marks)covered.add(y*N+x);
      }
    }
    return covered;
  }

  const span=lattice*lattice;
  const laserKey=(a,b)=>Math.min(a,b)*span+Math.max(a,b);
  const laserEnds=laser=>[Math.floor(laser/span),laser%span];
  function finalPattern(dots){
    const present=new Set(dots);
    const lasers=[];
    for(const slot of present){
      const x=slot%lattice,y=Math.floor(slot/lattice);
      if(x<N&&present.has(slot+1))lasers.push(laserKey(slot,slot+1));
      if(y<N&&present.has(slot+lattice))lasers.push(laserKey(slot,slot+lattice));
    }
    return {dots:[...present],lasers};
  }

  function judgeAnswer(board,a,b,drawing){
    const trace=[];
    const pairing=check(board,a,b,trace);
    if(!pairing.ok)return {ok:false,pairingOK:false};
    const expected=finalPattern(trace.at(-1).dots);
    const identical=(actual,wanted)=>{
      const marks=new Set(actual);
      return marks.size===wanted.length&&wanted.every(mark=>marks.has(mark));
    };
    return {ok:identical(drawing.dots,expected.dots)&&identical(drawing.lasers,expected.lasers),
      pairingOK:true,expected};
  }

  function uniquePairs(board,dancers=board.dancers) {
    const first=dancers.filter(team=>team.side===0);
    const second=dancers.filter(team=>team.side===1);
    if(!first.length||first.length!==second.length||first.length+second.length!==dancers.length)return null;
    const matches=[];
    for(const a of first){
      const group=second.flatMap(b=>{
        const result=check(board,a,b);
        return result.ok?[{a,b,result}]:[];
      });
      if(group.length!==1)return null;
      matches.push(group[0]);
    }
    return new Set(matches.map(match=>match.b)).size===second.length?matches:null;
  }

  return {ports,outside,isEntry,N,lattice,deltas,splits,key,blocked,dotDelta,shift,sweepsLanding,route,check,land,splitBlock,splitFeet,splitSweep,pointSplit,soloTrace,submissionTrace,footprintCells,uniquePairs,laserKey,laserEnds,finalPattern,judgeAnswer};
}

if(typeof module!=='undefined'&&module.exports)module.exports=createWaltzRules();
else globalThis.WaltzRules=createWaltzRules();
