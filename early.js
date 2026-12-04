// Only the public arrows, initial dots and first two ordinary landings
// may be used. In particular we never look at the third crossing or split.
(function(root){
  const directions=[0,1,2,3];
  const singleton=mask=>mask!==0&&(mask&(mask-1))===0;

  function enumerator(size,dots,clues){
    const {deltas,blocked,sweepsLanding,shift}=createWaltzRules(size);
    const slot=([x,y])=>y*size+x;
    const inside=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isInteger(v)&&v>=0&&v<size);
    const center=Math.floor((size-1)/2)*(size+1);
    const initial=new Set(dots),shifted=[];
    const given=new Map(Array.isArray(clues)?clues:clues===undefined?[]:[[center,clues]]);
    const choices=cell=>given.has(cell)?[given.get(cell)]:directions;
    return function enumerate(team){
      const points=team.points?.slice(0,3);
      if(points?.length!==3||!points.every(inside))return [];
      const moves=points.slice(1).map(([x,y],i)=>deltas.findIndex(([dx,dy])=>
        points[i][0]+dx===x&&points[i][1]+dy===y));
      if(moves.includes(-1)||blocked(initial,points[0],moves[0]))return [];
      const a=slot(points[1]),b=slot(points[2]),rows=[];
      for(const first of choices(a)){
        if(sweepsLanding(initial,points[1],first))continue;
        const moved=shifted[first]??(shifted[first]=shift(initial,first));
        if(blocked(moved,points[1],moves[1]))continue;
        for(const second of choices(b)){
          if(sweepsLanding(moved,points[2],second))continue;
          const row=[];
          if(!given.has(a))row.push([a,first]);
          if(!given.has(b))row.push([b,second]);
          rows.push(row);
        }
      }
      return rows;
    };
  }

  function prefix(size,dots,team,clues){
    return enumerator(size,dots,clues)(team);
  }

  // Each first-two-step relation has at most 16 rows. Join on matching
  // assignments, not independent direction masks: two cells can be correlated.
  // Four connected relations touch at most five distinct unknown cells.
  function forced(tables,size){
    const values=new Int8Array(size*size).fill(-1),possible=new Uint8Array(size*size);
    const cells=[...new Set(tables.flatMap(t=>t.cells))];
    const upper=new Uint8Array(size*size).fill(15);
    for(const t of tables)for(const [cell,mask] of t.masks)upper[cell]&=mask;
    if(cells.some(c=>!upper[c]))return null;
    let found=false;
    function join(i){
      if(i===tables.length){
        found=true;
        let complete=true;
        for(const c of cells){
          possible[c]|=1<<values[c];
          if(possible[c]!==upper[c])complete=false;
        }
        return complete;
      }
      const t=tables[i];
      const a=t.cells[0],b=t.cells[1],va=values[a],vb=values[b];
      for(const row of t.rows){
        const x=row[0][1],y=row[1]?.[1];
        if((va>=0&&va!==x)||!(upper[a]&(1<<x)))continue;
        if(b!==undefined&&((vb>=0&&vb!==y)||!(upper[b]&(1<<y))))continue;
        values[a]=x;
        if(b!==undefined)values[b]=y;
        if(join(i+1))return true;
        values[a]=va;
        if(b!==undefined)values[b]=vb;
      }
      return false;
    }
    join(0);
    return found?cells.filter(c=>singleton(possible[c])).sort((a,b)=>a-b):null;
  }

  function analyze(size,dots,dancers,clues){
    const enumerate=enumerator(size,dots,clues);
    const relations=new Map();
    let duplicate=null;
    dancers.forEach((team,i)=>{
      const rows=enumerate(team);
      if(!rows[0]?.length)return;
      const cells=rows[0].map(([c])=>c),masks=new Map();
      for(const row of rows)for(const [c,d] of row)masks.set(c,(masks.get(c)||0)|(1<<d));
      const table={id:team.id??i+1,rows,cells,masks};
      // Repeating the same relation never adds information. This also keeps
      // large casts with identical openings from multiplying the search.
      const key=rows.map(row=>row.map(([c,d])=>c*4+d).sort().join(',')).sort().join('/');
      if(!relations.has(key))relations.set(key,table);
      else duplicate??=table;
    });
    const tables=[...relations.values()];
    if(tables.length===1&&duplicate)tables.push(duplicate);
    let best={pair:[],cells:[],joint:[]};
    function consider(group,cells){
      if(!cells?.length)return;
      const joint=cells.filter(c=>!group.some(t=>singleton(t.masks.get(c)||0)));
      if(joint.length>best.joint.length||(joint.length===best.joint.length&&cells.length>best.cells.length)){
        best={pair:group.map(t=>t.id).sort((a,b)=>a-b),cells,joint};
      }
    }
    // Stop at the smallest group size with new deductions. If no smaller
    // group can force anything beyond its individual teams, each new joint
    // cell truly needs every member. Disconnected groups cannot add deductions.
    const neighbors=tables.map(()=>[]);
    let groups=[];
    for(let i=0;i<tables.length;i++)for(let j=i+1;j<tables.length;j++){
      const a=tables[i],b=tables[j];
      if(a.cells.some(c=>b.masks.has(c))){
        neighbors[i].push(j);neighbors[j].push(i);
        groups.push([i,j]);
        consider([a,b],forced([a,b],size));
      }else{
        const cells=[...a.masks,...b.masks].filter(([,m])=>singleton(m)).map(([c])=>c);
        consider([a,b],cells.sort((x,y)=>x-y));
      }
    }
    for(let n=3;n<=4&&!best.joint.length&&groups.length;n++){
      const seen=new Set(),next=[];
      for(const group of groups)for(const i of group)for(const j of neighbors[i]){
        if(group.includes(j))continue;
        const indexes=[...group,j],key=indexes.slice().sort((a,b)=>a-b).join(',');
        if(seen.has(key))continue;
        seen.add(key);
        const members=indexes.map(k=>tables[k]),cells=forced(members,size);
        if(!cells)continue;
        if(n<4)next.push(indexes);
        consider(members,cells);
      }
      groups=next;
    }
    return best;
  }

  root.WaltzEarly={prefix,analyze};
})(globalThis);
