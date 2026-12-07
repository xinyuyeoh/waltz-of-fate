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
  const pixels=()=>p.evaluate(()=>['floor','overview-floor'].map(id=>{
    const c=document.getElementById(id),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let tap=0,step=0,end=0;
    for(let i=0;i<a.length;i+=4){
      const rgb=a[i]*65536+a[i+1]*256+a[i+2];
      if(rgb===0xffcd87)tap++;
      if(rgb===0xa2e5ff)step++;
      if(rgb===0xcfabff)end++;
    }
    return {tap,step,end};
  }));
  assert.ok(await teams.first().isDisabled());
  await click('audio');await click('play');await p.waitForFunction(()=>!document.querySelector('#roster button').disabled);
  await click('play');await teams.first().click();
  await seek(3.1);
  assert.ok(await teams.nth(1).isDisabled());
  for(const a of await pixels())assert.ok(a.step>0&&!a.tap&&!a.end,JSON.stringify(a));
  await seek(3.7);
  for(const a of await pixels())assert.ok(a.tap>0&&!a.end);
  await seek(13);await snap('live');
  assert.ok(await teams.nth(1).isEnabled());
  await teams.nth(1).click();assert.equal(await teams.nth(1).getAttribute('aria-pressed'),'true');
  await click('show-all');await seek(10000);assert.equal(await teams.first().getAttribute('aria-pressed'),'true');
  await click('show-all');await snap('all');
  await teams.first().click();await snap('single');
  for(const a of await pixels())assert.ok(a.step&&a.tap&&a.end,JSON.stringify(a));
  await teams.last().click();await snap('last');
  assert.equal(await p.locator('#stage-id').innerText(),'20 号');
  await click('show-all');await click('answers-button');await p.locator('#verify-team').waitFor();
  assert.deepEqual(errors,[]);console.log('Live prefix, split timing, both boards, team switching, end review and verification passed.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
