import {Trainer,action,argmax,fixedLogits,fixedWeights,inputs,trialGame,seeded,seedList,evaluate,policyFile,parsePolicy} from './rl.js';
import {W,H,PH,BR,ACTIONS} from './engine.js';
export function initRL({onPlay,onTab}){
  const $=id=>document.getElementById(id);
  let trainer=new Trainer(42),policy=trainer.best,preview=trialGame(731),previewSeed=732,training=false,validating=false,target=0,visible=false,imported=false,validationRun=0,previewEnd=0,runToken=0;
  let chartDirty=true;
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
    $('train').disabled=training||validating||imported;
    $('train-pause').disabled=!training;
    $('train-reset').disabled=training||validating;
    $('validate').disabled=training||validating;
    $('play-trained').disabled=training||validating;
    $('export-policy').disabled=training||validating;
    $('export-weights').disabled=training||validating;
    $('import-policy').disabled=training||validating;
    $('seed').disabled=trainer.generation>0||training||validating||imported;
  }
  function update(){
    $('gen').textContent=trainer.generation;$('episodes').textContent=trainer.episodes.toLocaleString();
    $('best-rate').textContent=imported?'—':pct(trainer.bestResult.rate);
    $('best-reward').textContent=imported?'—':trainer.bestResult.reward.toFixed(3);chartDirty=true;controls();
  }
  function reset(){
    const seed=Number($('seed').value);trainer=new Trainer(Number.isFinite(seed)?Math.trunc(seed)>>>0:42);policy=trainer.best;imported=false;target=0;preview=trialGame(previewSeed++);previewEnd=0;invalidate();update();$('train-status').textContent='Ready — untrained network.';
  }
  function trainLoop(token){
    if(!training||token!==runToken)return;
    trainer.step();policy=trainer.best;update();
    $('train-status').textContent='Training generation '+trainer.generation+' / '+target;
    if(trainer.generation>=target){training=false;controls();$('train-status').textContent='Training complete. Run independent validation or continue training.';return;}
    setTimeout(()=>trainLoop(token),0);
  }
  $('train').onclick=()=>{
    if(training||validating||imported)return;
    if(trainer.generation===0){reset();}
    const count=Math.max(1,Math.min(1000,Math.trunc(Number($('generations').value)||80)));
    $('generations').value=count;target=trainer.generation+count;invalidate();training=true;controls();const token=++runToken;setTimeout(()=>trainLoop(token),0);
  };
  $('train-pause').onclick=()=>{training=false;runToken++;controls();$('train-status').textContent='Paused. Start training to continue from this policy.';};
  $('train-reset').onclick=reset;
  $('preview-reset').onclick=()=>{preview=trialGame(previewSeed++);previewEnd=0;};
  $('play-trained').onclick=()=>{tab(false);onPlay();};
  $('validate').onclick=()=>{
    if(training||validating)return;validating=true;controls();$('validation-rows').innerHTML='';$('validation-status').textContent='Validating…';
    const validationSeed=(Date.now()+ ++validationRun)>>>0,r=seeded(validationSeed),snapshot=policy.slice();let n=0,all=true,rows=[];
    function batch(){
      const seeds=seedList(r,500),f=evaluate(snapshot,seeds),q=evaluate(snapshot,seeds,true),pass=f.rate>=.9&&q.rate>=.9;
      all&&=pass;n++;rows.push('<tr><td>'+n+'</td><td>'+f.hits+'/500 ('+pct(f.rate)+')</td><td>'+q.hits+'/500 ('+pct(q.rate)+')</td><td class="validation-'+(pass?'pass':'fail')+'">'+(pass?'PASS':'FAIL')+'</td></tr>');
      $('validation-rows').innerHTML=rows.join('');
      if(n<3){$('validation-status').textContent='Completed '+n+' of 3 sets…';setTimeout(batch,0);}
      else{validating=false;controls();$('validation-status').textContent=(all?'PASS — all three sets meet 90% in both formats.':'TARGET NOT MET — continue training and validate again.')+' Validation seed: '+validationSeed;}
    }setTimeout(batch,0);
  };
  function download(name,content,type){
    const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  $('export-policy').onclick=()=>download('pong-policy.json',JSON.stringify(policyFile(policy),null,2),'application/json');
  $('export-weights').onclick=()=>download('pong-q8_8.hex',fixedWeights(policy).map(v=>(v&65535).toString(16).padStart(4,'0')).join('\n')+'\n','text/plain');
  $('import-policy').onchange=async()=>{
    const file=$('import-policy').files?.[0];if(!file)return;
    try{policy=parsePolicy(JSON.parse(await file.text()));imported=true;invalidate();update();$('train-status').textContent='Imported policy loaded. Play or validate it; Reset to start a new training run.';}
    catch(e){$('train-status').textContent='Import failed: '+e.message;}
    $('import-policy').value='';
  };
  function drawChart(){
    const w=960,h=300,x0=58,y0=20,x1=w-20,y1=h-35,history=trainer.history;
    chart.fillStyle='#070f19';chart.fillRect(0,0,w,h);chart.font='13px system-ui';chart.textAlign='right';
    for(let y=-2;y<=1;y+=.5){let py=y1-(y+2)/3*(y1-y0);chart.strokeStyle='#253748';chart.beginPath();chart.moveTo(x0,py);chart.lineTo(x1,py);chart.stroke();chart.fillStyle='#a4b9cd';chart.fillText(y.toFixed(1),x0-8,py+4);}
    chart.textAlign='center';chart.fillStyle='#a4b9cd';chart.fillText('Generation',w/2,h-8);
    if(!history.length){chart.fillText('Start training to see reward history',w/2,h/2);return;}
    let last=Math.max(1,history.at(-1).generation);
    chart.fillText('0',x0,y1+17);chart.fillText(String(last),x1-7,y1+17);
    for(const [key,color] of [['reward','#93b8ff'],['bestReward','#62e6c3']]){
      chart.strokeStyle=color;chart.lineWidth=2.4;chart.beginPath();
      history.forEach((p,i)=>{const x=x0+p.generation/last*(x1-x0),y=y1-(p[key]+2)/3*(y1-y0);i?chart.lineTo(x,y):chart.moveTo(x,y);});
      chart.stroke();
      const p=history.at(-1);chart.fillStyle=color;chart.beginPath();chart.arc(x1,y1-(p[key]+2)/3*(y1-y0),3,0,Math.PI*2);chart.fill();
    }
  }
  function render(){
    const a=action(policy,preview);$('preview-action').textContent=ACTIONS[a];
    ctx.fillStyle='#070f19';ctx.fillRect(0,0,W,H);ctx.fillStyle='#26425a';for(let y=8;y<H;y+=24)ctx.fillRect(W/2-1,y,2,12);
    ctx.fillStyle='#93b8ff';ctx.fillRect(20,preview.left,10,PH);
    ctx.fillStyle='#62e6c3';ctx.fillRect(610,preview.right,10,PH);
    ctx.fillStyle='#f5fbff';ctx.beginPath();ctx.arc(preview.ball.x,preview.ball.y,BR,0,Math.PI*2);ctx.fill();
    if(chartDirty){drawChart();chartDirty=false;}
  }
  function tick(){
    if(!visible)return;
    if(previewEnd>0){if(--previewEnd===0)preview=trialGame(previewSeed++);}
    else{const score=preview.score[0];preview.step(1,action(policy,preview));if(preview.score[0]>score||preview.ball.vx<0)previewEnd=20;}
    render();
  }
  controls();update();
  return {tick,choose:(g,fixed=false)=>fixed?argmax(fixedLogits(fixedWeights(policy),inputs(g))):action(policy,g)};
}
