(function(root){
  // Johann Strauss II, The Blue Danube, Op. 314 (1867), first waltz theme.
  // Public-domain melody, newly arranged here for the stage, without the slow introduction.
  // Historical score: https://www.loc.gov/resource/music.mussm-sm1874-02344/
  // The fixed score clock is shared with the stage. Playback defaults to 44 bars per minute.
  const baseBpm=150, beat=60/baseBpm, bar=3*beat;
  const tracks=[
    {id:'danube',title:'蓝色多瑙河',bpm:132},
    {id:'starlight',title:'星光舞会',bpm:138},
    {id:'coronation',title:'加冕之夜',bpm:144}
  ];
  let track=tracks[0];
  const recordings=new Map();
  // Bass, alternating bass and the three upper notes for the two offbeats.
  const harmony={
    D:[38,45,57,62,66], G:[43,38,55,59,62], A:[45,40,57,61,64],
    A7:[45,40,55,61,64], Em:[40,47,55,59,64], B7:[47,42,57,63,66],
    F7:[42,49,58,61,64], Bm:[47,42,54,59,62], DA:[45,45,57,62,66]
  };
  // Melody in D major, expressed as pitch/duration pairs in quarter-note beats.
  // The first two pickup notes are folded into a single downbeat for the dancers.
  const theme=[
    ['D',62,1,66,1,69,1], ['D',69,2,81,1], ['D',81,2,78,1], ['D',78,2,62,1],
    ['D',62,1,66,1,69,1], ['G',69,2,81,1], ['G',81,2,79,1], ['G',79,2,61,1],
    ['A7',61,1,64,1,71,1],['A7',71,2,83,1],['A7',83,2,79,1],['A7',79,2,61,1],
    ['A7',61,1,64,1,71,1],['D',71,2,83,1], ['D',83,2,78,1], ['D',78,2,62,1],
    ['D',62,1,66,1,69,1], ['G',74,2,83,1], ['G',83,2,79,1], ['G',79,2,62,1],
    ['D',62,1,66,1,69,1], ['A',74,2,85,1], ['A',85,2,81,1], ['A',81,2,64,1],
    ['A7',64,1,67,1,73,1],['A7',73,3],     ['F7',73,1,70,1,71,1],['Bm',78,3],
    ['D',78,1,74,1,66,1], ['D',66,2,64,1], ['A7',71,2,69,1], ['DA',62,1.5,74,.5,74,1]
  ];
  function arrange(index){
    const i=index%theme.length, repeat=index>=theme.length;
    const final=repeat&&i===31;
    const [chord,...line]=final?['D',74,2.6]:theme[i];
    const [root,fifth,...keys]=harmony[chord];
    const bass=i%2===0&&i&&theme[i-1][0]===chord?fifth:root;
    const gain=[1,.96,1.04,1.1][i>>3]*[1.03,.97,1,.93][i%4]*(repeat?1.06:1);
    const events=[];
    const add=(kind,key,on,length,level)=>events.push({kind,key,on,length,level:level*gain});
    // The grounded bass lands on the grid. A slightly early second chord and
    // a lighter third give the upper strings a Viennese lift without clock drift.
    add('pl',bass,0,.98,1.12);
    add('pf',bass,0,1.13,.73);
    add('vc',bass+12,0,.76,.53);
    if(i%4===0||i>=27)add('ti',bass<42?bass+12:bass,0,1.3,i%8===0||final?.61:.33);
    for(const q of [1,2])keys.forEach((key,j)=>{
      const on=q+(q===1?-.055:.01)+j*.009;
      const touch=(q===1?1:.79)*(j===1?.91:1);
      add('va',key,on,.37,.61*touch);
      add('pf',key,on,.38,.29*touch);
      if(j===2)add('sp',key+12,on,.34,.16*touch);
    });
    let on=0;
    for(let j=0;j<line.length;j+=2){
      const key=line[j], length=line[j+1], high=key>=78;
      const short=high&&length===1;
      const accent=on===0?1:.92;
      // Bow attacks give each note a clear front. The opening horn and cello
      // answer the upper violins and flute in alternating registers.
      add('vn',key,on,short?.45:length*.91,accent*(high?.87:1.03));
      add('sp',key,on,short?.36:.57,accent*(high?.49:.39));
      if(high){
        add('fl',key,on,short?.38:length*.76,repeat?.45:.32);
        add('vn',key-12,on,length*.85,.42);
      }else{
        add('hn',key-12,on,length*.90,repeat?.48:.63);
        add('vc',key-12,on,length*.95,.46);
        if(repeat||i>=24)add('fl',key+12,on,length*.82,.37);
      }
      if(final)add('hn',62,0,2.45,.57);
      on+=length;
    }
    // Light upward runs at phrase changes and a more active second pass.
    if(!final&&(i%8===7||repeat&&i%4===1||i===27)){
      [...keys,...keys.map(k=>k+12)].forEach((key,j)=>add('hp',key,j*.5,.85,.33));
    }
    if(repeat&&i%4===3&&i<24){
      [keys[2]+12,keys[1]+12,keys[0]+12].forEach((key,j)=>add('sp',key,.5+j*.5,.30,.24));
    }
    return events.sort((a,b)=>a.on-b.on);
  }
  const bars=Array.from({length:theme.length*2},(_,i)=>arrange(i));
  const pan={vn:-.25,sp:-.34,vc:.26,pl:.12,va:.09,pf:-.05,fl:.20,hp:-.43,hn:.31,ti:0};
  const held=kind=>kind==='vn'||kind==='vc'||kind==='fl'||kind==='hn';
  let context,master,room,section,timer,anchor=0,offset=0,rate=132/baseBpm,through,playing=false,muted=false;
  let endAt=Infinity;
  const bank={};
  const clock=()=>context?context.currentTime:performance.now()/1000;
  const position=()=>playing?offset+Math.max(0,clock()-anchor)*rate:offset;

  async function loadMaster(item){
    try{
      const bytes=Uint8Array.from(atob(root.WaltzMasters[item.id]),c=>c.charCodeAt(0));
      const audio=await context.decodeAudioData(bytes.buffer);
      recordings.set(item.id,root.WaltzRecordings.prepare(context,audio,item.bpm));
    }catch(error){
      console.warn(item.title,error);
      item.unavailable=true;
    }
  }
  async function loadSamples(){
    await Promise.all((root.WaltzSamples||[]).map(async ([kind,key,cents,data])=>{
      try{
        const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        const buffer=await context.decodeAudioData(bytes.buffer);
        (bank[kind]||(bank[kind]=[])).push({key,cents,buffer});
      }catch{/* An unavailable sample can use the neighbouring key or the oscillator fallback. */}
    }));
    for(const notes of Object.values(bank))notes.sort((a,b)=>a.key-b.key);
  }
  function setUpSound(){
    master=context.createGain();
    master.gain.value=muted?0:1;
    const compressor=context.createDynamicsCompressor();
    compressor.threshold.value=-12;
    compressor.knee.value=8;
    compressor.ratio.value=4;
    compressor.attack.value=.004;
    compressor.release.value=.18;
    compressor.connect(master).connect(context.destination);
    const impulse=context.createBuffer(2,Math.floor(context.sampleRate*1.6),context.sampleRate);
    let seed=44873;
    for(let channel=0;channel<2;channel++){
      const signal=impulse.getChannelData(channel);
      for(let i=Math.floor(context.sampleRate*.022);i<signal.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        signal[i]=(seed/2**31-1)*(1-i/signal.length)**4;
      }
    }
    room=context.createConvolver();
    room.buffer=impulse;
    const wet=context.createGain();
    wet.gain.value=.19;
    room.connect(wet).connect(compressor);
    room.dry=compressor;
  }
  function voice({kind,key,level,length},at,elapsed){
    const legato=held(kind), duration=length*beat/rate;
    const release=legato?Math.min(.095,duration*.29):.056;
    const end=duration+release-elapsed;
    if(end<=.01)return;
    let source;
    const notes=bank[kind]||bank.pf;
    if(notes){
      const sample=notes.reduce((a,b)=>Math.abs(a.key-key)<=Math.abs(b.key-key)?a:b);
      source=context.createBufferSource();
      source.buffer=sample.buffer;
      const pitch=2**((key-sample.key-sample.cents/100)/12);
      if(elapsed*pitch>=source.buffer.duration)return;
      source.playbackRate.value=pitch;
      source.start(at,elapsed*pitch);
    }else{
      source=context.createOscillator();
      source.type=legato?'sine':'triangle';
      source.frequency.value=440*2**((key-69)/12);
      level*=.14;
      source.start(at);
    }
    const envelope=context.createGain();
    source.connect(envelope).connect(section.buses[kind]);
    const attack=Math.min(end*.25,legato&&!elapsed?Math.min(.032,duration*.15):.004);
    const volume=envelope.gain;
    volume.setValueAtTime(0,at);
    volume.linearRampToValueAtTime(level*(legato?.85:1),at+attack);
    if(legato&&duration*.48-elapsed>attack)volume.linearRampToValueAtTime(level,at+duration*.48-elapsed);
    volume.linearRampToValueAtTime(level*(legato?.74:.6),at+Math.max(attack,duration-elapsed));
    volume.linearRampToValueAtTime(0,at+end);
    source.stop(at+end);
    section.voices.add(source);
    const group=section;
    source.onended=()=>group.voices.delete(source);
  }
  // Schedule in score beats so a live tempo change never transposes the music.
  // On resume, pick up notes already sounding at their corresponding sample offset.
  function schedule(){
    if(!context)return;
    if(section?.recording){section.recording(context.currentTime);return;}
    const now=context.currentTime, from=Math.max(now,anchor);
    // Do not schedule the next downbeat when demonstrating one action.
    const until=Math.min((offset+(now+.19-anchor)*rate)/beat,endAt/beat-1e-8);
    const first=Math.max(0,Math.floor((through??(offset/beat-4))/3));
    for(let b=first;b*3<until;b++){
      for(const e of bars[b%bars.length]){
        const q=b*3+e.on;
        if(q>=until||through!=null&&q<through)continue;
        const at=anchor+(q*beat-offset)/rate;
        voice(e,Math.max(at,from),Math.max(0,from-at));
      }
    }
    through=until;
  }
  function openSection(){
    through=null;
    if(!context)return;
    const gain=context.createGain();
    gain.gain.setValueAtTime(0,context.currentTime);
    gain.gain.linearRampToValueAtTime(1,Math.max(anchor,context.currentTime)+.012);
    section={gain,buses:{},voices:new Set()};
    const recording=recordings.get(track.id);
    if(recording){
      // The masters already contain their room sound and mastering.
      gain.connect(master);
      section.recording=root.WaltzRecordings.player(context,recording,section,anchor,
        offset/beat,rate*baseBpm,anchor+(endAt-offset)/rate);
      return;
    }
    gain.connect(room.dry);
    gain.connect(room);
    const buses=section.buses;
    for(const [kind,value] of Object.entries(pan)){
      const bus=context.createStereoPanner();
      bus.pan.value=value;
      bus.connect(gain);
      buses[kind]=bus;
    }
  }
  function closeSection(){
    if(!section)return;
    const previous=section, now=context.currentTime;
    const level=previous.gain.gain.value;
    previous.gain.gain.cancelScheduledValues(now);
    previous.gain.gain.setValueAtTime(level,now);
    previous.gain.gain.linearRampToValueAtTime(0,now+.018);
    for(const source of previous.voices)source.stop(now+.02);
    setTimeout(()=>previous.gain.disconnect(),45);
    section=null;
  }
  async function start(at=offset,until=Infinity){
    if(playing)return;
    try{
      if(!context&&root.AudioContext){
        context=new root.AudioContext();
        setUpSound();
        await Promise.all([context.resume(),loadSamples(),...tracks.slice(1).map(loadMaster)]);
        if(track.unavailable)track=tracks[0];
      }else if(context)await context.resume();
    }catch{
      context=null;
      master=null;
    }
    offset=at;
    endAt=until;
    anchor=clock()+.07;
    playing=true;
    openSection();
    schedule();
    if(context)timer=setInterval(schedule,32);
  }
  function stopAt(at){
    offset=at;
    playing=false;
    clearInterval(timer);
    closeSection();
  }
  function stop(reset=false){stopAt(reset?0:position());}
  function changePlayback(next,bpm){
    const newRate=bpm/baseBpm;
    if(!next||next.unavailable||!Number.isFinite(newRate)||newRate<=0)return;
    if(next===track&&newRate===rate)return;
    if(playing){
      offset=position();
      anchor=Math.max(anchor,clock());
      closeSection();
    }
    track=next;
    rate=newRate;
    if(playing){openSection();schedule();}
  }
  function setTempo(bpm){changePlayback(track,bpm);}
  function selectTrack(id){
    const next=tracks.find(item=>item.id===id);
    if(next)changePlayback(next,next.bpm);
  }
  function mute(value){
    muted=value;
    if(master)master.gain.setTargetAtTime(muted?0:1,context.currentTime,.015);
  }
  root.WaltzMusic={tracks,get track(){return track;},selectTrack,start,stop,stopAt,mute,setTempo,position,beat,bar};
})(globalThis);
