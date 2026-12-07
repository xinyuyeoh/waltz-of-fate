(function(){
  const inference=globalThis.WaltzInference;
  const storageKey='waltz-inference-v1';
  let puzzle,previousPuzzleRejected=false;
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved?.ruleVersion===inference.ruleVersion){
      puzzle=inference.build({size:saved.size,maxSteps:saved.maxSteps,routes:saved.dancers.map(t=>t.points),
        initialDots:saved.dots,observedSplits:saved.dancers.map(t=>t.split),
        difficulty:saved.difficulty??'',givens:inference.givens(saved)}).puzzle;
    }
    if(puzzle){puzzle.centerChoice=saved.centerChoice??"";puzzle.density=saved.density;puzzle.disperse=saved.disperse===true;}
    previousPuzzleRejected=!!saved&&!puzzle;
  }catch{previousPuzzleRejected=true;}
  puzzle??=inference.defaultPuzzle();
  const music=globalThis.WaltzMusic;
  const {danceBars}=globalThis.WaltzStage;
  const get=id=>document.getElementById(id);
  const idLabel=id=>String(id).padStart(2,'0');
  const teams=puzzle.dancers.slice();
  const allRoutes={teams,bars:0};
  const tempoControl=get('tempo');
  const trackControl=get('music-track');
  const trackKey='waltz-music-track';
  trackControl.replaceChildren(...music.tracks.map(t=>new Option(t.title+' · '+t.bpm+' BPM',t.id)));
  const danceCue=()=>`《${music.track.title}》 · 三拍一格，所有舞队的路径持续保留`;
  const concurrentControl=get('concurrent-limit');
  let concurrentLimit=Number(concurrentControl.value);
  let tempo=Number(tempoControl.value);
  let totalBars=0;
  const openingCue=()=>`最多 ${concurrentLimit} 队同台，下一队原则上在前队跳到一半时入场`;
  const cameraButtons=[...document.querySelectorAll('[data-camera]')];
  const followControl=get('follow-control');
  const followSelect=get('follow-team');
  let manualFollow=null;
  let camera='audience';
  let stage,overview;
  const glyphs='↑→↓←';
  const coord=(size,i)=>String.fromCharCode(65+i%size)+(Math.floor(i/size)+1);
  function clueLabel(p){
    const pairs=inference.givens(p);
    if(!pairs.length)return '无公开箭头';
    if(pairs.length>1)return `已知 ${pairs.length} 格`;
    const [[cell,dir]]=pairs;
    return `已知 ${coord(p.size,cell)} ${glyphs[dir]}`;
  }
  function rangeLabel({min,max,total}){
    return (min===max?'每队 '+min:'每队 '+min+'–'+max)+' 步 · 合计 '+total+' 步';
  }
  const boardSizeLabel=()=>`${puzzle.size} × ${puzzle.size}`;
  function mountBoards(board=puzzle){
    get('overview-size').textContent=`${clueLabel(puzzle)} · ${boardSizeLabel()}`;
    get('stage-id').textContent=boardSizeLabel();
    stage?.dispose();
    overview?.dispose();
    stage=globalThis.WaltzStage.create(get('floor'),board,{camera});
    overview=globalThis.WaltzStage.create(get('overview-floor'),board,{mini:true});
  }
  let enlarged=null;
  const mapDialog=get('route-map'),mapZoom=get('map-zoom'),mapCanvas=get('map-floor');
  function resizeMap(){
    mapCanvas.style.width=mapZoom.value+'%';
    get('map-scale').textContent=mapZoom.value+'%';
  }
  mapZoom.addEventListener('input',resizeMap);
  get('enlarge-routes').addEventListener('click',()=>{
    mapDialog.showModal();resizeMap();
    enlarged=globalThis.WaltzStage.create(mapCanvas,puzzle,{mini:true,detail:true});
  });
  mapDialog.addEventListener('close',()=>{
    enlarged?.dispose();enlarged=null;
    mapCanvas.width=mapCanvas.height=1;
  });
  function frame(state){
    if(enlarged)enlarged(state?.routes?{routes:state.routes}:null);
    stage(state);
    overview(state);
  }
  mountBoards();
  for(const button of cameraButtons)button.addEventListener('click',()=>{
    camera=button.dataset.camera;
    stage.setCamera(camera);
    for(const choice of cameraButtons)choice.setAttribute('aria-pressed',String(choice===button));
    syncFollowTeams();
  });
  followSelect.addEventListener('change',()=>{
    manualFollow=followSelect.value?Number(followSelect.value):null;
  });

  function syncFollowTeams(){
    const available=!verification&&(phase==='show'||phase==='pause')&&active.length>0;
    followControl.hidden=camera!=='close'||!available;
    if(!available||!active.some(team=>team.id===manualFollow))manualFollow=null;
    const options=active.map(team=>new Option(`${idLabel(team.id)} 号舞队`,String(team.id)));
    followSelect.replaceChildren(new Option('自动跟拍',''),...options);
    followSelect.value=manualFollow===null?'':String(manualFollow);
  }

  const beats=[...document.querySelectorAll('.beats span')];
  const play=get('play');
  const submit=get('submit');
  const edit=get('edit-arrows');
  const goToAnswers=get('go-to-answers');
  const enlarge=get('enlarge-routes');
  const answersButton=get('answers-button');
  const verifyControls=get('verification');
  const verifyTeam=get('verify-team');
  const verifySource=get('verify-source');
  const verifyMine=get('verify-mine');
  const verifyReport=get('verify-report');
  const verifyConflict=get('verify-conflict');
  const verifyCause=get('verify-cause');
  const verifyCompare=get('verify-compare');
  const verifyContinuous=get('verify-continuous');
  const stepwise=get('verify-stepwise');
  const verifyPrev=get('verify-prev');
  const verifyNext=get('verify-next');
  const verifyRestart=get('verify-restart');
  const verifyArrows=get('verify-arrows');
  const verifyExit=get('verify-exit');
  const settingsButton=get('settings-button');
  const seatSelect=get('seat');
  function emptySheet(){
    const arrows=Array(puzzle.size**2).fill(-1);
    for(const [cell,dir] of puzzle.givens)arrows[cell]=dir;
    return {arrows,submitted:false};
  }
  let phase='ready';
  let active=[];

  let verification=null;
  const sheets=Array.from({length:4},emptySheet);
  let seat=0;
  let muted=false;
  let starting=false;
  let paintedBeat=-2;
  let completed=0;
  const roster=[];
  function mountRoster(){
    get('roster').replaceChildren();
    roster.length=0;
    teams.forEach(team=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='team';
      button.style.setProperty('--team-color',globalThis.WaltzStage.teamColor(team));
      button.textContent=idLabel(team.id);
      button.setAttribute('aria-label',`${idLabel(team.id)} 号舞队颜色`);
      button.addEventListener('click',()=>{if(verification)playVerification(team);});
      get('roster').append(button);
      roster.push(button);
    });
    verifyTeam.replaceChildren(...teams.map(team=>new Option(`${idLabel(team.id)} 号舞队`,String(team.id))));
  }
  mountRoster();

  function syncPanel(){
    const sheet=sheets[seat];
    const available=phase!=='ready';
    const revealed=phase==='answer'||Boolean(verification);
    goToAnswers.hidden=!available;
    seatSelect.disabled=!available||starting;
    edit.disabled=!available||starting;
    get('proof-open').disabled=starting;
    verifyMine.hidden=!sheet.submitted||Boolean(verification?.board.submission);
    verifyMine.disabled=starting;
    verifySource.options[0].disabled=!sheet.submitted;
    verifySource.options[0].textContent=`第 ${seat+1} 队作答`;
    edit.textContent=sheet.submitted?'查看作答':'作答与草稿';
    submit.disabled=!available||sheet.submitted||starting;
    submit.textContent=sheet.submitted?'已提交':'提交箭头';
    const expected=puzzle.size**2-puzzle.givens.length;
    get('pair-guide').textContent=available?`${clueLabel(puzzle)}，请填写 ${expected} 格。`:'开演后可边看边填箭头。';
    if(sheet.submitted&&revealed){
      const known=new Map(puzzle.givens);
      const correct=sheet.arrows.filter((arrow,i)=>!known.has(i)&&arrow>=0&&arrow===puzzle.arrows[i]).length;
      const blank=sheet.arrows.filter(arrow=>arrow<0).length;
      get('message').textContent=`答对 ${correct} / ${expected} 个箭头，漏填 ${blank} 格。`;
    }else get('message').textContent=sheet.submitted?'已提交。可随时验证本队作答，退出演示后可继续展演。':'';
    get('roster-title').textContent=verification?'切换验证舞队':'舞队颜色';
    enlarge.hidden=Boolean(verification);
    enlarge.disabled=!available;
    roster.forEach((button,i)=>{
      const id=teams[i].id;
      button.disabled=!verification||starting;
      if(verification)button.setAttribute('aria-pressed',String(verification.teams[0]===teams[i]));
      else button.removeAttribute('aria-pressed');
      button.setAttribute('aria-label',verification?`验证 ${idLabel(id)} 号舞队`:`${idLabel(id)} 号舞队颜色`);
      button.classList.toggle('current',verification?verification.teams[0].id===id:active.includes(teams[i]));
    });
  }

  function describeView(){
    const live=phase==='show'||phase==='pause';
    get('stage-label').textContent=live?'在场舞队':phase==='answer'?'全场路径':'舞台地台';
    get('stage-id').textContent=live?active.map(t=>idLabel(t.id)).join(' · '):phase==='answer'?`${teams.length} 组`:boardSizeLabel();
    get('cue').textContent=live?danceCue():phase==='answer'?'全部路径保留在同一盘面。点击「放大全盘」查看细节。':openingCue();
  }

  goToAnswers.addEventListener('click',()=>edit.disabled?get('answer-heading').focus():edit.focus());
  edit.addEventListener('click',()=>{
    const sheet=sheets[seat];
    WaltzDrawing.open(puzzle,sheet.arrows,{
      title:`第 ${seat+1} 队 · ${sheet.submitted?'我的箭头':'作答与草稿'}`,
      editable:!sheet.submitted,
      result:sheet.submitted&&(phase==='answer'||verification)?puzzle.arrows:null,
      onVerify:sheet.submitted?()=>openVerification('submitted'):null
    });
  });
  function openProof(){
    const sheet=sheets[seat],drawing=get('draw-dialog').open;
    // Use the live sheet. Looking at a deduction never copies it into an answer.
    const editable=phase!=='ready'&&!sheet.submitted&&(!drawing||!get('draw-save').hidden);
    if(editable&&!drawing)WaltzDrawing.prepare(puzzle,sheet.arrows,{editable:true});
    WaltzProofView.open(puzzle,runEngine,{sheet,seat,editable,drawing});
  }
  get('proof-open').addEventListener('click',openProof);
  get('draw-proof').addEventListener('click',openProof);
  submit.addEventListener('click',()=>{
    if(!window.confirm('确认提交本队的正式箭头？草稿中的排除标记不会提交。'))return;
    sheets[seat].submitted=true;
    syncPanel();
  });
  seatSelect.addEventListener('change',()=>{
    seat=Number(seatSelect.value);
    if(verification?.board.submission)openVerification(sheets[seat].submitted?'submitted':'standard');
    else syncPanel();
  });
  answersButton.addEventListener('click',()=>{
    if(verification){
      exitVerification();
      return;
    }
    openVerification(sheets[seat].submitted?'submitted':'standard');
  });
  verifyMine.addEventListener('click',()=>openVerification('submitted'));
  verifySource.addEventListener('change',()=>openVerification(verifySource.value,verification.teams[0]));

  function openVerification(source,selected,comparison=null){
    if(starting)return;
    const submitted=source==='submitted'&&sheets[seat].submitted;
    music.stop();
    const resumeAt=verification?.resumeAt??music.position();
    if(phase==='show')phase='pause';
    const board=submitted?{...puzzle,submission:true,arrows:sheets[seat].arrows.slice()}:puzzle;
    const rules=createWaltzRules(board.size);
    const traces=new Map();
    if(submitted)for(const team of teams)traces.set(team.id,rules.submissionTrace(board,team));
    const failed=teams.filter(team=>traces.get(team.id)?.failure);
    verification={resumeAt,board,rules,traces,comparison,passed:teams.length-failed.length};
    verifySource.value=submitted?'submitted':'standard';
    verifyTeam.replaceChildren(...teams.map(team=>{
      const issue=traces.get(team.id)?.failure;
      const status=issue?issue.type==='missing'?'漏填':`第 ${issue.step} 步冲突`:'通过';
      return new Option(idLabel(team.id)+' 号舞队'+(submitted?' · '+status:''),String(team.id));
    }));
    mountBoards(board);
    playVerification(selected??failed.find(t=>traces.get(t.id).failure.step<=inference.proofSteps)??failed[0]??teams[0],comparison?.index);
  }
  verifyTeam.addEventListener('change',()=>{
    const team=teams.find(item=>item.id===Number(verifyTeam.value));
    if(team)playVerification(team);
  });
  // A boundary counts completed actions, including a separate bar for a split.
  // Seek in the original score so both canvases and the music share one clock.
  function verificationBars(){
    const count=verification.score.length;
    if(verification.done)return count;
    const bars=music.position()/music.bar;
    return Math.min(count,Math.abs(bars-Math.round(bars))<1e-8?Math.round(bars):bars);
  }
  function holdBoundary(boundary){
    const count=verification.score.length;
    const at=Math.max(0,Math.min(count,boundary));
    music.stopAt(Math.min(at,verification.endBar)*music.bar);
    Object.assign(verification,{playing:false,stopAfter:null,done:at===count,lastEvent:null});
    controls();
  }
  function manualStep(direction){
    if(!verification||starting)return;
    const bars=verificationBars();
    const pending=verification.playing?verification.stopAfter:null;
    if(direction>0&&(pending??bars)>=verification.score.length)return;
    stepwise.checked=true;
    if(direction<0){
      holdBoundary((pending??Math.ceil(bars))-1);
      return;
    }
    // A second click during a single action finishes it and starts the next.
    const at=pending??bars;
    music.stopAt(at*music.bar);
    Object.assign(verification,{playing:false,done:false,lastEvent:null,stopAfter:Math.floor(at)+1});
    startVerificationMusic();
  }
  function resumeAutomatic(){
    stepwise.checked=false;
    verification.stopAfter=null;
    verification.lastEvent=null;
    if(verification.done)playVerification(verification.teams[0]);
    else startVerificationMusic();
  }
  stepwise.addEventListener('change',()=>{
    if(stepwise.checked)holdBoundary(Math.floor(verificationBars()));
    else{
      music.stop();
      verification.playing=false;
      resumeAutomatic();
    }
  });
  verifyPrev.addEventListener('click',()=>manualStep(-1));
  verifyNext.addEventListener('click',()=>manualStep(1));
  document.addEventListener('keydown',event=>{
    if(!verification||starting||event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||
      document.querySelector('dialog[open]')||event.target.closest?.('input:not([type=checkbox]),select,textarea,[contenteditable]'))return;
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    if(!event.repeat)manualStep(event.key==='ArrowLeft'?-1:1);
  });

  verifyRestart.addEventListener('click',()=>playVerification(verification.teams[0]));
  verifyExit.addEventListener('click',exitVerification);
  verifyArrows.addEventListener('click',()=>{
    pauseVerification();
    WaltzDrawing.open(puzzle,puzzle.arrows,{title:'标准箭头盘面'});
  });

  function replayAction(index){
    if(starting||!verification)return;
    holdBoundary(index);
    manualStep(1);
  }
  verifyConflict.addEventListener('click',()=>replayAction(verification.score.length-1));
  verifyCause.addEventListener('click',()=>replayAction(verification.cause.index));

  verifyCompare.addEventListener('click',()=>{
    const {board,teams:[team],score,comparison}=verification;
    const index=board.submission?score.length-1:comparison.index;
    openVerification(board.submission?'standard':'submitted',team,{index});
  });

  const cellName=([x,y])=>String.fromCharCode(65+x)+(y+1);
  const actionName=({step,kind})=>kind==="exit"?"离场":`第 ${step} 步${kind==='split'?'双分点地':'移动'}`;
  // A blocked edge can be the consequence of a much earlier shift. Trace back
  // to the start of the current divergence, ignoring differences that cancelled.
  function findDivergence(team,trace,score){
    const {rules,board}=verification;
    const standard=rules.soloTrace(puzzle,team);
    let cause=null;
    for(const [index,action] of score.entries()){
      const {step,kind}=action;
      const event=trace.steps[step-1][kind];
      if(event.failure&&event.failure.type!=='sweep')break;
      const expected=new Set(standard.steps[step-1][kind].dots);
      if(!event.failure&&event.dots.every(dot=>expected.has(dot))){cause=null;continue;}
      if(cause)continue;
      const center=team.points[step];
      const cells=kind==='split'?rules.splitFeet(center,team.split[step/3-1]):[center];
      const changes=cells.flatMap(cell=>{
        const i=cell[1]*board.size+cell[0];
        const actual=board.arrows[i],correct=puzzle.arrows[i];
        return actual===correct?[]:[`${cellName(cell)} 填了 ${'↑→↓←'[actual]}，标准为 ${'↑→↓←'[correct]}`];
      });
      if(changes.length)cause={index,text:`${actionName(action)}时，${changes.join('；')}。从这里起，激光变化与标准演示不同。`};
    }
    return cause;
  }

  function showReview(){
    const {failure,done,passed,cause,teams:solo}=verification;
    if(!verification.board.submission){
      if(verification.comparison){
        verifyReport.dataset.status='playing';
        get('verify-feedback').textContent=`标准答案 · ${idLabel(solo[0].id)} 号舞队 · 对照${actionName(verification.score[verification.comparison.index])}。可切回本队作答重看同一个动作。`;
        verifyConflict.hidden=verifyCause.hidden=true;
        verifyCompare.hidden=false;
        verifyCompare.textContent='重看本队这一步';
      }
      return;
    }
    const stopped=done&&failure;
    verifyCompare.hidden=!stopped;
    verifyCompare.textContent='看标准这一步';
    const title=`第 ${seat+1} 队作答 · ${idLabel(solo[0].id)} 号舞队`;
    const summary=`共 ${passed} / ${teams.length} 组能按原路线跳完`;
    verifyReport.dataset.status=stopped?'failure':done?'pass':'playing';
    const lines=[title+'　'+summary];
    if(stopped){
      lines.push(actionName(failure)+'时暂停。'+failure.reason+'。');
      if(cause)lines.push(cause.text);
    }else if(done)lines.push('本组通过，所有动作都符合展演路线和激光规则。');
    else lines.push('按提交的箭头移动整盘红点和激光，遇到问题自动暂停。');
    get('verify-feedback').textContent=lines.join('\n');
    verifyConflict.hidden=!failure;
    verifyConflict.textContent=stopped?'重演这一步':'演示问题动作';
    verifyCause.hidden=!(stopped&&cause&&cause.index<verification.score.length-1);
    if(!verifyCause.hidden)verifyCause.textContent='回看'+actionName(verification.score[cause.index]);
  }

  async function playVerification(team,compareAt){
    if(starting||!verification)return;
    if(compareAt===undefined)verification.comparison=null;
    const solo={...team,startBar:0};
    const trace=verification.traces.get(team.id)??verification.rules.soloTrace(puzzle,solo);
    if(trace.error){
      exitVerification();
      get('message').textContent=trace.error;
      return;
    }
    music.stop(true);
    const failure=trace.failure??null;
    const actions=danceBars(solo);
    const score=failure?actions.slice(0,actions.findIndex(a=>a.step===failure.step&&a.kind===failure.kind)+1):actions;
    const endBar=failure?score.length-1+WaltzStage.failureProgress(failure):score.length;
    const cause=failure?findDivergence(solo,trace,score):null;
    Object.assign(verification,trace,{
      teams:[solo],score,failure,endBar,cause,playing:false,done:false,lastEvent:null,stopAfter:null
    });
    showReview();
    verifyTeam.value=String(team.id);
    get('stage-label').textContent=verification.board.submission?`第 ${seat+1} 队作答`:'标准答案';
    get('stage-id').textContent=`${idLabel(team.id)} 号舞队`;
    if(compareAt!==undefined)replayAction(compareAt);
    else if(stepwise.checked)holdBoundary(0);
    else await startVerificationMusic();
  }

  async function startVerificationMusic(){
    starting=true;
    controls();
    try{
      const limit=Math.min(verification.stopAfter??Infinity,verification.endBar);
      await music.start(music.position(),limit*music.bar);
      verification.playing=!document.hidden;
      if(!verification.playing)music.stop();
    }finally{
      starting=false;
      controls();
    }
  }

  function exitVerification(){
    if(starting||!verification)return;
    music.stopAt(verification.resumeAt);
    verification=null;
    mountBoards();
    active=[];
    describeView();
    updateProgress(phase==='answer'?totalBars:music.position()/music.bar);
    controls();
    answersButton.focus();
  }

  function pauseVerification(){
    if(!verification.playing)return;
    music.stop();
    verification.playing=false;
    controls();
  }

  const settings=get('settings');
  const teamCount=get('team-count');
  const sizeInput=get('board-size');
  const routeTeam=get('route-team');
  const routeGrid=get('route-grid');
  const routeSplits=get('route-splits');
  const keepLasers=get('keep-lasers');
  const report=get('generate-status');
  const generateRoutes=get('route-generate');
  const disperseInput=get('disperse-clues'),spreadKey=storageKey+'-disperse';
  try{disperseInput.checked=localStorage.getItem(spreadKey)==='1';}catch{}
  disperseInput.addEventListener('change',()=>{
    try{localStorage.setItem(spreadKey,disperseInput.checked?'1':'0');}catch{}
    updateLimits();
  });
  const centerInput=get('center-dir'),clueInput=get('clue-count');
  const limitInput=get('max-steps');
  limitInput.oninput=()=>{clearReport();showRoute();};
  let routes,draftSplits,draftSize,draftDots,draftPuzzle,task;
  const difficulty=get('difficulty');
  const searches=new Map();
  function describeLevel(){
    get('level-hint').textContent=({
      '':'只看前 5 步，不限制推理层数。选择分档后，程序会逐格核对推理难度。',
      intro:'每次只需假设一个格子的方向。可以合看多队舞步，也可以沿用已经确定的箭头。',
      easy:'全题最少需要 3 次双层推理，其余均为单层。双层指假设 A 后，还要在此条件下尝试 B。',
      medium:'至少需要 4 次双层推理，无三层。只按每队前 5 步评定。',
      hard:'至少有一次必须在 A、B 两个假设下再尝试 C。最多三层。'
    })[difficulty.value];
  }
  difficulty.addEventListener('change',()=>{clearReport();describeLevel();});
  const gradeLabel=p=>p.grade?' · '+WaltzDifficulty.summary(p.grade):'';
  const pinCenter=()=>clueInput.valueAsNumber>0&&centerInput.value!=='';
  const chosenCenter=()=>pinCenter()&&centerInput.value!=='pin'?Number(centerInput.value):undefined;
  function matchesClues(p){
    if(!p||p.givens.length!==clueInput.valueAsNumber)return false;
    if(!pinCenter())return true;
    const dir=new Map(p.givens).get(inference.centerIndex(draftSize));
    return dir!==undefined&&(chosenCenter()===undefined||chosenCenter()===dir);
  }
  function densityReport(p){
    const d=p.density;
    if(!d)return '';
    const total=d.blocked+d.difficulty+d.unknown;
    const change=p.dots.length-d.start;
    const result=d.complete?'保持当前编排、箭头和推理要求时，已无法单独再加一个红点。':
      `还有 ${d.unknown} 个位置未能完成推理校验，暂不能确认是否还可加点。`;
    const summary=change?`从 ${d.start} 个增至 ${p.dots.length} 个（净增 ${change}）。`:'';
    const slots=(p.size+1)**2;
    return `\n红点占 ${p.dots.length} / ${slots} 个位置（${Math.round(100*p.dots.length/slots)}%）。${summary}共搜索和复核 ${d.rounds} 轮。剩余 ${total} 个空位中，${d.blocked} 个会妨碍舞步或进出场，${d.difficulty} 个不符合推理要求。${result}其他编排仍可能容纳更多红点。\n`;
  }
  function clueReport(p){
    const cells=p.givens.map(([i])=>i);
    const plan=WaltzGraded.planner(p),first=plan.single(cells);
    const names=cells.length&&cells.length<=12?'公开 '+cells.map(i=>coord(p.size,i)).join('、')+'。':'';
    const hard=cells.length?'逐个暂时隐藏公开箭头，有 '+(cells.length-plan.readilyRecovered(cells))+' / '+cells.length+' 格无法靠单层推理补回。':'';
    const e=first.early,help=e.direct.map(s=>{
      const teams=WaltzDifficulty.evidence(s).pair.map(idLabel).join('、');
      return coord(p.size,s.cell)+'（'+teams+' 号）';
    });
    const start='只看各队第 1 步可直接确定 '+e.one+' 格，看到第 2 步累计可直接确定 '+e.direct.length+' 格。';
    const follow=e.path.length>e.direct.length?'沿用这些结论，仍只看前两步可推到 '+e.path.length+' 格。':'';
    const unlocked=plan.unlocked(cells);
    const growth=unlocked?'其中另有 '+unlocked+' 格需要用到开局结论才能靠单层推理确定。':'';
    let distribution='';
    if(p.disperse&&cells.length>1){
      const d=WaltzGraded.distribution(p.size,cells);
      distribution=`公开箭头分布（左上、右上、左下、右下）为 ${d.regions.join('、')} 格。最密的 3×3 有 ${d.peak} 格，上下左右相邻 ${d.adjacent} 对，最大连片 ${d.largest} 格。`+
        (d.excess?'本次未完全达到四区或局部分布目标。':'已达到四区和 3×3 分布目标。')+'\n';
    }
    return distribution+start+(e.direct.length<2?'本题未达到开局直推多格的目标。':'')+(help.length?'开局可看 '+help.join('，')+'。':'')+follow+
      '看到第 5 步，单层推理可累计确定 '+first.rounds.size+' / '+(p.size*p.size-cells.length)+' 个待填格。'+growth+names+hard;
  }
  function updatePicker(index=0){
    routeTeam.replaceChildren(...routes.map((_,i)=>new Option(`第 ${i+1} 组`,String(i))));
    routeTeam.value=String(Math.min(index,routes.length-1));
  }
  function clearReport(){report.textContent='';}
  function updateLimits(){
    const count=clueInput.valueAsNumber,max=inference.maxClues(draftSize);
    clueInput.max=String(max);
    centerInput.disabled=!(count>0);
    disperseInput.disabled=!(count>=2&&count<=max);
    const target=WaltzGraded.distribution(draftSize,[],Number.isInteger(count)?count:0);
    get('disperse-hint').textContent=disperseInput.disabled?'公开至少 2 格时可选。':
      `仅影响下次自动出题。勾选后尽量每区 ${target.low}–${target.high} 格，每个 3×3 最多 ${target.limit} 格，减少上下左右相邻。${draftSize%2?'中间行归上区，中间列归左区。':''}`;
    const i=inference.centerIndex(draftSize);
    const remaining=clueInput.validity.valid?`本题需填 ${draftSize**2-count} 格。`:'';
    get('clue-hint').textContent=`可设 0–${max} 格。自动出题优先公开难推、能帮助推出更多格子的箭头。${remaining}`;
    get('center-hint').textContent=centerInput.disabled?'本题不公开箭头。':
      `「不限」由程序选位置。「必给」固定公开 ${coord(draftSize,i)}，方向自动。选方向也会公开该格，占用 1 个名额。`;
    const steps=routes.map(path=>path.length);
    const stats=inference.travel(draftTeams());
    const missing=steps.filter(n=>n<inference.minSteps).length;
    get('draft-summary').textContent=`路线草稿 · ${routes.length} 组 · ${draftDots?draftDots.length+' 个初始红点':'红点待生成'} · ${missing?missing+' 组不足 5 步':rangeLabel(stats)}`;
    get('route-lengths').replaceChildren(...steps.map((n,i)=>{
      const b=document.createElement('button');
      b.type='button';b.className='quiet';b.textContent=idLabel(i+1)+' 号 · '+(n?n+' 步':'待编排');
      b.setAttribute('aria-pressed',String(i===Number(routeTeam.value)));
      b.onclick=()=>{routeTeam.value=String(i);showRoute();get('route-lengths').children[i].focus({preventScroll:true});};
      return b;
    }));
  }
  clueInput.addEventListener('input',()=>{clearReport();updateLimits();});
  centerInput.addEventListener('change',()=>{clearReport();updateLimits();});
  get('export-routes').addEventListener('click',()=>{
    const selected=verification?.teams[0].id??manualFollow??active[0]?.id;
    WaltzRouteExport.open(puzzle.size,teams,selected,false);
  });
  function draftTeams(){
    const {deltas}=createWaltzRules(draftSize);
    return routes.map((cells,i)=>{
      const points=inference.withEntry(draftSize,cells,draftDots);
      const split=[];
      for(let step=3;step<points.length;step+=3){
        const [x,y]=points[step-1];
        const heading=deltas.findIndex(([dx,dy])=>x+dx===points[step][0]&&y+dy===points[step][1]);
        split.push(draftSplits[i][step/3-1]??inference.splitFor(points[step],heading,draftSize));
      }
      return {id:i+1,points,split};
    });
  }
  get('export-draft').addEventListener('click',()=>{
    WaltzRouteExport.open(draftSize,draftTeams(),Number(routeTeam.value)+1,true,limitInput.valueAsNumber);
  });

  function showRoute(){
    updateLimits();
    const load=inference.traffic(draftSize,draftTeams());
    get('traffic-hint').textContent=load.error??`当前单格最多 ${load.peak} / 5 组。起点、落脚和双分点地都计入，同队重复经过只算一次。`;
    const activeIndex=Number(routeTeam.value),path=routes[activeIndex];
    const visits=new Map(),others=new Set();
    routes.forEach((route,index)=>route.forEach(([x,y],step)=>{
      const key=y*draftSize+x;
      if(index===activeIndex){
        if(!visits.has(key))visits.set(key,[]);
        visits.get(key).push(step+1);
      }else others.add(key);
    }));
    routeGrid.style.setProperty('--board-size',draftSize);
    routeGrid.replaceChildren(...Array.from({length:draftSize**2},(_,i)=>{
      const x=i%draftSize,y=Math.floor(i/draftSize);
      const button=document.createElement('button');
      button.type='button';
      button.className='route-cell';
      const steps=visits.get(i);
      button.classList.toggle('visited',others.has(i));
      button.classList.toggle('over-limit',load.cells[i].size>inference.maxVisitors);
      button.title='共 '+load.cells[i].size+' 组'+(load.cells[i].size?'（'+[...load.cells[i]].join('、')+' 号）':'');
      if(steps){
        button.classList.add('active-route');
        button.textContent=steps.join('/');
      }
      button.setAttribute('aria-label',`第 ${y+1} 行第 ${x+1} 列${steps?`，步骤 ${steps.join('、')}`:''}`);
      button.addEventListener('click',()=>{
        if(!limitInput.reportValidity())return;
        if(path.length>=limitInput.valueAsNumber){report.textContent='已达到本队步数上限，请撤销一步或调高上限。';return;}
        if(!path.length&&!createWaltzRules(draftSize).ports([x,y]).length){report.textContent='第 1 步请选择边缘格。';return;}
        const last=path.at(-1);
        if(last&&Math.abs(last[0]-x)+Math.abs(last[1]-y)!==1){
          report.textContent='请点击与当前最后一格相邻的格子。';
          return;
        }
        const pacing=inference.pacingError([...path,[x,y]]);
        if(pacing){report.textContent=pacing;return;}
        path.push([x,y]);
        clearReport();
        showRoute();
        routeGrid.children[i].focus({preventScroll:true});
      });
      return button;
    }));
    const steps=path.length,remaining=inference.minSteps-steps;
    get('route-hint').textContent=`第 ${activeIndex+1} 组（共 ${routes.length} 组） · 已走 ${steps} 步${remaining>0?'，至少还需 '+remaining+' 步':''}。每队至少 5 步，上限 ${limitInput.value||"待填"} 步，推理最多用到前 5 步。第 1 步从边缘进场并触发箭头，最后一步须落在边缘。手动编排最多直接折返一次，同一格、同一条边最多经过两次。`;
    const splitCount=Math.max(0,Math.floor(path.length/3));
    get('route-split-settings').hidden=!splitCount;
    routeSplits.replaceChildren(...Array.from({length:splitCount},(_,index)=>{
      const label=document.createElement('label');
      const select=document.createElement('select');
      label.textContent=`第 ${(index+1)*3} 步 `;
      select.replaceChildren(new Option('按编排默认轴',''),...[
        '左右','左上／右下','上下','右上／左下'
      ].map((name,orientation)=>new Option(name,String(orientation))));
      select.value=draftSplits[activeIndex][index]??'';
      select.addEventListener('change',()=>{
        draftSplits[activeIndex][index]=select.value===''?null:Number(select.value);
        clearReport();showRoute();
      });
      label.append(select);
      return label;
    }));
    get('route-undo').disabled=get('route-clear').disabled=!path.length;
    keepLasers.disabled=!draftDots;
  }

  settingsButton.addEventListener('click',()=>{
    limitInput.value=puzzle.maxSteps;
    draftSize=sizeInput.value=puzzle.size;
    draftSize=Number(draftSize);
    report.textContent='';
    routes=puzzle.dancers.map(team=>team.points.slice(1).map(point=>[...point]));
    draftSplits=puzzle.dancers.map(team=>team.split.slice());
    draftDots=puzzle.dots;
    keepLasers.checked=true;
    teamCount.value='20';
    centerInput.value=puzzle.centerChoice??'';
    dotHistory.length=0;draftPuzzle=puzzle;resetDots();
    difficulty.value=puzzle.difficulty??'';describeLevel();
    clueInput.value=String(puzzle.givens.length);
    updatePicker();
    get('current-puzzle').textContent=`当前题目 ${boardSizeLabel()} · ${teams.length} 组舞者 · 单格最多 ${inference.traffic(puzzle.size,teams).peak} / 5 组 · ${puzzle.dots.length} 个红点 · ${clueLabel(puzzle)} · ${rangeLabel(inference.travel(puzzle.dancers))}${gradeLabel(puzzle)}。${densityReport(puzzle)}${clueReport(puzzle)}`;
    showRoute();
    settings.showModal();
    settings.scrollTop=0;
  });
  sizeInput.addEventListener('change',()=>{
    if(!sizeInput.checkValidity())return;
    const next=Number(sizeInput.value);
    if(next===draftSize)return;
    draftSize=next;
    routes=routes.map(path=>{
      const outside=path.findIndex(([x,y])=>x>=next||y>=next);
      return outside<0?path:path.slice(0,outside);
    });
    draftSplits=draftSplits.map((split,i)=>split.slice(0,Math.max(0,Math.floor(routes[i].length/3))));
    clearReport();draftPuzzle=null;draftDots=null;resetDots();
    if(clueInput.valueAsNumber>inference.maxClues(next))clueInput.value=String(inference.maxClues(next));
    keepLasers.checked=false;
    report.textContent='尺寸已调整。点击「自动出题」重新编排，或手动编辑路线。';
    showRoute();
  });
  keepLasers.addEventListener('change',()=>{clearReport();updateLimits();});
  routeTeam.addEventListener('change',()=>{report.textContent='';showRoute();});
  get('route-undo').addEventListener('click',()=>{
    const i=Number(routeTeam.value);
    routes[i].pop();
    draftSplits[i]=draftSplits[i].slice(0,Math.max(0,Math.floor(routes[i].length/3)));
    clearReport();
    showRoute();
  });
  get('route-clear').addEventListener('click',()=>{
    const i=Number(routeTeam.value);
    routes[i]=[];
    draftSplits[i]=[];
    clearReport();
    showRoute();
  });
  // The same engine runs in a worker on Pages and in the self-contained HTML.
  // Standalone source files opened via file:// cannot import sibling scripts in a worker.
  function runEngine(method,config){
    const modules=[...document.scripts].filter(s=>s.dataset.engine!==undefined||
      /\/(rules|early|short-routes|wide-routes|propagation|generator|difficulty|level-layouts|graded|dot-search|proof-engine)\.js(?:\?|$)/.test(s.src));
    const local=location.protocol==='file:'&&modules.some(s=>s.src);
    if(local||!window.Worker)return {promise:new Promise(resolve=>setTimeout(resolve,0)).then(()=>inference[method](config)),cancel(){}};
    const engine=modules.map(s=>s.src?'importScripts('+JSON.stringify(s.src)+');':s.textContent);
    engine.push('WaltzInference.progress=progress=>postMessage({progress});onmessage=e=>postMessage(WaltzInference[e.data.method](e.data.config));');
    const url=URL.createObjectURL(new Blob([engine.join('\n')],{type:'text/javascript'}));
    let worker;
    try{worker=new Worker(url);}catch(error){URL.revokeObjectURL(url);throw error;}
    let cancel;
    const promise=new Promise((resolve,reject)=>{
      cancel=()=>resolve(null);
      worker.onmessage=e=>{if(e.data?.progress){report.textContent=e.data.progress;return;}resolve(e.data);};
      worker.onerror=e=>reject(new Error(e.message));
      worker.postMessage({method,config});
    }).finally(()=>{worker.terminate();URL.revokeObjectURL(url);});
    return {promise,cancel};
  }
  const editor=get('generate-puzzle');
  settings.addEventListener('close',()=>task?.cancel());
  async function run(method,config){
    editor.inert=true;
    report.textContent=method==='createRound'?'正在寻找前两步就能确定多格的编排，并校验后续推理、难度和唯一解。关闭窗口可取消。':'正在核对路线、唯一解和完整推理。关闭窗口可取消。';
    if(method==='reduceDots')report.textContent='正在检查减点后的原路线，必要时重新编排并校验。';
    if(config.retry)report.textContent='正在重新组合编排，并给复杂推理更多核验时间。关闭窗口可取消。';
    report.scrollIntoView({block:'nearest'});
    try{
      task=runEngine(method,config);
      const result=await task.promise;
      return settings.open?result:null;
    }catch(error){
      console.error(error);report.textContent='出题计算未完成，当前题目已保留。请重试。';
    }finally{task=null;editor.inert=false;}
  }
  generateRoutes.addEventListener('click',async()=>{
    if(task||!editor.reportValidity())return;
    const config={disperse:disperseInput.checked&&!disperseInput.disabled,size:draftSize,maxSteps:limitInput.valueAsNumber,teamCount:Number(teamCount.value),
      difficulty:difficulty.value,pinCenter:pinCenter(),centerDir:chosenCenter(),clueCount:clueInput.valueAsNumber};
    const key=JSON.stringify(config);
    const result=await run('createRound',{...config,avoid:draftDots,retry:searches.get(key)});
    if(!result)return;
    searches.delete(key);
    if(result.retry){
      searches.set(key,result.retry);
      if(searches.size>8)searches.delete(searches.keys().next().value);
    }
    if(result.error){
      report.textContent=result.error;
      if(result.alternative){
        const next={...result.alternative,disperse:config.disperse},more=document.createElement('button');
        more.type='button';more.className='quiet';
        more.textContent=`载入已验证的备选题（公开 ${next.givens.length} 格）`;
        more.onclick=()=>{clueInput.value=String(next.givens.length);loadDraft(next);};
        report.append(document.createElement('br'),more);
      }
      if(result.retry){
        const more=document.createElement('button');
        more.type='button';more.className='quiet';
        more.textContent='保持设置，继续搜索';
        more.onclick=()=>generateRoutes.click();
        report.append(document.createElement('br'),more);
      }
      return;
    }
    loadDraft({...result.puzzle,disperse:config.disperse});
  });
  // Editing a selection never mutates the active round or its draft.
  const dotHistory=[],removed=new Set(),dotCount=get('dot-count'),dotHint=get('dot-hint');
  function resetDots(){
    removed.clear();
    get('dot-undo').hidden=!dotHistory.length;
    get('dot-editor').hidden=!draftPuzzle;
    if(!draftPuzzle)return;
    dotCount.value=draftDots.length;
    drawDots();
  }
  function drawDots(){
    const width=draftSize+1,map=get('dot-map'),on=new Set(draftDots);
    map.style.setProperty('--n',width);
    map.replaceChildren(...Array.from({length:width**2},(_,i)=>{
      const b=document.createElement(on.has(i)?'button':'span');
      if(!on.has(i))return b;
      b.type='button';
      b.setAttribute('aria-pressed',String(removed.has(i)));
      b.setAttribute('aria-label',`第 ${Math.floor(i/width)+1} 行第 ${i%width+1} 列，${removed.has(i)?'恢复':'删除'}红点`);
      b.textContent=removed.has(i)?'×':'●';
      for(const [dir,j] of [['right',i%width<width-1?i+1:-1],['down',i+width]])
        if(!removed.has(i)&&on.has(j)&&!removed.has(j))b.classList.add(dir);
      b.onclick=()=>{
        if(removed.has(i))removed.delete(i);else removed.add(i);
        dotCount.value=draftDots.length-removed.size;drawDots();map.children[i].focus({preventScroll:true});
      };
      return b;
    }));
    const n=dotCount.valueAsNumber;
    dotHint.textContent=`原盘 ${draftDots.length} 点，指定删除 ${removed.size} 点。至少保留 2 点。保持原箭头和公开格，必要时重新编舞。减点后请点「验证并使用」。`;
    get('dot-rebuild').disabled=!Number.isInteger(n)||n<2||n>=draftDots.length||n>draftDots.length-removed.size;
  }
  dotCount.oninput=()=>{removed.clear();drawDots();};
  dotCount.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();get('dot-rebuild').click();}};
  get('dot-reset').onclick=resetDots;
  get('dot-undo').onclick=()=>{
    const previous=dotHistory.pop();if(!previous)return;
    limitInput.value=previous.maxSteps;difficulty.value=previous.difficulty;describeLevel();
    loadDraft(previous,true);
    dotHint.textContent='已恢复到减点前的盘面和路线。';
  };
  get('dot-rebuild').onclick=async()=>{
    if(task||!draftPuzzle||!limitInput.reportValidity())return;
    if(!matchesClues(draftPuzzle)){
      dotHint.textContent='减点会保留当前公开箭头。如要更换公开箭头，请先自动出题。';return;
    }
    if(JSON.stringify(routes)!==JSON.stringify(draftPuzzle.dancers.map(t=>t.points.slice(1)))||
       JSON.stringify(draftSplits)!==JSON.stringify(draftPuzzle.dancers.map(t=>t.split))){
      dotHint.textContent='请先验证并使用手动修改的路线，再打开设置减点。';return;
    }
    const old=draftDots.slice();
    dotHint.textContent='正在尝试减点、重新编排并复核前 5 步…';
    const result=await run('reduceDots',{puzzle:draftPuzzle,count:dotCount.valueAsNumber,remove:[...removed],
      difficulty:difficulty.value,maxSteps:limitInput.valueAsNumber});
    if(!result)return;
    if(result.error){report.textContent=dotHint.textContent=result.error;return;}
    result.puzzle.disperse=draftPuzzle.disperse;
    dotHistory.push(draftPuzzle);
    loadDraft(result.puzzle,true);
    dotHint.textContent=`已从 ${old.length} 点减到 ${draftDots.length} 点，${result.replanned?'已重新编排路线':'沿用原路线'}。已验证前 5 步唯一解。点击「验证并使用」换题。`;
  };
  function loadDraft(next,editingDots=false){
    if(!editingDots)dotHistory.length=0;
    routes=next.dancers.map(team=>team.points.slice(1).map(point=>[...point]));
    draftSplits=next.dancers.map(team=>team.split.slice());
    draftDots=next.dots;
    draftPuzzle=next;resetDots();
    keepLasers.checked=true;
    updatePicker();
    report.textContent=`已生成 ${routes.length} 组，${rangeLabel(inference.travel(next.dancers))}。自动配置 ${next.dots.length} 个红点。最多用到每队前 5 步已验证全盘唯一解，全部舞步均符合激光规则。点击「验证并使用」换题。`;
    report.textContent+=" "+densityReport(next)+clueReport(next);
    const spread=WaltzShort.spread(next);
    report.textContent+=` 全盘单格最多 ${spread.peak} / 5 组（含起点和双分点地）。`;
    if(next.grade){
      report.textContent+=` 本次推理各队用到的步数合计 ${spread.steps} 步，最远用到第 ${spread.last} 步。`;
      const i=next.grade.path.findIndex(s=>s.depth>1);
      report.textContent+=' '+WaltzDifficulty.summary(next.grade)+'。'+(i<0?'':('第 '+(i+1)+' 个待填格首次需要多层推理。'));
    }
    showRoute();
  }
  get('apply-edits').addEventListener('click',()=>editor.requestSubmit());
  editor.addEventListener('submit',async event=>{
    event.preventDefault();
    if(task)return;
    report.scrollIntoView({block:'nearest'});
    if(draftPuzzle&&dotCount.valueAsNumber!==draftDots.length){
      get('dot-editor').open=true;
      dotHint.textContent='还有未验证的减点选择。请点击「减点并重新出题」，或点「恢复选择」保留原红点。';
      dotHint.scrollIntoView({block:'nearest'});return;
    }
    const invalid=routes.findIndex((path,i)=>inference.lengthError([null,...path],i+1,limitInput.valueAsNumber));
    if(invalid!==-1){
      routeTeam.value=String(invalid);
      showRoute();
      report.textContent=inference.lengthError([null,...routes[invalid]],invalid+1,limitInput.valueAsNumber)+' 也可点击「自动出题」生成全部路线。';
      routeTeam.focus();
      return;
    }
    const count=clueInput.valueAsNumber;
    const source=keepLasers.checked?draftPuzzle:null;
    const centerDir=chosenCenter(),sameClues=matchesClues(source);
    const unchanged=sameClues&&JSON.stringify(routes)===JSON.stringify(source.dancers.map(t=>t.points.slice(1)))&&
      JSON.stringify(draftSplits)===JSON.stringify(source.dancers.map(t=>t.split));
    const result=await run('build',{
      size:draftSize,routes,routesAreCells:true,maxSteps:limitInput.valueAsNumber,teamCount:Number(teamCount.value),observedSplits:draftSplits,
      difficulty:difficulty.value,pinCenter:pinCenter(),centerDir,clueCount:count,givens:unchanged?source.givens:undefined,preferredGivens:sameClues?source.givens:undefined,preferred:draftPuzzle?.arrows,
      initialDots:keepLasers.checked?draftDots:undefined,previousDots:draftDots
    });
    if(!result)return;
    if(result.error){
      report.textContent=result.error;
      if(['multiple','coverage'].includes(result.code))report.textContent+=' 可增加公开数量或点击「自动出题」重新出题。';
      return;
    }
    puzzle=result.puzzle;
    if(unchanged&&source.difficulty===puzzle.difficulty)puzzle.density=source.density;
    puzzle.disperse=!!(unchanged&&source.disperse);
    puzzle.centerChoice=pinCenter()?centerInput.value:"";
    teams.splice(0,teams.length,...puzzle.dancers);
    mountBoards();
    mountRoster();
    resetRound();
    get('message').textContent=`新题已通过校验，${rangeLabel(inference.travel(teams))}，${clueLabel(puzzle)}，待填的 ${puzzle.size**2-puzzle.givens.length} 格均可唯一推导${gradeLabel(puzzle)}。`;
    try{localStorage.setItem(storageKey,JSON.stringify({...puzzle,grade:puzzle.grade&&{level:puzzle.grade.level}}));}catch{}
    settings.close();
  });
  get('help').addEventListener('click',()=>get('rules').showModal());
  get('audio').addEventListener('click',event=>{
    muted=!muted;
    music.mute(muted);
    event.currentTarget.textContent=muted?'音乐关':'音乐开';
    event.currentTarget.setAttribute('aria-pressed',String(!muted));
  });
  get('fullscreen').addEventListener('click',async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{get('message').textContent='当前浏览器未允许全屏。';}
  });
  document.addEventListener('fullscreenchange',()=>{
    get('fullscreen').textContent=document.fullscreenElement?'退出全屏':'全屏';
  });

  function planEntrances(currentBar){
    let nextIndex=0;
    let nextBar=0;
    if(currentBar!==undefined){
      nextIndex=teams.findIndex(team=>team.startBar>currentBar+1e-7);
      if(nextIndex===-1)return;
      nextBar=Math.floor(currentBar+1e-7)+1;
    }
    const departures=teams.slice(0,nextIndex).map(team=>team.endBar);
    for(let i=nextIndex;i<teams.length;i++){
      const previous=teams[i-1];
      if(previous){
        const halfway=previous.startBar+Math.ceil(danceBars(previous).length/2);
        nextBar=Math.max(nextBar,halfway);
      }
      const stillOnstage=departures.filter(end=>end>nextBar).sort((a,b)=>a-b);
      if(stillOnstage.length>=concurrentLimit)
        nextBar=stillOnstage[stillOnstage.length-concurrentLimit];
      const team=teams[i];
      team.startBar=nextBar;
      team.endBar=nextBar+danceBars(team).length+2;
      departures.push(team.endBar);
      nextBar++;
    }
    totalBars=Math.max(...departures);
    allRoutes.bars=totalBars;
  }

  function selectMusic(id){
    music.selectTrack(id);
    const track=music.track;
    trackControl.value=track.id;
    tempoControl.value=tempo=track.bpm;
    music.setTempo(tempo);
    get('audio').title=`《${track.title}》 · 3/4 拍 · 原速 ${track.bpm} BPM`;
    if(!verification&&(phase==='show'||phase==='pause'))describeView();
    showTiming();
  }
  trackControl.addEventListener('change',()=>{
    selectMusic(trackControl.value);
    try{localStorage.setItem(trackKey,music.track.id);}catch{}
  });
  function showTiming(){
    get('tempo-value').textContent=`${tempo} BPM`;
    concurrentControl.max=String(teams.length);
    concurrentControl.value=String(concurrentLimit);
    get('concurrent-value').textContent=`${concurrentLimit} 队`;
    tempoControl.setAttribute('aria-valuetext',`每分钟 ${tempo} 拍`);
    concurrentControl.setAttribute('aria-valuetext',`最多 ${concurrentLimit} 队同台`);
  }
  tempoControl.addEventListener('input',()=>{
    tempo=Number(tempoControl.value);
    music.setTempo(tempo);
    showTiming();
  });
  concurrentControl.addEventListener('input',()=>{
    concurrentLimit=Number(concurrentControl.value);
    const currentBar=phase==='ready'?undefined:music.position()/music.bar;
    planEntrances(currentBar);
    if(phase==='ready')get('cue').textContent=openingCue();
    showTiming();
  });

  function controls(){
    get('phase').textContent=verification?'答案演示':{ready:'等待开演',show:'展演中',pause:'已暂停',answer:'箭头作答'}[phase];
    play.textContent=verification
      ?verification.done?'重播本组':verification.playing?'暂停演示':'继续演示'
      :{ready:'开始展演',show:'暂停',pause:'继续展演',answer:'开始新一轮'}[phase];
    play.disabled=answersButton.disabled=verifyTeam.disabled=verifyRestart.disabled=verifyExit.disabled=starting;
    verifyArrows.disabled=stepwise.disabled=verifySource.disabled=starting;
    verifyConflict.disabled=verifyCause.disabled=verifyCompare.disabled=starting;
    verifyReport.hidden=!verification?.board.submission&&!verification?.comparison;
    verifyContinuous.disabled=starting||stepwise.checked;
    verifyRestart.textContent=stepwise.checked?'回到起点':'从头播放';
    trackControl.disabled=starting;
    for(const [i,item] of music.tracks.entries())trackControl.options[i].disabled=!!item.unavailable;
    if(trackControl.value!==music.track.id){
      selectMusic(music.track.id);
      get('music-warning').hidden=false;
      get('music-warning').textContent='所选配乐未能载入，已切换到《蓝色多瑙河》。';
    }
    tempoControl.disabled=phase==='answer'&&!verification;
    concurrentControl.disabled=phase==='answer'||Boolean(verification);
    verifyControls.hidden=!verification;
    get('action-phases').hidden=!verification;
    answersButton.textContent=verification?'退出答案演示':'演示答案';
    answersButton.setAttribute('aria-expanded',String(Boolean(verification)));
    settingsButton.disabled=starting||Boolean(verification)||phase==='show'||phase==='pause';
    syncPanel();
    syncFollowTeams();
  }
  function resetRound(){
    music.stop(true);
    phase='ready';
    active=[];
    completed=0;
    for(let i=0;i<sheets.length;i++)sheets[i]=emptySheet();
    seat=0;
    seatSelect.value='0';
    describeView();
    concurrentLimit=Math.min(concurrentLimit,teams.length);
    planEntrances();
    showTiming();
    get('cue').textContent=openingCue();
    updateProgress(0);
    controls();
  }

  play.addEventListener('click',async()=>{
    if(starting)return;
    if(verification){
      if(verification.playing)pauseVerification();
      else resumeAutomatic();
    }else if(phase==='show'){
      music.stop();
      phase='pause';
    }else if(phase==='answer'){
      if(!window.confirm('开始新一轮会清除本轮作答。继续吗？'))return;
      resetRound();
    }else{
      starting=true;
      controls();
      try{
        await music.start();
        phase=document.hidden?'pause':'show';
        if(phase==='pause')music.stop();
      }finally{
        starting=false;
      }
    }
    controls();
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return;
    if(verification?.playing){
      pauseVerification();
    }else if(phase==='show'){
      music.stop();
      phase='pause';
      controls();
    }
  });
  function updateProgress(bars){
    get('elapsed').style.width=`${Math.min(100,bars/totalBars*100)}%`;
    get('timeline').setAttribute('aria-valuemax',String(teams.length));
    get('timeline').setAttribute('aria-valuenow',String(completed));
    get('timeline').setAttribute('aria-label','全部舞队展演进度');
    get('stage-count').textContent=`已演出 ${completed} / ${teams.length}`;
  }
  function endShow(){
    music.stop();
    completed=teams.length;
    active=[];
    phase='answer';
    updateProgress(totalBars);
    describeView();
    controls();
  }
  function render(){
    if(verification)renderVerification();
    else if(phase==='show'||phase==='pause'){
      const bars=music.position()/music.bar;
      if(bars>=totalBars)endShow();
      else{
        const onstage=teams.filter(team=>team.startBar<=bars&&bars<team.endBar);
        if(onstage.length!==active.length||onstage.some((team,i)=>team!==active[i])){
          active=onstage;
          syncFollowTeams();
          completed=teams.filter(team=>team.endBar<=bars).length;
          describeView();
          syncPanel();
        }
        updateProgress(bars);
        frame({routes:{teams,bars},performances:active.map(team=>({team,local:bars-team.startBar})),manualFollow});
        const beatIndex=phase==='show'?Math.floor((bars+1e-8)*3)%3:-1;
        paintBeats(beatIndex);
      }
    }else{
      frame(phase==='answer'?{routes:allRoutes}:null);
      paintBeats(-1);
    }
    window.requestAnimationFrame(render);
  }

  function arrowsCancel(event){
    const pair=event.motions[0]?.directions;
    return pair?.length===2&&Math.abs(pair[0]-pair[1])===2;
  }

  function showActionPhase(event,progress,initialView,failed){
    const {kind}=event;
    const split=kind==='split';
    const phase=WaltzStage.actionPhase(kind,progress);
    const shifted=progress+1e-8>=WaltzStage.shiftEnd(kind);
    const index=initialView?-1:failed?.type==='sweep'?1:
      phase==='return'||progress>=1?2:phase==='shift'||shifted?1:0;
    const strip=get('action-phases');
    const key=[kind,index,failed?.type,arrowsCancel(event)].join('/');
    if(strip.dataset.state===key)return;
    strip.dataset.state=key;
    const labels=kind==="exit"?["从边缘离场","激光保持不动","完成"]:split?['伸腿点地',arrowsCancel(event)?'保持伸腿，箭头抵消':'保持伸腿，激光移动','收腿归位']:['落脚合步','保持合步，激光移动','完成'];
    [...strip.children].forEach((node,i)=>{
      node.textContent=(i+1)+'　'+labels[i];
      node.classList.toggle('current',i===index);
      node.classList.toggle('collision',i===index&&Boolean(failed));
    });
  }

  function renderVerification(){
    const {steps,initial,teams:solo,score,stopAfter}=verification;
    let bars=verificationBars();
    if(verification.failure&&bars>=verification.endBar-1e-8){
      if(!verification.done)holdBoundary(score.length);
      bars=score.length;
    }else if(stopAfter!==null&&bars>=stopAfter){
      bars=stopAfter;
      holdBoundary(bars);
    }
    if(bars>=score.length&&!verification.done){
      const next=teams.find(team=>team.id===solo[0].id+1);
      if(verification.playing&&!stepwise.checked&&verifyContinuous.checked&&next){
        playVerification(next);
        return;
      }
      holdBoundary(score.length);
    }
    // At rest show the completed action, including its laser shift and prints.
    // At zero the first animation's opening frame is the untouched board.
    const held=stepwise.checked&&!verification.playing&&Number.isInteger(bars);
    const initialView=held&&bars===0;
    const index=Math.min(score.length-1,held&&bars>0?bars-1:Math.floor(bars));
    const {step,kind}=score[index];
    const current=steps[step-1];
    const before=step>1?steps[step-2].split??steps[step-2].land:initial;
    const splitting=kind==='split';
    const event=current[kind];
    const previous=kind==="exit"?(current.split??current.land):splitting?current.land:before;
    const progress=Math.min(bars,verification.endBar)-index;
    showActionPhase(event,progress,initialView,verification.done?event.failure:null);
    const count=initialView?0:index+1;
    verifyPrev.disabled=starting||(!verification.stopAfter&&bars===0);
    verifyNext.disabled=starting||bars>=score.length||(verification.playing&&verification.stopAfter===score.length);
    if(verification.lastEvent!==event||verification.lastHeld!==held||verification.lastCount!==count){
      Object.assign(verification,{lastEvent:event,lastHeld:held,lastCount:count});
      const arrows=event.motions.flatMap(motion=>motion.directions??[motion.direction]);
      const directions=arrows.map(direction=>'↑→↓←'[direction]).join(' 和 ');
      const cancel=arrowsCancel(event);
      const description=event.failure&&event.motions.length===0?
        (event.failure.type==='missing'?'检查落脚格的箭头':'检查展演路线能否通行'):
        kind==="exit"?"从边缘格离场，不再触发箭头":splitting?(cancel?`点地箭头 ${directions} 抵消，盘面保持原位后收腿`:
          `两脚点地触发 ${directions}，保持伸腿，等激光移完再收腿`):
          `落脚合步后，整盘红点和激光平移 ${directions}`;
      get('stage-count').textContent=initialView?'初始盘面':kind==='exit'?'离场':`第 ${step} / ${solo[0].moves.length} 步${splitting?' · 双分点地':''}`;
      get('verify-count').textContent=`动作 ${count} / ${score.length}`;
      get('cue').textContent=initialView?'初始盘面，点击「下一步」演示第一个动作':
        verification.done&&verification.failure?verification.failure.reason:
        verification.done?`${description}。本组演示结束。`:description;
      if(verification.board.submission)showReview();
      const timeline=get('timeline');
      timeline.setAttribute('aria-label','本组答案演示进度');
      timeline.setAttribute('aria-valuemax',String(score.length));
      timeline.setAttribute('aria-valuenow',String(count));
    }
    get('elapsed').style.width=`${bars/score.length*100}%`;
    frame({trace:{event,previous,progress,teams:solo}});
    paintBeats(verification.playing?Math.floor((bars+1e-8)*3)%3:-1);
  }
  function paintBeats(index){
    if(index===paintedBeat)return;
    paintedBeat=index;
    beats.forEach((node,i)=>node.classList.toggle('active',index===i));
  }
  concurrentLimit=Math.min(concurrentLimit,teams.length);
  let savedTrack;
  try{savedTrack=localStorage.getItem(trackKey);}catch{}
  selectMusic(savedTrack);
  planEntrances();
  updateProgress(0);
  get('cue').textContent=openingCue();
  showTiming();
  controls();
  if(previousPuzzleRejected)get('message').textContent='上次保存的题目未通过 20 组、边缘进出且进场触发、每格最多 5 组、前 5 步可解的新版校验，本次使用默认题。原存档未改动。';
  window.requestAnimationFrame(render);
})();
