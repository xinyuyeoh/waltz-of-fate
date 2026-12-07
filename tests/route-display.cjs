const assert=require('node:assert/strict'),{chromium}=require('playwright'),{pathToFileURL}=require('url'),{resolve}=require('path');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
 try{
  const p=await b.newPage({viewport:{width:1480,height:1024}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
  const input=process.argv[2]||resolve(__dirname,'../index.html');
  await p.goto(/^https?:/.test(input)?input:pathToFileURL(resolve(input)).href,{timeout:90000});
  const click=id=>p.locator('#'+id).click(),teams=p.locator('#roster button');
  const seek=async bar=>{await p.evaluate(n=>WaltzMusic.stopAt(n*WaltzMusic.bar),bar);await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));};
  const snap=async name=>{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));if(process.env.ROUTE_PREVIEW)await p.locator('#floor').screenshot({path:process.env.ROUTE_PREVIEW+'/'+name+'.png'});};
  const colors=await p.evaluate(()=>Array.from({length:20},(_,i)=>WaltzStage.teamColor({id:i+1})));
  assert.equal(new Set(colors).size,20);
  await p.evaluate(()=>{
    window.strokes=[];
    const orig=CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke=function(...args){
      window.strokes.push([this.strokeStyle,!!this.getLineDash().length]);return orig.apply(this,args);
    };
  });
  const dashed=()=>p.evaluate(()=>window.strokes.filter(s=>s[1]).map(s=>s[0]));
  assert.ok(await teams.first().isDisabled());
  await click('settings-button');
  const crowded=await p.evaluate(()=>{
    const q=WaltzInference.defaultPuzzle(),cells=WaltzInference.traffic(q.size,q.dancers).cells;
    const index=cells.findIndex((s,i)=>s.size===5&&(i<5||i>=20||i%5===0||i%5===4));
    const team=q.dancers.find(t=>!cells[index].has(t.id));
    return {index,id:team.id};
  });
  await p.locator('#route-team').selectOption(String(crowded.id-1));
  await click('route-clear');
  await p.locator('#route-grid button').nth(crowded.index).click();
  assert.match(await p.locator('#traffic-hint').innerText(),/6 组经过/);
  assert.ok(await p.locator('#route-grid .over-limit').count());
  await click('route-undo');
  assert.equal(await p.locator('#route-grid .over-limit').count(),0);
  await p.keyboard.press('Escape');
  await click('audio');await click('play');await p.waitForFunction(()=>document.querySelector('#roster button.current'));
  await click('play');await seek(3.1);
  assert.ok(!(await dashed()).includes(colors[0]));
  await seek(3.7);assert.ok((await dashed()).includes(colors[0]));
  await seek(14);await snap('live');
  assert.ok(await teams.first().isDisabled());assert.ok(await teams.nth(1).isDisabled());
  await seek(10000);await snap('all');
  assert.equal(await p.locator('#stage-label').innerText(),'全场路径');
  assert.equal(await p.locator('#roster button:disabled').count(),20);
  const strokes=await p.evaluate(()=>window.strokes);
  for(const color of colors)for(const dash of [false,true])assert.ok(strokes.some(([c,d])=>c===color&&d===dash),color);
  await click('enlarge-routes');await p.locator('#map-floor').waitFor();
  await p.locator('#map-zoom').fill('225');
  await p.waitForFunction(()=>document.querySelector('.map-scroll').scrollWidth>document.querySelector('.map-scroll').clientWidth*2);
  if(process.env.ROUTE_PREVIEW)await p.locator('.map-scroll').screenshot({path:process.env.ROUTE_PREVIEW+'/detail.png'});
  await p.keyboard.press('Escape');await click('answers-button');await p.locator('#verify-team').waitFor();
  assert.ok(await teams.first().isEnabled());await teams.last().click();
  assert.deepEqual(errors,[]);console.log('Live prefix, split timing, 20 matching colors, combined view, zoom and verification passed.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
