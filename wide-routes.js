// For a large floor with a small cast, first cover the floor, then fit the
// red pattern to the choreography. These layouts contain no answer or dots.
(function(root){
  const layouts=[
    {"size":9,"routes":[[[6,8],"1100323323","210"],[[4,5],"2233233010","203"],[[1,2],"1101101123","002"],[[3,6],"1012110003","230"],[[3,2],"3223003011","110"],[[0,1],"2221111123","200"],[[5,2],"2321112100","122"],[[2,0],"1112333303","010"],[[5,2],"0121001222","002"],[[2,6],"3223000111","023"]]},
    {"size":10,"routes":[[[1,8],"0321210012","200"],[[8,1],"3303232303","001"],[[6,5],"2121122330","220"],[[8,7],"0323232301","100"],[[6,3],"3230332330","002"],[[6,3],"2221000000","313"],[[2,5],"1033032122","323"],[[3,7],"1100333211","200"],[[9,7],"0300010032","023"],[[1,1],"0322111100","211"]]},
    {"size":11,"routes":[[[8,10],"3333333301","002"],[[6,3],"0300123301","330"],[[8,4],"1001030323","333"],[[5,3],"2321122212","301"],[[9,7],"0123222100","232"],[[2,4],"0323221221","023"],[[7,10],"0330033221","220"],[[9,6],"0103322230","201"],[[6,4],"1033332232","220"],[[2,3],"3030012122","203"]]},
    {"size":12,"routes":[[[8,11],"3003232303","213"],[[5,4],"2123321111","313"],[[1,6],"1003321222","120"],[[11,9],"0033010001","331"],[[2,1],"2100332321","002"],[[0,10],"2103011100","110"],[[4,2],"3221111121","113"],[[11,2],"3010332330","201"],[[8,7],"2211123230","320"],[[10,3],"3330333010","031"]]},
    {"size":13,"routes":[[[3,5],"0322112122","030"],[[8,6],"3321112110","113"],[[2,6],"3230001003","221"],[[0,11],"2103010100","110"],[[5,0],"3223003230","301"],[[5,5],"1001112233","131"],[[6,8],"2232230300","100"],[[12,11],"2300103332","021"],[[12,2],"2332211232","133"],[[7,2],"0032223321","032"],[[11,3],"0103032330","202"],[[6,10],"0112232110","330"]]},
    {"size":9,"routes":[[[6,8],"1100323323","210"],[[4,5],"2233233010","203"],[[6,5],"2300330300","202"],[[3,0],"1212123030","202"],[[0,2],"1103322100","121"],[[0,1],"2221111123","230"],[[5,2],"2321111232","102"],[[0,1],"0112101221","003"],[[5,2],"0121001222","002"],[[2,6],"2300032111","023"]]},
    {"size":10,"routes":[[[9,0],"2323033032","210"],[[6,1],"0111222233","021"],[[2,0],"3322123222","212"],[[9,3],"2322122230","320"],[[2,5],"3212332210","320"],[[3,8],"0001112221","112"],[[5,5],"0100323230","133"],[[5,9],"3010011222","133"],[[0,9],"1101210121","000"],[[5,3],"3003332121","233"]]},
    {"size":11,"routes":[[[2,6],"2233010301","332"],[[9,0],"1223301033","200"],[[4,0],"1122330032","230"],[[2,9],"1111230032","303"],[[8,8],"1212333003","201"],[[4,1],"3321212321","002"],[[3,3],"3230030012","120"],[[8,6],"3211103030","221"],[[7,4],"2230001112","131"],[[5,7],"0323223230","320"]]},
    {"size":12,"routes":[[[4,5],"1222110003","033"],[[8,2],"2101103032","120"],[[4,9],"2323303010","031"],[[11,11],"3330332300","031"],[[0,1],"0121101122","000"],[[8,7],"1122123303","021"],[[11,3],"2223003232","231"],[[4,9],"0330100012","100"],[[1,3],"1033221223","223"],[[1,2],"1121111000","321"]]},
    {"size":13,"routes":[[[9,4],"0111232321","310"],[[2,2],"2211011033","223"],[[4,0],"3321110112","110"],[[2,5],"2233212232","122"],[[1,0],"3212232211","122"],[[5,6],"0322322322","013"],[[11,9],"2123230303","203"],[[11,6],"1233322111","203"],[[8,3],"3011010121","213"],[[8,6],"2330010121","013"],[[0,11],"2111012101","011"],[[4,7],"2211012222","211"]]},
  ];
  const rand=n=>Math.floor(Math.random()*n);
  function shuffled(items){
    const a=items.slice();
    for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
    return a;
  }
  function arrange(layout,rules){
    const {size}=layout,spin=rand(4),mirror=rand(2);
    return shuffled(layout.routes).map(([[x,y],steps,axes],i)=>{
      for(let j=0;j<spin;j++)[x,y]=[size-1-y,x];
      if(mirror)[x,y]=[y,x];
      const moves=Array.from(steps,s=>{
        const d=(Number(s)+spin)%4;
        return mirror?3-d:d;
      });
      const split=Array.from(axes,s=>(spin*2+(mirror?6-Number(s):Number(s)))%4);
      const points=[[x,y]];
      for(const d of moves)points.push(points.at(-1).map((v,j)=>v+rules.deltas[d][j]));
      return {id:i+1,side:i%2,moves,split,points};
    });
  }
  // All movements on a proposed arrow board have known translations. Read
  // occupied vertices from the initial set at the inverse translation so a
  // tentative extra dot can be tested without allocating every shifted board.
  function safePattern(size,rules,dancers,arrows){
    const L=size+1,dots=new Set(),checks=[];
    const slot=([x,y])=>x+size*y;
    for(const t of dancers){
      let x=0,y=0;
      const move=d=>{x=(x+rules.deltas[d][0]+L)%L;y=(y+rules.deltas[d][1]+L)%L;};
      const view=(dx,dy)=>({has:k=>dots.has((k%L-dx+L)%L+L*((Math.floor(k/L)-dy+L)%L))});
      t.moves.forEach((d,i)=>{
        const p=t.points[i+1],arrow=arrows[slot(p)],before=view(x,y);
        checks.push(()=>rules.blocked(before,t.points[i],d)||rules.sweepsLanding(before,p,arrow));
        move(arrow);
        if(i%3===2){
          const axis=t.split[(i-2)/3],after=view(x,y);
          checks.push(()=>rules.splitBlock(after,p,axis)||rules.splitSweep(after,p,axis,arrows));
          for(const foot of rules.splitFeet(p,axis))move(arrows[slot(foot)]);
        }
      });
    }
    for(const dot of shuffled(Array.from({length:L*L},(_,i)=>i))){
      dots.add(dot);
      if(checks.some(hit=>hit()))dots.delete(dot);
    }
    return [...dots];
  }
  // If just one arrow can change while every team still succeeds, that cell
  // must be public on this layout. Other ambiguities need the full solver.
  function necessary(p,rules){
    const {size,arrows,dancers}=p,slot=([x,y])=>x+size*y;
    const uses=arrows.map(()=>new Set());
    for(const t of dancers)t.points.slice(1).forEach((pos,i)=>{
      uses[slot(pos)].add(t);
      if(i%3===2)for(const foot of rules.splitFeet(pos,t.split[(i-2)/3]))uses[slot(foot)].add(t);
    });
    const required=[];
    for(let c=0;c<arrows.length;c++){
      const original=arrows[c];
      for(let d=0;d<4;d++)if(d!==original){
        arrows[c]=d;
        if([...uses[c]].every(t=>!rules.soloTrace(p,t).error)){required.push(c);break;}
      }
      arrows[c]=original;
    }
    return required;
  }
  function candidates({size,teamCount,centerDir},accept){
    const options=layouts.filter(t=>t.size===size&&t.routes.length<=teamCount);
    if(!options.length)return null;
    const rules=createWaltzRules(size),center=root.WaltzInference.centerIndex(size);
    const deadline=Date.now()+3200;
    for(let attempt=0;attempt<24&&Date.now()<deadline;attempt++){
      const dancers=arrange(options[rand(options.length)],rules);
      const arrows=Array.from({length:size*size},()=>rand(4));
      if(centerDir!==undefined)arrows[center]=centerDir;
      const dots=safePattern(size,rules,dancers,arrows);
      const candidate={size,dots,dancers,arrows};
      if(!root.WaltzShort.fillCast(candidate,teamCount))continue;
      candidate.requiredCells=necessary(candidate,rules);
      const result=accept(candidate);
      if(result)return result;
    }
    return null;
  }
  const supports=(size,teamCount)=>layouts.some(t=>t.size===size&&t.routes.length<=teamCount);
  root.WaltzWide={candidates,supports};
})(globalThis);
