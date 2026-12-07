const assert=require('node:assert/strict'),{chromium}=require('playwright'),{pathToFileURL}=require('url'),{resolve}=require('path');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
 try{
 const p=await b.newPage({viewport:{width:1440,height:960}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const input=process.argv[2]||resolve(__dirname,'../index.html');
 await p.goto(/^https?:/.test(input)?input:pathToFileURL(resolve(input)).href,{timeout:90000});
 const el=id=>p.locator('#'+id),click=id=>el(id).click();
 for(const [size,count] of [[5,6],[6,9]]){
  await click('settings-button');
  await el('board-size').fill(String(size));await el('board-size').blur();
  assert.ok(await el('team-count').isDisabled());await el('clue-count').fill(String(count));
  await el('center-dir').selectOption(size===5?'pin':'');
  await el('max-steps').fill(size===5?'5':'12');await el('difficulty').selectOption('medium');await click('route-generate');
  await p.waitForFunction(()=>!document.querySelector('#generate-puzzle').inert,null,{timeout:60000});
  const report=await el('generate-status').innerText();console.log(report);assert.match(report,/剩余 \d+ 个空位/);assert.match(report,/看到第 2 步累计可直接确定/);assert.match(report,/前 5 步已验证全盘唯一解/);
  await click('apply-edits');await el('settings').waitFor({state:'hidden'});
  await p.reload();await click('settings-button');
  assert.match(await el('current-puzzle').innerText(),/剩余 \d+ 个空位/);
  assert.equal(await el('center-dir').inputValue(),size===5?'pin':'');
  if(size===5)assert.ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('waltz-inference-v1')).givens.some(([i])=>i===12)));
  assert.equal(await el('max-steps').inputValue(),size===5?'5':'12');assert.equal(await el('difficulty').inputValue(),'medium');
  assert.equal(await el('clue-count').inputValue(),String(count));
  assert.equal(await el('team-count').inputValue(),'20');
  assert.equal(await el('board-size').inputValue(),String(size));
  await p.keyboard.press('Escape');await click('proof-open');await el('proof-navigation').waitFor();
  const choices=await el('proof-index').locator('option').allTextContents();
  assert.equal(choices.length,size*size-count);
  assert.match(choices[0],/开局直推/);assert.match(choices[1],/开局直推/);
  assert.match(report,/看到第 2 步累计可直接确定 [2-9] 格/);
  assert.ok(choices.filter(s=>s.includes('双层')).length>=4);
  assert.ok(!choices.some(s=>s.includes('三层')));
  await el('proof-index').selectOption(String(choices.length-1));
  assert.ok((await el('proof-tally').innerText()).includes(size*size+' / '+size*size));
  assert.equal(await el('proof-usage').locator('li').count(),20);
  await click('proof-by-team');
  await p.locator('.mn-team').selectOption('20');
  const length=await p.evaluate(()=>JSON.parse(localStorage.getItem('waltz-inference-v1')).dancers[19].moves.length);
  assert.equal(await p.locator('.mn-action').count(),6);
  assert.doesNotMatch(await p.locator('.mn-root').innerText(),/第 [6-9] 步/);
  await p.keyboard.press('Escape');
  await click('answers-button');
  assert.equal(await el('verify-team').locator('option').count(),20);
  await el('verify-team').selectOption('20');
  await p.waitForFunction(n=>document.querySelector('#verify-count').textContent.endsWith('/ '+n),length+Math.floor(length/3)+1);
  await click('verify-exit');
 }
 assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
