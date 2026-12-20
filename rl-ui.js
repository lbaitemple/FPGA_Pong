import {MatchTrainer,DEFAULT_REWARDS,MATCH_LIMIT,matchOutcome,matchReward,action,argmax,fixedLogits,fixedWeights,inputs,seeded,seedList,evaluate,evaluateMatches,policyFile,parsePolicy} from './rl.js';
import {Game,W,H,PH,BR,ACTIONS} from './engine.js';
export function initRL({onPlay,onTab}){
  const $=id=>document.getElementById(id),rewardKeys=Object.keys(DEFAULT_REWARDS);
  let activeSeed=42,rewards={...DEFAULT_REWARDS},trainer=new MatchTrainer(42,rewards),policy=trainer.best;
  let previewSeed=731,preview=new Game(seeded(previewSeed++)),previewTicks=0,previewReturns=0,previewEnd=0,previewOutcome='ongoing';
  let training=false,validating=false,target=0,visible=false,imported=false,validationRun=0,runToken=0,chartDirty=true,rewardsDirty=false;
  const ctx=$('rl-game').getContext('2d'),chart=$('reward-chart').getContext('2d');
  const pct=v=>(v*100).toFixed(1)+'%';
  function tab(rl){
    visible=rl;$('rl-panel').hidden=!rl;$('game-panel').hidden=rl;
    for(const [id,selected] of [['tab-game',!rl],['tab-rl',rl]]){const e=$(id);e.className=selected?'active':'';e.setAttribute?.('aria-selected',String(selected));e.tabIndex=selected?0:-1;}
    onTab(rl);if(rl){chartDirty=true;render();}
  }
  $('tab-game').onclick=()=>tab(false);$('tab-rl').onclick=()=>tab(true);
  for(const id of ['tab-game','tab-rl'])$(id).onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?false:e.key==='End'?true:!visible;tab(next);$(next?'tab-rl':'tab-game').focus?.();}};
  function invalidate(){ $('validation-rows').innerHTML='';$('validation-status').textContent='Not yet validated for this policy.'; }
  function controls(){
    $('train').disabled=training||validating||rewardsDirty;
    $('train-pause').disabled=!training;
    $('train-reset').disabled=training||validating;
    $('validate').disabled=training||validating||rewardsDirty;
    $('play-trained').disabled=training||validating;
    $('export-policy').disabled=training||validating||rewardsDirty;
    $('export-weights').disabled=training||validating;
    $('import-policy').disabled=training||validating;
    $('seed').disabled=trainer.generation>0||training||validating;
    for(const key of rewardKeys)$('reward-'+key).disabled=training||validating;
    $('apply-rewards').disabled=training||validating||!rewardsDirty;
  }
  function update(){
    $('gen').textContent=trainer.generation;$('episodes').textContent=trainer.episodes.toLocaleString();
    $('best-rate').textContent=imported?'—':pct(trainer.bestResult.rate);
    $('best-reward').textContent=imported?'—':trainer.bestResult.reward.toFixed(3);chartDirty=true;controls();
  }
  function newPreview(){preview=new Game(seeded(previewSeed++));previewTicks=0;previewReturns=0;previewEnd=0;previewOutcome='ongoing';}
  function seed(){const value=Number($('seed').value);return Number.isFinite(value)?Math.trunc(value)>>>0:42;}
  function reset(){
    activeSeed=seed();trainer=new MatchTrainer(activeSeed,rewards);policy=trainer.best;imported=false;target=0;newPreview();invalidate();update();$('train-status').textContent='Ready — untrained network.';
  }
  for(const key of rewardKeys){
    const e=$('reward-'+key);e.value=String(rewards[key]);
    e.oninput=()=>{rewardsDirty=true;$('reward-status').textContent='Unapplied changes. Click Apply rewards before starting training.';controls();};
  }
  $('apply-rewards').onclick=()=>{
    if(training||validating)return;
    const next={};
    for(const key of rewardKeys){
      const raw=String($('reward-'+key).value).trim(),value=Number(raw);
      if(!raw||!Number.isFinite(value)||value<0||value>100){$('reward-status').textContent='Enter a reward magnitude from 0 to 100 for every field.';return;}
      next[key]=value;
    }
    rewards=next;rewardsDirty=false;
    if(imported){activeSeed=seed();trainer=new MatchTrainer(activeSeed,rewards,policy);imported=false;}
    else trainer.reviseRewards(rewards);
    policy=trainer.best;invalidate();newPreview();update();
    $('reward-status').textContent='Applied. Existing policy kept; selection rewards recalculated and chart restarted for the new objective.';
  };
  function trainLoop(token){
    if(!training||token!==runToken)return;
    trainer.step();policy=trainer.best;update();
    $('train-status').textContent='Training generation '+trainer.generation+' / '+target;
    if(trainer.generation>=target){training=false;controls();$('train-status').textContent='Training complete. Run independent validation or continue training.';return;}
    setTimeout(()=>trainLoop(token),0);
  }
  $('train').onclick=()=>{
    if(training||validating||rewardsDirty)return;
    if(imported){activeSeed=seed();trainer=new MatchTrainer(activeSeed,rewards,policy);imported=false;}
    else if(trainer.generation===0&&seed()!==activeSeed){reset();}
    const count=Math.max(1,Math.min(1000,Math.trunc(Number($('generations').value)||80)));
    $('generations').value=count;target=trainer.generation+count;invalidate();training=true;controls();const token=++runToken;setTimeout(()=>trainLoop(token),0);
  };
  $('train-pause').onclick=()=>{training=false;runToken++;controls();$('train-status').textContent='Paused. Revise rewards or continue training from this policy.';};
  $('train-reset').onclick=reset;
  $('preview-reset').onclick=newPreview;
  $('play-trained').onclick=()=>{tab(false);onPlay();};
  $('validate').onclick=()=>{
    if(training||validating||rewardsDirty)return;validating=true;controls();$('validation-rows').innerHTML='';$('validation-status').textContent='Validating matches and return trials…';
    const validationSeed=(Date.now()+ ++validationRun)>>>0,r=seeded(validationSeed),snapshot=policy.slice(),settings={...rewards};
    let n=0,all=true,rows=[],matchSeeds=seedList(r,500),shotSeeds=seedList(r,500),offset=0,fw=0,qw=0,fh=0,qh=0;
    function batch(){
      const m=matchSeeds.slice(offset,offset+25),s=shotSeeds.slice(offset,offset+25);
      fw+=evaluateMatches(snapshot,m,false,settings).wins;qw+=evaluateMatches(snapshot,m,true,settings).wins;
      fh+=evaluate(snapshot,s).hits;qh+=evaluate(snapshot,s,true).hits;offset+=m.length;
      $('validation-status').textContent='Set '+(n+1)+' of 3: '+offset+'/500 matches…';
      if(offset<500){setTimeout(batch,0);return;}
      const pass=fw>=450&&qw>=450;all&&=pass;n++;
      const cell=v=>v+'/500 ('+pct(v/500)+')';
      rows.push('<tr><td>'+n+'</td><td>'+cell(fw)+'</td><td>'+cell(qw)+'</td><td>'+cell(fh)+'</td><td>'+cell(qh)+'</td><td class="validation-'+(pass?'pass':'fail')+'">'+(pass?'PASS':'FAIL')+'</td></tr>');
      $('validation-rows').innerHTML=rows.join('');
      if(n<3){matchSeeds=seedList(r,500);shotSeeds=seedList(r,500);offset=fw=qw=fh=qh=0;setTimeout(batch,0);}
      else{validating=false;controls();$('validation-status').textContent=(all?'PASS — all three sets reach 90% match wins in both formats.':'TARGET NOT MET — continue training, revise rewards or import a stronger policy.')+' Validation seed: '+validationSeed;}
    }setTimeout(batch,0);
  };
  function download(name,content,type){
    const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  $('export-policy').onclick=()=>download('pong-policy.json',JSON.stringify({...policyFile(policy),objective:'timed match',rewards},null,2),'application/json');
  $('export-weights').onclick=()=>download('pong-q8_8.hex',fixedWeights(policy).map(v=>(v&65535).toString(16).padStart(4,'0')).join('\n')+'\n','text/plain');
  $('import-policy').onchange=async()=>{
    const file=$('import-policy').files?.[0];if(!file)return;
    try{policy=parsePolicy(JSON.parse(await file.text()));activeSeed=seed();trainer=new MatchTrainer(activeSeed,rewards,policy);imported=true;invalidate();update();newPreview();$('train-status').textContent='Imported policy loaded. Start training to improve it using the current rewards, or validate/play it.';}
    catch(e){$('train-status').textContent='Import failed: '+e.message;}
    $('import-policy').value='';
  };
  function drawChart(){
    const w=960,h=300,x0=58,y0=20,x1=w-20,y1=h-35,history=trainer.history;
    chart.fillStyle='#070f19';chart.fillRect(0,0,w,h);chart.font='13px system-ui';chart.textAlign='right';
    let lo=-1,hi=1;for(const p of history){lo=Math.min(lo,p.reward,p.bestReward);hi=Math.max(hi,p.reward,p.bestReward);}
    const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
    const py=v=>y1-(v-lo)/(hi-lo)*(y1-y0);
    for(let i=0;i<=5;i++){const value=lo+(hi-lo)*i/5,y=py(value);chart.strokeStyle='#253748';chart.beginPath();chart.moveTo(x0,y);chart.lineTo(x1,y);chart.stroke();chart.fillStyle='#a4b9cd';chart.fillText(value.toFixed(1),x0-8,y+4);}
    chart.textAlign='center';chart.fillStyle='#a4b9cd';chart.fillText('Generation (current reward version)',w/2,h-8);
    if(!history.length){chart.fillText('Start or continue training to see reward history',w/2,h/2);return;}
    const first=history[0].generation-1,last=history.at(-1).generation,px=v=>x0+(v-first)/(last-first)*(x1-x0);
    chart.fillText(String(first),x0,y1+17);chart.fillText(String(last),x1-7,y1+17);
    for(const [key,color] of [['reward','#93b8ff'],['bestReward','#62e6c3']]){
      chart.strokeStyle=color;chart.lineWidth=2.4;chart.beginPath();
      history.forEach((p,i)=>{const x=px(p.generation),y=py(p[key]);i?chart.lineTo(x,y):chart.moveTo(x,y);});
      chart.stroke();const p=history.at(-1);chart.fillStyle=color;chart.beginPath();chart.arc(x1,py(p[key]),3,0,Math.PI*2);chart.fill();
    }
  }
  function render(){
    $('preview-action').textContent=ACTIONS[preview.action];$('preview-left').textContent=preview.score[0];$('preview-right').textContent=preview.score[1];
    const reward=matchReward(rewards,{returns:previewReturns,scored:preview.score[1],conceded:preview.score[0],outcome:previewOutcome});
    $('preview-outcome').textContent=(previewOutcome==='ongoing'?Math.max(0,Math.ceil((MATCH_LIMIT-previewTicks)/50))+'s left':previewOutcome.toUpperCase())+' · reward '+reward.toFixed(1);
    ctx.fillStyle='#070f19';ctx.fillRect(0,0,W,H);ctx.fillStyle='#26425a';for(let y=8;y<H;y+=24)ctx.fillRect(W/2-1,y,2,12);
    ctx.fillStyle='#93b8ff';ctx.fillRect(20,preview.left,10,PH);
    ctx.fillStyle='#62e6c3';ctx.fillRect(610,preview.right,10,PH);
    ctx.fillStyle='#f5fbff';ctx.beginPath();ctx.arc(preview.ball.x,preview.ball.y,BR,0,Math.PI*2);ctx.fill();
    if(chartDirty){drawChart();chartDirty=false;}
  }
  function tick(){
    if(!visible)return;
    if(previewEnd>0){if(--previewEnd===0)newPreview();}
    else{
      const l=preview.score[0],r=preview.score[1],vx=preview.ball.vx;
      preview.step(preview.computerLeft(),action(policy,preview));previewTicks++;
      if(l===preview.score[0]&&r===preview.score[1]&&vx>0&&preview.ball.vx<0)previewReturns++;
      previewOutcome=matchOutcome(preview,previewTicks);if(previewOutcome!=='ongoing')previewEnd=50;
    }
    render();
  }
  controls();update();
  return {tick,choose:(g,fixed=false)=>fixed?argmax(fixedLogits(fixedWeights(policy),inputs(g))):action(policy,g)};
}
