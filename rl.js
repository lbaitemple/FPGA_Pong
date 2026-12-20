// Derivative-free episodic reinforcement learning (elite mutation policy search).
// Network layout: neuron-major weights, then biases, for each dense layer.
import {Game,W,H,PH,RANGES,quant} from './engine.js';
export const SHAPE=[5,4,4,3],PARAMS=59,SCALE=256;
export function seeded(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export function normal(r){return Math.sqrt(-2*Math.log(Math.max(r(),1e-12)))*Math.cos(2*Math.PI*r());}
export function randomPolicy(r){return Array.from({length:PARAMS},()=>normal(r)*.65);}
export function inputs(game){return game.observations().map((v,i)=>quant(v,...RANGES[i])/127.5-1);}
export function logits(weights,input){
  let offset=0,x=input;
  for(let l=1;l<SHAPE.length;l++){
    const n=SHAPE[l],m=SHAPE[l-1],bias=offset+n*m,y=new Array(n);
    for(let j=0;j<n;j++){let s=weights[bias+j];for(let k=0;k<m;k++)s+=weights[offset+j*m+k]*x[k];y[j]=l<SHAPE.length-1?Math.max(0,s):s;}
    offset=bias+n;x=y;
  }
  return x;
}
export function argmax(y){let a=0;for(let i=1;i<y.length;i++)if(y[i]>y[a])a=i;return a;}
export function action(weights,game){return argmax(logits(weights,inputs(game)));}
export function fixedWeights(w){return w.map(v=>Math.max(-32768,Math.min(32767,Math.round(v*SCALE))));}
export function fixedLogits(w,input){
  let offset=0,x=input.map(v=>Math.round(v*SCALE));
  for(let l=1;l<SHAPE.length;l++){
    const n=SHAPE[l],m=SHAPE[l-1],bias=offset+n*m,y=new Array(n);
    for(let j=0;j<n;j++){let s=w[bias+j]*SCALE;for(let k=0;k<m;k++)s+=w[offset+j*m+k]*x[k];s=Math.floor(s/SCALE);if(l<SHAPE.length-1)s=Math.max(0,s);y[j]=Math.max(-32768,Math.min(32767,s));}
    offset=bias+n;x=y;
  }
  return x;
}
export function trialGame(seed){
  const r=seeded(seed),g=new Game(r);
  // Each episode is an independent incoming shot; same 50 Hz physics as live play.
  // Mix standard serve locations and a wider variety of incoming shots.
  const broad=r()<.4;
  g.ball.x=broad?40+400*r():g.ball.x;
  g.ball.vx=Math.abs(g.ball.vx);
  if(broad){g.ball.y=10+(H-20)*r();g.ball.vy=(r()*2-1)*270;g.right=(H-PH)*r();}
  return g;
}
export function trial(weights,seed,fixed=false,observer=null){
  const g=trialGame(seed);
  let reward=0,steps=0;
  const q=fixed?fixedWeights(weights):null;
  // Reward only from simulated outcomes; small terminal miss-distance shaping.
  for(;steps<220;steps++){
    const b=g.ball,oldVx=b.vx,oldScore=g.score[0];
    let a=fixed?argmax(fixedLogits(q,inputs(g))):action(weights,g);
    g.step(1,a);if(observer)observer(g,a);
    if(g.score[0]>oldScore)return {hit:false,reward:reward||-1,steps:steps+1};
    if(oldVx>0&&g.ball.vx<0)return {hit:true,reward:1,steps:steps+1};
    if(g.ball.x>=604&&reward===0){const error=Math.abs(g.ball.y-(g.right+PH/2));reward=-1-Math.min(1,error/H);}
  }
  return {hit:false,reward:-2,steps};
}
export function evaluate(weights,seeds,fixed=false){let total=0,hits=0;for(const seed of seeds){const t=trial(weights,seed,fixed);total+=t.reward;hits+=Number(t.hit);}return {reward:total/seeds.length,hits,trials:seeds.length,rate:hits/seeds.length};}
export function seedList(r,n){return Array.from({length:n},()=>Math.floor(r()*4294967296));}
export class Trainer{
  constructor(seed=42){
    this.random=seeded(seed);this.generation=0;this.episodes=0;
    this.best=randomPolicy(this.random);this.selectionSeeds=seedList(this.random,100);
    this.bestResult=evaluate(this.best,this.selectionSeeds);this.history=[];
    this.elites=[this.best];this.sigma=.28;
  }
  step(population=32,episodes=24){
    const r=this.random,seeds=seedList(r,episodes),candidates=[this.best,...this.elites];
    while(candidates.length<population){
      const base=this.elites[Math.floor(r()*this.elites.length)],sigma=r()<.15?this.sigma*2:this.sigma;
      candidates.push(r()<.04?randomPolicy(r):base.map(v=>Math.max(-12,Math.min(12,v+normal(r)*sigma))));
    }
    const ranked=candidates.map(w=>({w,...evaluate(w,seeds)})).sort((a,b)=>b.reward-a.reward);
    this.episodes+=ranked.length*episodes;
    this.elites=ranked.slice(0,5).map(v=>v.w);
    for(const candidate of ranked.slice(0,3)){
      const result=evaluate(candidate.w,this.selectionSeeds);
      if(result.reward>this.bestResult.reward){this.best=candidate.w.slice();this.bestResult=result;}
    }
    this.generation++;
    this.sigma=Math.max(.035,.28*Math.pow(.985,this.generation));
    const point={generation:this.generation,reward:ranked.reduce((a,b)=>a+b.reward,0)/ranked.length,bestReward:this.bestResult.reward,rate:this.bestResult.rate};
    this.history.push(point);return point;
  }
}
export function policyFile(weights){return {format:'fpga-pong-policy-v1',algorithm:'evolutionary episodic RL',shape:SHAPE,activation:'relu',actionOrder:['UP','STAY','DOWN'],input:'UART q / 127.5 - 1',layout:'for each layer: neuron-major weights then biases',weights:weights.slice(),q8_8:fixedWeights(weights),fractionalBits:8};}
export function parsePolicy(obj){if(obj?.format!=='fpga-pong-policy-v1'||JSON.stringify(obj.shape)!==JSON.stringify(SHAPE)||!Array.isArray(obj.weights)||obj.weights.length!==PARAMS||!obj.weights.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=128))throw new Error('Expected valid 5–4–4–3 Pong policy JSON');return obj.weights.slice();}

// Match mode: reward the right-paddle policy for beating the live game's left computer.
export const MATCH_POINTS=3,MATCH_LIMIT=2000;
export const DEFAULT_REWARDS=Object.freeze({win:20,loss:15,score:2,concede:2,return:.1,timeout:8});
export function matchReward(settings,{returns=0,scored=0,conceded=0,outcome='ongoing'}={}){
  return settings.return*returns+settings.score*scored-settings.concede*conceded+
    (outcome==='win'?settings.win:outcome==='loss'?-settings.loss:outcome==='draw'?-settings.timeout:0);
}
export function matchOutcome(g,ticks){
  if(g.score[1]>=MATCH_POINTS)return 'win';
  if(g.score[0]>=MATCH_POINTS)return 'loss';
  return ticks>=MATCH_LIMIT?(g.score[1]>g.score[0]?'win':g.score[1]<g.score[0]?'loss':'draw'):'ongoing';
}
export function match(weights,seed,fixed=false,rewards=DEFAULT_REWARDS){
  const g=new Game(seeded(seed)),q=fixed?fixedWeights(weights):null;let returns=0,steps=0,outcome='ongoing';
  while(outcome==='ongoing'){
    const oldVx=g.ball.vx,leftScore=g.score[0],rightScore=g.score[1];
    const a=fixed?argmax(fixedLogits(q,inputs(g))):action(weights,g);
    g.step(g.computerLeft(),a);steps++;
    if(g.score[0]===leftScore&&g.score[1]===rightScore&&oldVx>0&&g.ball.vx<0)returns++;
    outcome=matchOutcome(g,steps);
  }
  return {outcome,steps,returns,scored:g.score[1],conceded:g.score[0],reward:matchReward(rewards,{returns,scored:g.score[1],conceded:g.score[0],outcome})};
}
export function evaluateMatches(weights,seeds,fixed=false,rewards=DEFAULT_REWARDS){
  let wins=0,losses=0,draws=0,total=0,returns=0,scored=0,conceded=0;
  for(const seed of seeds){
    const m=match(weights,seed,fixed,rewards);
    wins+=m.outcome==='win';losses+=m.outcome==='loss';draws+=m.outcome==='draw';total+=m.reward;returns+=m.returns;scored+=m.scored;conceded+=m.conceded;
  }
  return {wins,losses,draws,trials:seeds.length,rate:wins/seeds.length,reward:total/seeds.length,returns,scored,conceded};
}
export class MatchTrainer{
  constructor(seed=42,rewards=DEFAULT_REWARDS,initial=null){
    this.random=seeded(seed);this.generation=0;this.episodes=0;this.rewards={...rewards};
    this.best=initial?initial.slice():randomPolicy(this.random);this.selectionSeeds=seedList(this.random,60);
    this.bestResult=evaluateMatches(this.best,this.selectionSeeds,false,this.rewards);
    this.elites=[this.best];this.history=[];this.sigma=.28;
  }
  reviseRewards(rewards){
    this.rewards={...rewards};
    const candidates=[this.best,...this.elites].map(w=>({w,...evaluateMatches(w,this.selectionSeeds,false,this.rewards)})).sort((a,b)=>b.reward-a.reward);
    this.bestResult=evaluateMatches(this.best,this.selectionSeeds,false,this.rewards);
    this.elites=candidates.slice(0,5).map(c=>c.w);
    this.history=[];this.sigma=.28;
  }
  step(population=24,episodes=12){
    const r=this.random,seeds=seedList(r,episodes),candidates=[this.best,...this.elites];
    while(candidates.length<population){
      const base=this.elites[Math.floor(r()*this.elites.length)],sigma=r()<.15?this.sigma*2:this.sigma;
      candidates.push(r()<.04?randomPolicy(r):base.map(v=>Math.max(-12,Math.min(12,v+normal(r)*sigma))));
    }
    const ranked=candidates.map(w=>({w,...evaluateMatches(w,seeds,false,this.rewards)})).sort((a,b)=>b.reward-a.reward);
    this.episodes+=ranked.length*episodes;this.elites=ranked.slice(0,5).map(v=>v.w);
    for(const candidate of ranked.slice(0,2)){
      const result=evaluateMatches(candidate.w,this.selectionSeeds,false,this.rewards);
      if(result.reward>this.bestResult.reward){this.best=candidate.w.slice();this.bestResult=result;}
    }
    this.generation++;this.sigma=Math.max(.035,.28*Math.pow(.985,this.generation));
    const point={generation:this.generation,reward:ranked.reduce((a,b)=>a+b.reward,0)/ranked.length,bestReward:this.bestResult.reward,rate:this.bestResult.rate};
    this.history.push(point);return point;
  }
}
