const assert=require('node:assert/strict'),{chromium}=require('playwright'),{pathToFileURL}=require('url'),{resolve}=require('path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  try{
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    const input=process.argv[2]||resolve(__dirname,'../index.html');
    await page.goto(/^https?:/.test(input)?input:pathToFileURL(resolve(input)).href,{timeout:90000});
    const el=id=>page.locator('#'+id);
    await el('settings-button').click();
    await el('board-size').fill('7');await el('board-size').blur();
    await el('clue-count').fill('16');
    await el('max-steps').fill('15');
    await el('center-dir').selectOption('');
    await el('difficulty').selectOption('intro');
    const spread=process.argv.includes('--disperse'),toggle=el('disperse-clues');
    assert.equal(await toggle.isChecked(),false);
    if(spread){
      await toggle.check();
      assert.match(await el('disperse-hint').innerText(),/3–5 格.*最多 4 格/);
    }
    await el('route-generate').click();
    await page.waitForFunction(()=>!document.querySelector('#generate-puzzle').inert,null,{timeout:90000});
    const report=await el('generate-status').innerText();console.log(report);
    assert.match(report,/前 5 步已验证全盘唯一解/);
    assert.match(report,/红点占 \d+ \/ 64/);
    await el('apply-edits').click();await el('settings').waitFor({state:'hidden'});
    await page.reload();await el('settings-button').click();
    const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('waltz-inference-v1')));
    assert.equal(await toggle.isChecked(),spread);
    assert.equal(p.disperse,spread);
    if(spread){
      assert.match(report,/公开箭头分布.*已达到四区/);
      assert.match(await el('current-puzzle').innerText(),/公开箭头分布/);
      await toggle.uncheck();
      assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('waltz-inference-v1')).disperse));
    }else assert.doesNotMatch(report,/公开箭头分布/);
    assert.ok(p.dots.length>=(spread?45:49));assert.equal(p.givens.length,16);assert.equal(p.dancers.length,20);
    assert.equal(p.maxSteps,15);assert.equal(p.difficulty,'intro');
    assert.ok((await el('current-puzzle').innerText()).includes('红点占 '+p.dots.length+' / 64'));
    await page.keyboard.press('Escape');await el('proof-open').click();
    const choices=await el('proof-index').locator('option').allTextContents();
    assert.equal(choices.length,33);assert.match(choices[1],/开局直推/);
    await el('proof-index').selectOption('32');
    assert.match(await el('proof-tally').innerText(),/49 \/ 49/);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
