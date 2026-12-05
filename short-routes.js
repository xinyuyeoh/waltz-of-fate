(function(root){
  const dirs=[0,1,2,3];
  const rand=n=>Math.floor(Math.random()*n);
  function shuffle(a){
    for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
    return a;
  }
  function transform(layout,turns,mirror){
    const {size}=layout,{deltas}=createWaltzRules(size);
    const direction=d=>{const rotated=(d+turns)%4;return mirror?3-rotated:rotated;};
    const rotate=([x,y],width)=>{
      for(let i=0;i<turns;i++)[x,y]=[width-1-y,x];
      return mirror?[y,x]:[x,y];
    };
    const index=(i,width)=>{
      const [x,y]=rotate([i%width,Math.floor(i/width)],width);
      return x+y*width;
    };
    const arrows=[];
    [...layout.arrows].forEach((d,i)=>{arrows[index(i,size)]=direction(Number(d));});
    const dancers=layout.routes.map(([start,steps,axes],i)=>{
      const points=[rotate(start,size)];
      const moves=Array.from(steps,d=>direction(Number(d)));
      for(const d of moves)points.push(points.at(-1).map((v,j)=>v+deltas[d][j]));
      const split=Array.from(axes,d=>mirror?(6-Number(d)+turns*2)%4:(Number(d)+turns*2)%4);
      return {id:i+1,side:i%2,points,moves,split};
    });
    return {size,arrows,dots:layout.dots.map(i=>index(i,size+1)),dancers,
      core:(layout.core??[]).map(i=>index(i,size)),requiredCells:(layout.requiredCells??[]).map(i=>index(i,size))};
  }

  function varyStarts({size,dots,dancers}){
    const {deltas,blocked}=createWaltzRules(size),initial=new Set(dots);
    const used=new Set(dancers.map(t=>t.points.join('/')));
    for(const team of dancers){
      const [x,y]=team.points[1];
      for(const dir of shuffle(dirs.slice())){
        const [a,b]=deltas[dir],start=[x-a,y-b];
        if(start.some(v=>v<0||v>=size)||blocked(initial,start,dir))continue;
        if(team.points.slice(1).some(([u,v])=>u===start[0]&&v===start[1]))continue;
        const next=[start,...team.points.slice(1)],key=next.join('/');
        if(used.has(key))continue;
        used.delete(team.points.join('/'));used.add(key);
        team.points=next;team.moves[0]=dir;break;
      }
    }
  }
  root.WaltzShort={shuffle,transform,varyStarts};
})(globalThis);
