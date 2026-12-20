import test from 'node:test';import assert from 'node:assert/strict';
import {Trainer,PARAMS,SHAPE,seeded,seedList,evaluate,policyFile,parsePolicy,logits,fixedWeights,fixedLogits,trial} from '../rl.js';
test('5–4–4–3 structure, export and fixed-point scaling',()=>{
 assert.equal(PARAMS,59);assert.deepEqual(SHAPE,[5,4,4,3]);
 const w=new Array(PARAMS).fill(0);w[58]=.75;
 assert.deepEqual(logits(w,[0,0,0,0,0]),[0,0,.75]);
 assert.deepEqual(fixedLogits(fixedWeights(w),[0,0,0,0,0]),[0,0,192]);
 assert.deepEqual(parsePolicy(policyFile(w)),w);
 assert.throws(()=>parsePolicy({weights:[1]}));
});
test('reward miss cannot be misclassified as a hit after a new serve',()=>{
 const w=new Array(PARAMS).fill(0);w[57]=1; // always stay
 const outcomes=seedList(seeded(19),200).map(s=>trial(w,s));
 assert.ok(outcomes.some(x=>!x.hit));assert.ok(outcomes.every(x=>x.hit?x.reward===1:x.reward<=-1));
});
test('seed 42 trains and independently validates floating and fixed point at >=90% on 3 x 500 shots',()=>{
 const t=new Trainer(42),r=seeded(20261220),sets=Array.from({length:3},()=>seedList(r,500));
 const initial=evaluate(t.best,sets[0]);for(let i=0;i<80;i++)t.step();
 assert.ok(t.history.length===80);assert.equal(t.generation,80);
 for(let i=0;i<3;i++){
   const f=evaluate(t.best,sets[i]),q=evaluate(t.best,sets[i],true);
   console.log('Validation set '+(i+1)+': float '+f.hits+'/500, Q8.8 '+q.hits+'/500; initial '+initial.hits+'/500');
   assert.ok(f.rate>=.9&&q.rate>=.9);
 }
});
import {MatchTrainer,matchReward,matchOutcome,DEFAULT_REWARDS,MATCH_LIMIT,match,evaluateMatches} from '../rl.js';
import {Game} from '../engine.js';
test('editable match reward pays the terminal win and penalizes loss/draw',()=>{
 const e={returns:10,scored:3,conceded:1,outcome:'win'};
 assert.equal(matchReward(DEFAULT_REWARDS,e),25);
 assert.equal(matchReward({...DEFAULT_REWARDS,win:40},e),45);
 assert.equal(matchReward(DEFAULT_REWARDS,{outcome:'loss'}),-15);
 assert.equal(matchReward(DEFAULT_REWARDS,{outcome:'draw'}),-8);
 const g=new Game(()=>.5);g.score=[1,2];
 assert.equal(matchOutcome(g,MATCH_LIMIT-1),'ongoing');assert.equal(matchOutcome(g,MATCH_LIMIT),'win');
 g.score=[2,2];assert.equal(matchOutcome(g,MATCH_LIMIT),'draw');
 g.score=[3,2];assert.equal(matchOutcome(g,4),'loss');
});
test('reward revision keeps current weights and generation, recalculates reward, and resumes training',()=>{
 const t=new MatchTrainer(42);t.step(8,4);
 const prior=t.best.slice(),generation=t.generation;
 t.reviseRewards({...DEFAULT_REWARDS,win:40,loss:30});
 assert.deepEqual(t.best,prior);assert.equal(t.generation,generation);assert.equal(t.history.length,0);assert.equal(t.rewards.win,40);
 assert.equal(t.bestResult.reward,evaluateMatches(prior,t.selectionSeeds,false,t.rewards).reward);
 t.step(8,4);assert.equal(t.generation,generation+1);
 const result=match(t.best,90,false,t.rewards);
 assert.equal(result.reward,matchReward(t.rewards,result));
});
