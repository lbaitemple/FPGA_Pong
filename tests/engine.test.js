import test from 'node:test';import assert from 'node:assert/strict';
import {Game,encode,ReplyParser,STEP,PH,H} from '../engine.js';
test('50 Hz fixed physics and 5 decimal bytes',()=>{assert.equal(STEP,.02);assert.equal(encode([0,360,-300,300,145]),'0,255,0,255,128\n');assert.equal(encode([-10,400,-999,999,400]),'0,255,0,255,255\n');});
test('random serves vary position and launch direction',()=>{let i=0;const sequence=[.2,.1,.3,.4,.8,.9,.7,.6];const g=new Game(()=>sequence[i++]);const b={...g.ball};g.serve();assert.notEqual(g.ball.x,b.x);assert.notEqual(g.ball.y,b.y);assert.ok(b.vx<0&&g.ball.vx>0);assert.notEqual(g.ball.vy,b.vy);});
test('three paddle moves and bounds',()=>{const g=new Game();g.ball={x:300,y:180,vx:0,vy:0};const start=g.right;g.step(1,0);assert.equal(g.right,start-4.8);g.step(1,1);assert.equal(g.right,start-4.8);g.step(1,2);assert.equal(g.right,start);for(let i=0;i<100;i++)g.step(1,2);assert.equal(g.right,H-PH);});
test('paddle collision, wall bounce, score and reset',()=>{const g=new Game();g.ball={x:602,y:g.right+35,vx:220,vy:0};g.step(1,1);assert.ok(g.ball.vx<0);assert.equal(g.rally,1);g.ball={x:300,y:7,vx:0,vy:-200};g.step(1,1);assert.ok(g.ball.vy>0);g.ball={x:646,y:1,vx:220,vy:0};g.step(1,1);assert.equal(g.score[0],1);g.reset();assert.deepEqual(g.score,[0,0]);});
test('fragmented replies, CRLF, invalid and overlong frames',()=>{const p=new ReplyParser();assert.deepEqual(p.push('0'),[]);assert.deepEqual(p.push('\n1\r\n2\n9\n').map(x=>x.action),[0,1,2,null]);assert.deepEqual(p.push('x'.repeat(80)+'\n0\n').map(x=>x.action),[null,0]);});
test('left computer moves autonomously toward incoming shots and recenters on outgoing shots',()=>{
 const g=new Game(()=>.5);g.ball={x:300,y:80,vx:-220,vy:0};
 const start=g.left;
 assert.equal(g.computerLeft(),0);
 for(let i=0;i<10;i++)g.step(g.computerLeft(),1);
 assert.ok(Math.abs(g.left-(start-36))<1e-7);
 g.ball.vx=220;assert.equal(g.computerLeft(),2);
 for(let i=0;i<12;i++)g.step(g.computerLeft(),1);
 assert.ok(Math.abs(g.left-start)<=9);
});
test('ball speed changes travel and observed velocities, not paddle movement or the 50 Hz tick',()=>{
 const g=new Game(()=>.5);g.ball={x:300,y:100,vx:220,vy:0};let x=g.ball.x,y=g.right;
 g.setSpeedScale(3);g.step(1,2);assert.ok(Math.abs(g.ball.x-x-13.2)<1e-7);assert.ok(Math.abs(g.right-y-4.8)<1e-7);
 assert.equal(g.observations()[2],660);assert.equal(g.packet().split(',')[2],'255');
 x=g.ball.x;g.setSpeedScale(.5);g.step(1,1);assert.ok(Math.abs(g.ball.x-x-2.2)<1e-7);
 g.serve();assert.equal(g.speedScale,.5);g.reset();assert.equal(g.speedScale,.5);
 g.setSpeedScale(10);assert.equal(g.speedScale,3);g.setSpeedScale(NaN);assert.equal(g.speedScale,3);
 g.ball={x:602,y:g.right+35,vx:220,vy:0};g.step(1,1);assert.ok(g.ball.vx<0);assert.equal(g.rally,1);
});
