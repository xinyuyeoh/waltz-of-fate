(function(root){
  const TAU=2*Math.PI;
  const UP=[0,1,0];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const length=a=>Math.hypot(...a);
  const unit=a=>mul(a,1/(length(a)||1));
  const mix=(a,b,t)=>add(a,mul(sub(b,a),t));
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
  const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
  const color=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const suit=[43,51,64], trousers=[41,49,63], satin=[36,43,56], shirt=[237,233,222], shoes=[27,23,23];
  const skin=[192,131,104], skinLight=[211,156,123], hair=[49,36,32];
  const light=unit([-.55,.85,.67]);
  const circles=new Map();
  const finishes=new WeakMap([[skin,[28,.30]],[skinLight,[28,.30]],[suit,[19,.37]],
    [trousers,[24,.26]],[satin,[32,.63]],[shirt,[20,.2]],[shoes,[47,.63]],[hair,[42,.55]]]);
  const trouserProfile=[[0,.105,.103],[.20,.109,.101],[.46,.092,.088],[.76,.070,.069],
    [1,.057,.056],[1.20,.065,.064],[1.44,.056,.054],[1.71,.040,.041],[2,.031,.034]];
  const pointingLegProfile=[[0,.067,.065],[.36,.060,.062],[.72,.048,.050],[1,.043,.047],
    [1.20,.053,.058],[1.48,.046,.050],[1.76,.029,.034],[2,.022,.027]];
  const sleeveProfile=[[0,.076,.074],[.24,.071,.067],[.56,.061,.054],[.82,.049,.043],
    [1,.041,.040],[1.28,.043,.039],[1.60,.035,.034],[2,.024,.027]];
  const armProfile=[[0,.061,.055],[.20,.054,.052],[.46,.050,.045],[.80,.035,.036],
    [1,.031,.032],[1.29,.036,.034],[1.57,.028,.028],[2,.018,.021]];
  let renderer,meshBuffer=new Float32Array(65536);

  function radialSamples(sides){
    if(!circles.has(sides))circles.set(sides,Array.from({length:sides},(_,index)=>{
      const angle=TAU*index/sides;
      return [Math.cos(angle),Math.sin(angle),Math.cos(angle*6),angle];
    }));
    return circles.get(sides);
  }

  function joint(start,end,hint,upper,lower){
    const delta=sub(end,start);
    const distance=length(delta);
    const axis=distance>.001?mul(delta,1/distance):[0,-1,0];
    const usable=clamp(distance,Math.abs(upper-lower)+.003,upper+lower-.0001);
    const along=(upper*upper-lower*lower+usable*usable)/(2*usable);
    const bend=Math.sqrt(Math.max(0,upper*upper-along*along));
    const plane=sub(hint,mul(axis,dot(hint,axis)));
    const outward=length(plane)>.001?unit(plane):unit(cross(axis,Math.abs(axis[1])>.94?[1,0,0]:UP));
    return add(mix(start,end,along/usable),mul(outward,bend));
  }

  // The same lit meshes are posed for every dance step and camera angle.
  function meshPainter(ctx,origin,scale,pitch,detailed){
    const faces=[];
    const rise=Math.sqrt(1-pitch*pitch);
    const project=([x,y,z])=>[origin[0]+x*scale,origin[1]+(z*pitch-y*rise)*scale];
    const view=[0,pitch,rise];
    renderer??=root.WaltzDancerLighting.create()??false;
    const gpu=renderer&&renderer.available();
    let used=0,transform=null;
    function append(point,normal,pigment,finish){
      if(used+11>meshBuffer.length){
        const grown=new Float32Array(meshBuffer.length*2);
        grown.set(meshBuffer);
        meshBuffer=grown;
      }
      for(const value of point)meshBuffer[used++]=value;
      for(const value of normal)meshBuffer[used++]=value;
      for(const channel of pigment)meshBuffer[used++]=channel/255;
      for(const value of finish)meshBuffer[used++]=value;
    }
    function face(points,material,normals){
      const normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
      if(gpu){
        const finish=finishes.get(material)??[27,.29];
        for(let i=1;i<points.length-1;i++){
          for(const j of [0,i,i+1])append(points[j],normals?.[j]??normal,material,finish);
        }
        return;
      }
      if(dot(normal,view)<=0)return;
      const [gloss,sheen]=finishes.get(material)??[27,.29];
      const half=unit(add(light,view));
      const tint=n=>{
        const value=.61+.43*Math.max(0,dot(n,light))+.09*Math.max(0,dot(n,[.7,.25,-.5]));
        const spec=58*sheen*Math.max(0,dot(n,half))**gloss;
        return 'rgb('+material.map(channel=>Math.min(255,Math.round(channel*value+spec+5))).join(',')+')';
      };
      const smoothNormal=normals?unit(normals.reduce(add,[0,0,0])):normal;
      faces.push({depth:points.reduce((sum,p)=>sum+dot(p,view),0)/points.length,
        points:points.map(project),fill:tint(smoothNormal),
        tones:detailed&&normals?normals.map(tint):null});
    }

    function connectRows(rows,sides,material){
      if(transform)rows=rows.map(row=>row.map(transform));
      const rowNormals=(gpu||detailed)?rows.map((row,r)=>row.map((_,i)=>{
        const around=sub(row[(i+1)%sides],row[(i+sides-1)%sides]);
        const along=sub(rows[Math.min(rows.length-1,r+1)][i],rows[Math.max(0,r-1)][i]);
        return unit(cross(around,along));
      })):null;
      for(let row=1;row<rows.length;row++){
        const previous=rows[row-1],current=rows[row],before=rowNormals?.[row-1],after=rowNormals?.[row];
        for(let i=0;i<sides;i++){
          const j=(i+1)%sides;
          face([previous[i],previous[j],current[j],current[i]],material,
            rowNormals?[before[i],before[j],after[j],after[i]]:undefined);
        }
      }
    }

    function ring(center,axis,radial,radiusX,radiusZ,circle,shape){
      let right=unit(sub(radial,mul(axis,dot(radial,axis))));
      if(length(right)<.01)right=unit(cross(axis,[0,0,1]));
      const depth=cross(axis,right);
      return circle.map(([cos,sin,fold,angle])=>{
        const point=add(center,add(mul(right,cos*radiusX),mul(depth,sin*radiusZ)));
        return shape?shape(point,cos,sin,fold,angle):point;
      });
    }

    function tube(start,end,rings,material,radial,sides=8,shape){
      if(!detailed&&sides>8)sides=Math.max(8,Math.round(sides*.71));
      const circle=radialSamples(sides),axis=unit(sub(end,start));
      const rows=rings.map(([at,rx,rz,pleat=0])=>{
        const center=mix(start,end,at);
        return ring(center,axis,radial,rx,rz,circle,(point,cos,sin,fold,angle)=>{
          const adjusted=add(center,mul(sub(point,center),1+pleat*fold));
          return shape?shape(adjusted,at,cos,sin,angle):adjusted;
        });
      });
      connectRows(rows,sides,material);
    }

    function chain(a,b,c,profile,material,radial){
      const before=unit(sub(b,a)),after=unit(sub(c,b));
      const sides=detailed?12:9,circle=radialSamples(sides);
      const rows=profile.map(([at,rx,rz])=>{
        const center=at<1?mix(a,b,at):mix(b,c,at-1);
        const axis=unit(mix(before,after,smooth((at-.78)/.44)));
        return ring(center,axis,radial,rx,rz,circle);
      });
      connectRows(rows,sides,material);
    }

    function ball(center,width,height,depth,material,right,sides=12,bands=7){
      if(!detailed)bands=Math.max(4,Math.round(bands*.75));
      const rings=[];
      for(let i=0;i<=bands;i++){
        const angle=Math.PI*i/bands;
        const radius=Math.max(.001,Math.sin(angle));
        rings.push([(1-Math.cos(angle))/2,width*radius,depth*radius]);
      }
      tube(add(center,[0,-height,0]),add(center,[0,height,0]),rings,material,right,sides);
    }

    function limb(a,b,r1,r2,material,right){
      tube(a,b,[[0,r1*.7,r1*.7],[.18,r1,r1*.9],[.76,r2*1.12,r2],[1,r2*.78,r2*.78]],material,right);
    }

    function draw(){
      if(gpu){
        renderer.draw(ctx,origin,scale,pitch,rise,detailed,meshBuffer.subarray(0,used));
        return;
      }
      faces.sort((a,b)=>a.depth-b.depth);
      ctx.lineWidth=.30;
      ctx.lineJoin='round';
      for(const {points,fill,tones} of faces){
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
        ctx.closePath();
        const [a,,c]=points;
        if(tones&&Math.hypot(c[0]-a[0],c[1]-a[1])>1.1){
          const gradient=ctx.createLinearGradient(...a,...c);
          gradient.addColorStop(0,tones[0]);
          gradient.addColorStop(.50,fill);
          gradient.addColorStop(1,tones[2]);
          ctx.fillStyle=ctx.strokeStyle=gradient;
        }else ctx.fillStyle=ctx.strokeStyle=fill;
        ctx.fill();
        ctx.stroke();
      }
    }
    return {face,tube,ball,limb,chain,draw,project,transform:fn=>{transform=fn;}};
  }

  const toePivot=.132;
  function rolledPoint(foot,forward,roll,point){
    if(!roll)return point;
    const hinge=add(foot,mul(forward,roll>0?-.040:toePivot));
    const delta=sub(point,hinge),along=dot(delta,forward),height=delta[1];
    const c=Math.cos(roll),s=Math.sin(roll);
    return add(point,add(mul(forward,along*(c-1)-height*s),mul(UP,height*(c-1)+along*s)));
  }

  function human(mesh,pose,palette,partnerLegs){
    const {pelvis,chest,facing,feet,hands,dress,flow,kneeHints,elbowHints,footDirections,footRoll,gaze}=pose;
    const right=[facing[2],0,-facing[0]];
    const lateral=(point,side,distance)=>add(point,mul(right,side*distance));
    const forward=(point,distance)=>add(point,mul(facing,distance));
    const tinted=palette[0], textile=palette[1];
    const torso=dress?tinted:suit;
    const hips=dress?.135:.145;
    const shoulders=dress?.161:.203;

    const legs=[];
    feet.forEach((foot,index)=>{
      const side=index===0?-1:1;
      const hip=lateral(pelvis,side,hips*.62);
      const footFacing=footDirections?.[index]??facing;
      const shoeRight=[footFacing[2],0,-footFacing[0]];
      const roll=footRoll?.[index]??0;
      const rollFoot=point=>rolledPoint(foot,footFacing,roll,point);
      const ankle=rollFoot(add(foot,[0,.065,0]));
      const knee=joint(hip,ankle,kneeHints?.[index]??facing,.46,.44);
      legs.push({hip,knee,ankle});
      if(!dress)mesh.chain(hip,knee,ankle,trouserProfile,trousers,right);
      else mesh.chain(mix(hip,knee,.15),knee,ankle,pointingLegProfile,skinLight,right);
      const shoeCenter=add(add(foot,mul(footFacing,.045)),[0,.034,0]);
      const shoeColor=dress?textile:shoes;
      mesh.tube(add(shoeCenter,mul(UP,-.031)),add(shoeCenter,mul(UP,.020)),
        [[0,.044,.088],[.06,.049,.095],[.18,.05,.096],[.54,.048,.091],[.91,.032,.077],[1,.005,.012]],
        shoeColor,shoeRight,14,rollFoot);
      if(dress){
        const heel=add(add(foot,mul(footFacing,-.024)),[0,.016,0]);
        mesh.limb(rollFoot(add(heel,[0,-.016,0])),rollFoot(add(heel,[0,.036,0])),.009,.021,shoeColor,shoeRight);
      }
    });

    if(dress){
      // The bodice and the skirt meet on the same horizontal waist ring.
      const waist=mix(pelvis,chest,.40);
      const level=(p,y)=>[p[0],y,p[2]];
      const neckline=mix(waist,chest,.65);
      mesh.tube(mix(waist,chest,.36),chest,[[0,.116,.083],[.31,.139,.096],
        [.59,.167,.083],[.74,.169,.073],[.91,.103,.058],[1,.045,.045]],skinLight,right,24);
      mesh.tube(add(waist,mul(UP,-.016)),neckline,
        [[0,.137,.104],[.19,.126,.099],[.43,.138,.106],[.70,.158,.120],[1,.161,.114]],
        tinted,right,32,(p,at,cos,sin)=>{
          const cut=sin>0?-.040*sin:.011*(-sin)*Math.abs(cos);
          return level(p,waist[1]-.016+(neckline[1]-waist[1]+.016)*at+cut*at**4);
        });
      // Drape the cloth over both legs at each height. The hem follows the
      // ankles with a delay, so neither knee pokes through the fabric.
      const spin=pose.spin??0;
      const spread=pose.outside==null?0:clamp((flow-.29)/.59,0,1);
      const outer=footDirections?.[pose.outside]??right;
      const hem=add(waist,mul(UP,pelvis[1]-.61+.105*spread-waist[1]));
      const legAt=(leg,y)=>{
        const [a,b]=y>leg.knee[1]?[leg.hip,leg.knee]:[leg.knee,leg.ankle];
        return mix(a,b,clamp((a[1]-y)/(a[1]-b[1]||1),0,1));
      };
      const toward=unit([partnerLegs[0].hip[0]+partnerLegs[1].hip[0]-2*pelvis[0],0,
        partnerLegs[0].hip[2]+partnerLegs[1].hip[2]-2*pelvis[2]]);
      const proximity=1-smooth((length(sub(partnerLegs[0].hip,pelvis))-.46)/.40);
      mesh.tube(hem,waist,[[0,.303,.292,.10],[.08,.299,.285,.105],
        [.18,.277,.26,.101],[.31,.237,.218,.082],[.45,.195,.18,.065],
        [.57,.17,.155,.043],[.69,.155,.136,.026],[.78,.154,.126,.018],
        [.87,.15,.113,.011],[.96,.137,.105],[1,.13,.101]],tinted,right,48,(p,at,cos,sin,angle)=>{
          const radial=add(mul(right,cos),mul(facing,-sin));
          const flare=Math.abs(spin)*(1-at)**2;
          const lift=.168*Math.max(0,dot(outer,radial))*spread+.094*Math.abs(spin);
          const ripple=Math.sin(7*angle+spin*2.3+at*1.5);
          p=add(p,add(mul(radial,flare*(.133+.031*ripple)),mul(right,-spin*.086*(1-at)**2)));
          const y=p[1]+(.021*Math.sin(angle*5+.78)+lift)*(1-at)**2+.026*flare*ripple;
          const a=legAt(legs[0],y),b=legAt(legs[1],y);
          const width=sub(b,a),middle=mix(a,b,.5);
          const edge=Math.tanh(dot(width,radial)*5);
          const fall=1-smooth((at-.63)/.35);
          const drape=add(sub(middle,waist),mul(width,(.40-.07*spread)*edge));
          const trailing=mul(facing,-.065*flow*(1-at)**2);
          const cloth=level(add(p,add(mul(drape,fall),trailing)),y);
          if(!proximity)return cloth;
          // Let the silk fan away from the partner, with room for his
          // passing knee on the inside of the turn.
          const near=Math.min(dot(legAt(partnerLegs[0],y),toward),dot(legAt(partnerLegs[1],y),toward));
          const lining=Math.max(dot(a,toward),dot(b,toward))+.071;
          const limit=Math.max(lining,dot(pelvis,toward)+.115,near-.105);
          const excess=Math.max(0,dot(cloth,toward)-limit);
          return sub(cloth,mul(toward,excess*proximity));
        });
      mesh.tube(add(waist,[0,-.017,0]),add(waist,[0,.012,0]),
        [[0,.141,.108],[.5,.14,.107],[1,.137,.105]],mix(tinted,textile,.29),right,32);
    }else{
      mesh.tube(pelvis,chest,[[0,.162,.109],[.16,.154,.104],[.35,.141,.092],[.55,.164,.108],
        [.74,.187,.114],[.89,.204,.106],[.96,.149,.087],[1,.071,.066]],torso,right,24);
      const collar=forward(add(chest,[0,-.028,0]),.075);
      const lapel=forward(mix(pelvis,chest,.45),.102);
      mesh.face([lateral(collar,-1,.080),lapel,lateral(collar,1,.080)],shirt);
      const neckline=forward(mix(pelvis,chest,.82),.110);
      for(const side of [-1,1]){
        const outer=lateral(neckline,side,.131),inner=lateral(collar,side,.044);
        const tie=forward(lateral(lapel,side,.021),.011);
        const corners=side===1?[inner,outer,tie]:[outer,inner,tie];
        mesh.face(corners,satin);
        mesh.face([corners[2],corners[1],corners[0]],satin);
        const sideWaist=forward(lateral(add(pelvis,[0,.08,0]),side,.120),-.098);
        const seam=forward(lateral(add(pelvis,[0,.06,0]),side,.016),-.108);
        const flutter=mul(right,-.12*(pose.spin??0));
        const tip=add(forward(lateral(add(pelvis,[0,-.39,0]),side,.117),-.137-flow*.08),flutter);
        const tipInside=add(forward(lateral(add(pelvis,[0,-.36,0]),side,.026),-.14-flow*.08),flutter);
        const sheet=side===1?[sideWaist,seam,tipInside,tip]:[seam,sideWaist,tip,tipInside];
        mesh.face(sheet,suit);
        mesh.face(sheet.slice().reverse(),suit);
      }
      const bow=forward(add(collar,[0,-.031,0]),.021);
      mesh.ball(lateral(bow,1,.022),.027,.012,.012,shoes,right,6);
      mesh.ball(lateral(bow,-1,.022),.027,.012,.012,shoes,right,6);
    }

    hands.forEach((hand,index)=>{
      const side=index===0?-1:1;
      const slope=(index===pose.outside?1:-1)*(pose.shoulderLift??0)+side*(pose.frameSlope??0);
      const shoulder=lateral(add(chest,[0,-.061+slope,0]),side,shoulders);
      mesh.limb(lateral(add(chest,[0,-.057,0]),side,.085),shoulder,
        dress?.063:.082,dress?.054:.066,dress?skinLight:suit,right);
      const cap=dress?.059:.075;
      mesh.ball(shoulder,cap,cap,cap,dress?skinLight:suit,right,12,6);
      const bend=add(mul(right,side),[0,-.85,0]);
      const elbow=joint(shoulder,hand,elbowHints?.[index]??bend,.28,.274);
      const wrist=dress?hand:mix(elbow,hand,.92);
      mesh.chain(shoulder,elbow,wrist,dress?armProfile:sleeveProfile,dress?skinLight:suit,right);
      if(!dress)mesh.limb(wrist,hand,.025,.023,shirt,right);
      const forearm=unit(sub(hand,elbow));
      const soften=index===pose.outside?(pose.headLift??0):0;
      const palmDirection=unit(add(forearm,add(mul(UP,-.39*soften),mul(gaze??facing,.40*soften))));
      const palmSide=unit(cross(palmDirection,cross(right,palmDirection)));
      const palmEnd=add(hand,mul(palmDirection,.042));
      mesh.tube(hand,palmEnd,[[0,.022,.016],[.35,.026,.014],[.91,.023,.012],[1,.020,.011]],
        skinLight,palmSide,10);
      for(const finger of [-1.5,-.5,.5,1.5]){
        const root=add(palmEnd,mul(palmSide,finger*.010));
        const tip=add(root,add(mul(palmDirection,.022+(1.5-Math.abs(finger))*.009),[0,-.004,0]));
        mesh.limb(root,tip,.0058,.0041,skinLight,palmSide);
      }
      const thumbBase=add(mix(hand,palmEnd,.38),mul(palmSide,side*.018));
      const thumbTip=add(thumbBase,add(mul(palmSide,side*.017),mul(palmDirection,.020)));
      mesh.limb(thumbBase,thumbTip,.008,.005,skinLight,palmSide);
    });

    const neck=add(chest,[0,.055,0]);
    const head=add(neck,[0,.096,0]);
    const look=gaze??facing,headRight=[look[2],0,-look[0]];
    const faceForward=(point,distance)=>add(point,mul(look,distance));
    const faceSide=(point,distance)=>add(point,mul(headRight,distance));
    mesh.limb(chest,add(neck,[0,.028,0]),.056,.043,skinLight,right);
    if(pose.headLift){
      const c=Math.cos(pose.headLift),s=Math.sin(pose.headLift);
      mesh.transform(p=>{
        const delta=sub(p,neck),along=dot(delta,look),height=delta[1];
        return add(p,add(mul(look,along*(c-1)-height*s),mul(UP,height*(c-1)+along*s)));
      });
    }
    const jaw=dress?.057:.069;
    mesh.tube(add(head,[0,-.108,0]),add(head,[0,.106,0]),[
      [0,.017,.027],[.07,.034,.044],[.16,jaw*.84,.063],[.28,jaw,.071],[.40,.077,.079],
      [.5,.080,.080],[.6,.077,.080],[.7,.077,.083],[.82,.075,.077],[.91,.058,.065],[1,.016,.024]
    ],skinLight,headRight,32,(p,at,cos,sin)=>{
      const front=Math.max(0,-sin);
      const bridge=Math.exp(-((at-.53)**2)/.017)*Math.exp(-(cos*cos)/.073)*.027;
      const cheeks=Math.exp(-((at-.42)**2)/.013)*Math.exp(-((Math.abs(cos)-.57)**2)/.073)*.010;
      const sockets=Math.exp(-((at-.59)**2)/.004)*Math.exp(-((Math.abs(cos)-.43)**2)/.050)*.007;
      return faceForward(p,front*(bridge+cheeks-sockets));
    });
    mesh.tube(add(head,[0,.036,0]),add(head,[0,.117,0]),[
      [0,.080,.084],[.14,.085,.089],[.35,.083,.092],[.59,.072,.083],[.77,.061,.070],
      [.92,.039,.046],[1,.010,.012]
    ],hair,headRight,36,(p,at,cos,sin,angle)=>{
      const fringe=Math.max(0,-sin);
      const lineHeight=(.023*cos*fringe-.073*Math.max(0,sin)+.006*Math.sin(angle*3+.4))*(1-at)**2.4;
      const strand=.0025*Math.sin(angle*19+at*5+Math.sin(angle*3))*(1-at);
      return add(add(p,[0,lineHeight,0]),mul(unit([p[0]-head[0],0,p[2]-head[2]]),strand));
    });
    if(dress)mesh.ball(add(faceForward(head,-.091),[0,-.013,0]),.047,.038,.039,hair,headRight,16);
    const lip=add(faceForward(head,.074),[0,-.050,0]);
    mesh.ball(lip,.019,.0035,.006,dress?[135,65,63]:[141,86,71],headRight,10);
    mesh.ball(add(lip,[0,-.004,0]),.015,.004,.004,[174,103,89],headRight,10);
    for(const side of [-1,1]){
      const ear=faceSide(add(faceForward(head,-.013),[0,-.013,0]),side*.076);
      mesh.ball(ear,.012,.022,.014,skin,headRight,9);
      mesh.ball(add(ear,mul(look,.010)),.005,.010,.004,[154,90,75],headRight,8);
      const eye=faceSide(add(faceForward(head,.070),[0,.018,0]),side*.032);
      mesh.ball(eye,.013,.0055,.007,[205,186,166],headRight,10);
      mesh.ball(faceForward(eye,.006),.0045,.005,.0025,[54,43,37],headRight,8);
      mesh.ball(faceForward(add(eye,[0,.011,0]),-.001),.0145,.003,.0035,hair,headRight,8);
      if(dress)mesh.ball(faceSide(add(head,[0,-.029,0]),side*.082),.007,.010,.007,shirt,headRight,6);
    }
    mesh.transform(null);
    return legs;
  }

  const axisAt=a=>[Math.sin(a),0,-Math.cos(a)];
  const lateralOf=v=>[v[2],0,-v[0]];
  const pulse=t=>t<=0||t>=1?0:Math.sin(Math.PI*t)**2;
  const coupleBase=(axis,side)=>add(mul(axis,side*.234),mul(lateralOf(axis),side*.061));

  // Mark each shoe's contacts in floor space. Only the free shoe swings
  // around the partner. A planted sole pivots under the turning frame.
  function turningFeet(walk,index,pitch,scale,base,axis,rise){
    const {phase:t,sign,change,advancing,now,startFrame,weightFrame,endFrame}=walk;
    const side=index?1:-1,forward=advancing!==Boolean(index);
    // Looking down the line of dance, index zero is the dancer's right shoe.
    const first=(sign>0)===forward?0:1;
    const sideways=lateralOf(axis);
    const anchor=(frame,j)=>{
      const direction=axisAt(frame.angle);
      const offset=add(coupleBase(direction,side),mul(lateralOf(direction),-side*(j?1:-1)*.074));
      return add(offset,[(frame.x-now.x)/scale,0,(frame.y-now.y)/(pitch*scale)]);
    };
    const one=smooth(t/.30),two=smooth((t-.255)/.395),three=smooth((t-.56)/.405);
    const rolls=[],directions=[];
    const feet=[0,1].map(j=>{
      const opening=j===first;
      const initial=anchor(startFrame,j),final=anchor(endFrame,j);
      const pivot=anchor(weightFrame,j);
      const a=pulse(t/.30),b=pulse((t-.255)/.395),c=pulse((t-.56)/.405);
      const swing=opening?a+c:b;
      let foot=opening?mix(mix(initial,pivot,one),final,three):mix(initial,final,two);
      // On the outer arc the free leg has farther to travel. Clear the
      // partner's shoes on the side step and gather under the same hip.
      const home=add(base,mul(sideways,-side*(j?1:-1)*.074));
      foot=mix(foot,home,swing*(opening?.36:.72));
      foot=add(foot,mul(sideways,-side*(j?1:-1)*(opening?.047:.139)*swing));
      if(sign<0&&!change&&forward&&opening){
        const crossStep=pulse((t-.56)/.44);
        foot=add(foot,add(mul(sideways,-.19*(-side)*crossStep),mul(axis,-side*.095*crossStep)));
      }
      // The board projection can make one tile longer than a real stride.
      // Roll through the sole and limit reach instead of stretching a leg.
      const roll=opening?(forward?.16:-.19)*a-.18*c-.15*pulse((t-.29)/.39):
        -.18*b-.23*pulse((t-.60)/.40);
      rolls.push(roll);
      // Allow the soles to roll through a transfer together, but never
      // lift the next shoe until the preceding one is down.
      const lift=opening?.043*(pulse(t/.29)+pulse((t-.64)/.325)):.056*pulse((t-.29)/.35);
      const delta=sub(foot,home);
      const reach=Math.sqrt(Math.max(.035,.90**2-((index?.878:.888)+rise-.065-lift-.09*Math.abs(roll))**2));
      const distance=length(delta);
      foot=add(home,mul(delta,Math.min(1,reach/(distance||1))));
      const inward=mul(axis,-side);
      const overlap=Math.max(0,dot(sub(foot,base),inward)-.115);
      foot=sub(foot,mul(inward,overlap));
      foot[1]=lift;
      // The stepping foot turns ahead of the hips, then the heel follows.
      const lead=sign*(change?.13:.35)*(opening?(a-.38*c):b);
      directions.push(mul(axisAt(now.angle+lead),-side));
      return foot;
    });
    return {feet,footRoll:rolls,footDirections:directions};
  }

  function closedPoses(angle,walk,pitch,scale){
    // At contact use the same planted stance as the next movement's opening.
    // No remaining shoe roll or body rotation can carry a leg into the shift.
    if(walk?.phase>=1)walk=null;
    const phase=walk?.phase??0;
    const sign=walk?.sign??1;
    const sweep=pulse(phase),turning=walk&&!walk.change;
    const drive=sign*(turning?1:.48);
    const rise=-.032*pulse(phase/.35)+.064*smooth((phase-.15)/.46)*(1-smooth((phase-.69)/.31));
    const axis=axisAt(angle),sideways=lateralOf(axis);
    const frameAxis=axisAt(angle+drive*.15*Math.sin(phase*TAU)*sweep);
    const frameSide=lateralOf(frameAxis);
    const sway=drive*.065*pulse((phase-.13)/.87);
    const swayShift=mul(frameSide,sway);
    const held=add(add(mul(frameSide,.49),swayShift),[0,1.36+rise+sway*.38,0]);
    return [-1,1].map((side,index)=>{
      const dress=index===1;
      const base=coupleBase(axis,side);
      const facing=mul(frameAxis,-side);
      const pelvis=add(base,[0,(dress?.878:.888)+rise,0]);
      const lean=dress?-.038-.033*sweep:.032;
      const chest=add(add(pelvis,swayShift),add(mul(facing,lean),[0,dress?.424:.445,0]));
      const farHand=add(swayShift,add(mul(frameAxis,-side*.105),
        add(mul(frameSide,dress?-.185:-.15),[0,(dress?1.34:1.23)+rise-sway*.38,0])));
      const hands=dress?[held,farHand]:[farHand,held];
      const openElbow=add(mul(frameSide,.72),[0,-.25,0]);
      const frameElbow=add(mul(frameSide,-.85),[0,-.19,0]);
      const elbowHints=dress?[openElbow,frameElbow]:[frameElbow,openElbow];
      const stance=walk?turningFeet(walk,index,pitch,scale,base,axis,rise):{
        feet:[-1,1].map(foot=>add(base,mul(sideways,-side*foot*.074))),
        footRoll:[0,0],footDirections:[facing,facing]
      };
      const gaze=unit(add(facing,mul(frameSide,dress?-.63-.21*sweep:.32)));
      const kneeHints=[-1,1].map(foot=>unit(add(facing,mul(frameSide,-side*foot*.32))));
      return {pelvis,chest,facing,gaze,hands,elbowHints,kneeHints,...stance,dress,
        headLift:(dress?.16:.052)*sweep,spin:drive*.84*pulse((phase-.04)/.96),
        flow:.29+.075*sweep,frameSlope:-side*sway*.20};
    });
  }

  function blendDirection(a,b,t){
    const start=Math.atan2(a[0],a[2]),end=Math.atan2(b[0],b[2]);
    const turn=Math.atan2(Math.sin(end-start),Math.cos(end-start));
    return [Math.sin(start+turn*t),0,Math.cos(start+turn*t)];
  }

  // Open from the nearest side of the hold. Drive the shape from extension,
  // so both legs, the joined hands and the upper body hold until recovery.
  function splitPoses(closed,targets,amount,phase){
    const order=dot(sub(targets[0],targets[1]),closed[0].pelvis)>=0?[0,1]:[1,0];
    const line=unit(sub(targets[order[0]],targets[order[1]]));
    let front=[-line[2],0,line[0]];
    if(front[2]<0)front=mul(front,-1);
    const across=[front[2],0,-front[0]];
    const opening=phase<.5;
    const body=smooth(amount/.96);
    const bloom=smooth((amount-(opening?.09:.03))/(opening?.91:.97));
    const drape=smooth((amount-(opening?.045:0))/(opening?.955:.96));
    const release=Math.sin(Math.PI*amount);
    const column=1-smooth((Math.abs(line[0])-.12)/.26);
    const clasp=add(mul(front,.27-.28*column),[0,1.06+.035*bloom,0]);
    return closed.map((home,index)=>{
      const {dress}=home;
      const target=targets[order[index]],out=unit(target);
      const side=dot(out,across)>0?1:-1;
      const outside=side>0?1:0;
      const pair=(inner,outer)=>outside?[inner,outer]:[outer,inner];
      const openFacing=unit(add(front,mul(out,dress?.23:.13)));
      const facing=blendDirection(home.facing,openFacing,body);
      const right=[openFacing[2],0,-openFacing[0]];
      const hipOffset=mul(right,side*(dress?.135:.145)*.62);

      // Place the tip in the indicated tile. Solve the pelvis from the rolled
      // ankle and the actual thigh + shin length, so even a short horizontal
      // tile cannot fold the pointing knee. Only the supporting knee softens.
      const distance=Math.min(length(target)*.91,Math.max(1.24,length(target)*.56));
      // For a column, offset the tips symmetrically within their squares so
      // the back shoe remains visible beyond the skirt from the front camera.
      const tip=add(mul(out,distance),mul(front,-side*.18*column));
      const pointDir=unit(tip);
      const roll=dress?-.83:-.70;
      const toe=add(tip,mul(pointDir,-toePivot));
      const ankle=rolledPoint(toe,pointDir,roll,add(toe,mul(UP,.065)));
      const height=clamp(.885-.15*Math.max(0,distance-1.30),.815,.885);
      const reach=Math.sqrt(.8999**2-(height-ankle[1])**2);
      // Stagger the hips a little in depth so both dancers read along a column.
      const bias=side*.65*column-.30*Math.sign(out[0]*front[0])*Math.abs(line[2])*(1-column);
      const legAxis=unit(add(out,mul(front,-bias/reach)));
      const hip=add(sub(ankle,mul(legAxis,reach)),mul(UP,height-ankle[1]));
      const base=sub(hip,hipOffset);
      const support=add(sub(base,hipOffset),add(mul(out,-.15),mul(front,-.065)));
      support[1]=0;
      const pelvis=mix(home.pelvis,base,body);
      const feet=pair(support,toe).map((p,i)=>{
        const foot=mix(home.feet[i],p,amount);
        foot[1]+=(i===outside?.009:.006)*release;
        return foot;
      });
      const footDirections=pair(unit(add(front,mul(out,.19))),pointDir)
        .map(v=>blendDirection(home.facing,v,amount));
      // Rise onto the supporting forefoot as the legs pass. Gradually
      // straighten the working knee before contact, then lower onto support.
      const footRoll=pair(-.36*release,roll*amount);
      const movingAnkle=rolledPoint(feet[outside],footDirections[outside],footRoll[outside],
        add(feet[outside],mul(UP,.065)));
      const hipNow=add(pelvis,mul([facing[2],0,-facing[0]],side*(dress?.135:.145)*.62));
      const span=Math.hypot(hipNow[0]-movingAnkle[0],hipNow[2]-movingAnkle[2]);
      const extended=movingAnkle[1]+Math.sqrt(Math.max(0,.8999**2-span**2));
      pelvis[1]+=(extended-pelvis[1])*smooth(amount/.78);
      const tilt=mul(out,(dress?.125:.042)*bloom-.056-.49*Math.max(0,Math.hypot(base[0],base[2])-.57));
      const rib=add(tilt,add(mul(front,-.042*bloom),[0,dress?.428:.45,0]));
      const chest=add(pelvis,mix(sub(home.chest,home.pelvis),rib,body));
      const openGaze=unit(add(mul(out,dress?.94:.78),mul(front,dress?.41:.65)));
      const gaze=blendDirection(home.gaze,openGaze,.52*body+.48*bloom);

      // The free arm unfolds from the shoulder in an arc, finishing after
      // the foot. Keep the connected hands at the same point during the line.
      const shoulderLift=(dress?.036:.017)*bloom;
      const shoulder=add(chest,add(mul(right,side*(dress?.161:.203)),[0,-.061+shoulderLift,0]));
      const elevation=dress?.32+.70*bloom:.08+.26*bloom;
      const sweep=.06+.35*Math.sign(out[0]*front[0])*Math.abs(line[2])*(1-column)+side*.46*column;
      const armAxis=unit(add(mul(out,Math.cos(elevation)),add(mul(front,sweep),mul(UP,Math.sin(elevation)))));
      const reachHand=add(shoulder,mul(armAxis,.546));
      const hands=pair(clasp,reachHand).map((p,i)=>{
        const h=mix(home.hands[i],p,body);
        if(i===outside){
          h[1]-=.23*release;
          return add(h,mul(front,.22*release));
        }
        return h;
      });
      const elbows=pair(add(mul(front,-.65),[0,-.25,0]),add(mul(front,-.29),[0,-.80,0]));
      const elbowHints=elbows.map((v,i)=>mix(home.elbowHints[i],v,body));
      const kneeHints=pair(front,unit(add(out,mul(front,.32))))
        .map((v,i)=>blendDirection(home.kneeHints[i],v,body));
      return {dress,pelvis,chest,facing,gaze,feet,hands,elbowHints,kneeHints,footDirections,
        footRoll,outside,shoulderLift,
        headLift:(dress?.37:.19)*bloom,flow:home.flow+.59*drape};
    });
  }

  function draw(ctx,figure,outfit,fade,zoomScale,view,gridDiagonals){
    const {x,y,angle,walk,feet,split}=figure;
    const pitch=view==='overhead'?.72:.49;
    const origin=[x,y];
    const floorSpan=Math.max(...gridDiagonals.map(([dx,dy])=>Math.hypot(dx,dy/pitch)));
    const shownScale=Math.max(19,floorSpan*.43)*zoomScale;
    const targets=feet?.map(([fx,fy])=>[(fx-(figure.centerX??x))/shownScale,0,(fy-y)/(pitch*shownScale)]);
    const palette=outfit.map((hex,index)=>mix(color(hex),[224,211,195],index===0?.31:.17));
    finishes.set(palette[0],[28,.64]);
    finishes.set(palette[1],[36,.51]);
    const closed=closedPoses(angle,walk,pitch,shownScale);
    const poses=targets&&split>0?splitPoses(closed,targets,split,figure.phase):closed;
    const mesh=meshPainter(ctx,origin,shownScale,pitch,view==='close');
    ctx.save();
    ctx.globalAlpha=fade;
    let partnerLegs;
    for(const pose of poses){
      for(const [index,foot] of pose.feet.entries()){
        const roll=pose.footRoll?.[index]??0;
        const contactPoint=add(foot,mul(pose.footDirections?.[index]??pose.facing,
          roll<0?toePivot*clamp(-roll/.5,0,1):0));
        const [px,py]=mesh.project([contactPoint[0],0,contactPoint[2]]);
        const radius=shownScale*.19;
        const strength=.32*(1-clamp(foot[1]/.16,0,.85));
        ctx.save();
        ctx.translate(px,py);
        ctx.scale(1,.43);
        const contact=ctx.createRadialGradient(0,0,.08*radius,0,0,radius);
        contact.addColorStop(0,`rgba(10,9,17,${strength})`);
        contact.addColorStop(1,'rgba(10,9,17,0)');
        ctx.fillStyle=contact;
        ctx.fillRect(-radius,-radius,2*radius,2*radius);
        ctx.restore();
      }
      partnerLegs=human(mesh,pose,palette,partnerLegs);
    }
    mesh.draw();
    ctx.restore();
  }

  root.WaltzDancers={draw};
})(globalThis);
