'use strict';
const $=id=>document.getElementById(id);
const body=document.body;
const modes=['menu','race','paused','result'];
const touch=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches||innerWidth<1024;
body.classList.toggle('mobile',touch);
const buttons=document.querySelectorAll('[data-key]');
const pressed=new Map();
const fmt=t=>{const cs=Math.round(t*100);return String(Math.floor(cs/6000)).padStart(2,'0')+':'+((cs%6000)/100).toFixed(2).padStart(5,'0')};
const put=(node,text)=>{if(node.textContent!==text)node.textContent=text};
let audio,motor,air,airGain,muted=false;
function unlock(){
 if(muted)return;
 try{
 if(!audio){
  audio=new (window.AudioContext||window.webkitAudioContext)();
  motor=new Powertrain(audio);
  const noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  air=audio.createBufferSource();air.buffer=noise;air.loop=true;
  const wind=audio.createBiquadFilter();
  wind.type='lowpass';wind.frequency.value=1500;wind.Q.value=.46;
  airGain=audio.createGain();airGain.gain.value=0;
  air.connect(wind).connect(airGain).connect(motor.out);air.start();
 }
 if(audio.state==='suspended')audio.resume().catch(()=>{});
 }catch(e){console.warn('Audio startup:',e)}
}
function silence(){if(motor)motor.stop()}
function sound(type){
 if(!motor||muted)return;
 const t=audio.currentTime,g=audio.createGain();
 if(type==='police'){
  // Two quick yelps, with a quieter harmonic for small phone speakers.
  g.connect(motor.out);
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(.155,t+.052);
  g.gain.setValueAtTime(.155,t+.92);
  g.gain.exponentialRampToValueAtTime(.0001,t+1.32);
  for(const n of [1,2,3]){
   const osc=audio.createOscillator(),level=audio.createGain();
   level.gain.value=[0,1,.26,.13][n];
   osc.frequency.setValueAtTime(645*n,t);
   for(const [time,hz] of [[.24,1430],[.55,690],[.81,1500],[1.24,590]])
    osc.frequency.exponentialRampToValueAtTime(hz*n,t+time);
   osc.connect(level).connect(g);
   osc.start(t);osc.stop(t+1.33);
  }
  return;
 }
 if(type==='pass'){
  const whoosh=audio.createBufferSource(),filter=audio.createBiquadFilter();
  whoosh.buffer=air.buffer;filter.type='lowpass';
  filter.frequency.setValueAtTime(2100,t);filter.frequency.exponentialRampToValueAtTime(240,t+.28);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.24,t+.045);
  g.gain.exponentialRampToValueAtTime(.001,t+.29);
  whoosh.connect(filter);filter.connect(g);g.connect(motor.out);whoosh.start();whoosh.stop(t+.3);
  return;
 }
 const src=audio.createOscillator();
 const tick=type==='tick';
 src.type=tick?'sine':'sawtooth';src.frequency.value=tick?990:125;
 src.frequency.exponentialRampToValueAtTime(tick?420:30,t+(tick?.035:.28));
 g.gain.value=tick?.055:type==='rail'?.07:.19;g.gain.exponentialRampToValueAtTime(.001,t+(tick?.04:.29));
 src.connect(g);g.connect(motor.out);src.start();src.stop(t+.31);
}
function best(){
 document.querySelectorAll('.best').forEach(el=>el.innerText=game.bestScore===-999999?'':'BEST RUN\n'+game.bestScore+' PTS / '+fmt(game.bestTime));
}
function release(){pressed.clear();sync();silence()}
function sync(){
 let mask=0;
 // The newest steering press wins while the other hand is releasing the old one.
 for(const key of pressed.values())mask=(key&3)?(mask&~3)|key:mask|key;
 game.keys=mask;
 buttons.forEach(btn=>btn.classList.toggle('down',[...pressed.values()].includes(+btn.dataset.key)));
}
// The map and warnings use the same distances as the painted kerbs.
function turnCue(turns,s,speed){
 const next=turns.find(([enter,exit])=>s<Math.min(enter+48,exit));
 const cue=$('turnCue');
 if(!next||next[0]-s>Math.max(155,speed*3.6)){
  if(!cue.hidden)cue.hidden=true;
  return;
 }
 const [enter,,angle]=next;
 const left=angle<0;
 const remaining=Math.max(0,Math.ceil((enter-s)/5)*5);
 cue.hidden=false;
 cue.classList.toggle('left',left);
 cue.classList.toggle('soon',remaining<=Math.max(35,speed*1.2));
 put($('turnLabel'),(Math.abs(angle)>30?'SHARP ':'')+(left?'LEFT':'RIGHT'));
 put($('turnDist'),remaining?remaining+' M':'NOW');
}
const game=window.Northbound={
 bestScore:-999999,bestTime:0,keys:0,cmd:'',sound,
 save(h,t){
  this.bestScore=h;this.bestTime=t;best();
  try{localStorage.setItem('northbound.solana.v1',JSON.stringify([h,t]))}catch{}
 },
 course(raw){
  const [path,shore,turns]=JSON.parse(raw);
  this.turns=turns;
  this.path=path;
  const route='M'+path.join('L')+'Z';
  $('shore').setAttribute('d','M'+shore.join('L')+'Z');
  for(const id of ['circuit','covered'])$(id).setAttribute('d',route);
 },
 ready(){best()},
 render(mode,s,v,t,hits,passes,nos,dir,blink,boost,drift,damage,record,chain,score,policeHits,police){
  const name=modes[mode];
  if(body.dataset.mode!==name){
   if(mode!==1)release();body.dataset.mode=name;
   if(mode===2||mode===3){
    $('caption').textContent=mode===2?'Paused':'Lap complete';
    $('resume').textContent=mode===2?'Resume':'Race again';
    $('restart').hidden=mode===3;
    $('summary').innerHTML=mode===2?
     (body.classList.contains('mobile')?'Hold GAS to accelerate. Steer with the chevrons.<br>Brake and steer above 47 km/h to drift.<br>Tap the small arrows to signal. Hold NOS to boost.':'W A S D to drive. Brake and steer above 47 km/h to drift.<br>Space for NOS. Left or right click to signal.') :
     '<strong>'+(record?'NEW BEST · ':'')+score.toLocaleString('en-US')+' PTS</strong>'+fmt(t)+' &nbsp; / &nbsp; '+passes+' clean passes<br>'+hits+' total hits &nbsp; / &nbsp; '+policeHits+' police hits';
   }
  }
  if(mode!==1)return;
  turnCue(this.turns,s,v);
  const step=s/5000*this.path.length,idx=Math.floor(step);
  const a=this.path[idx%this.path.length],b=this.path[(idx+1)%this.path.length];
  $('driver').setAttribute('cx',a[0]+(b[0]-a[0])*(step-idx));
  $('driver').setAttribute('cy',a[1]+(b[1]-a[1])*(step-idx));
  $('covered').setAttribute('stroke-dasharray',Math.floor(s)+' 5001');
  if(this.lastScore!==score){
   this.lastScore=score;
   put($('points'),score.toLocaleString('en-US'));
  }
  put($('meters'),String(Math.floor(s)).padStart(4,'0'));put($('clock'),fmt(t));$('line').style.width=s/50+'%';
  put($('hits'),String(hits).padStart(2,'0'));$('hits').style.color=hits?'var(--red)':'';
  const gear=Math.min(6,1+Math.floor(v/14));
  put($('speed'),String(Math.round(v*3.6)).padStart(3,'0'));put($('gear'),String(gear));
  put($('percent'),Math.round(nos)+'%');$('fuel').style.width=nos+'%';
  $('signals').children[0].classList.toggle('lit',blink&&dir<0);
  $('signals').children[1].classList.toggle('lit',blink&&dir>0);
  const close=chain>1?'CLOSE PASS ×'+chain:'CLOSE PASS';
  put($('alert'),damage>0?(police?'POLICE HIT  −500':'TRAFFIC HIT  −100'):drift?'DRIFT':chain?close:boost?'NITRO':'');
  $('alert').classList.toggle('close',!!chain&&!drift&&damage<=0);
  $('alert').classList.toggle('hit',damage>0);
  $('race').classList.toggle('impact',damage>.86);
  if(motor&&!muted&&!document.hidden){
   const steer=Number(!!(game.keys&2))-Number(!!(game.keys&1));
   motor.drive(v,gear,!!(game.keys&4),boost,drift,steer,!!(game.keys&8),t);
   airGain.gain.setTargetAtTime(.00086*v+(boost?.136:0),audio.currentTime,.065);
  }
 }
};
try{
 const [h,t]=JSON.parse(localStorage.getItem('northbound.solana.v1'));
 if(Number.isInteger(h)&&Number.isFinite(t)&&t>0){game.bestScore=h;game.bestTime=t}
}catch{}
const racing=()=>body.dataset.mode==='race';
function action(cmd){
 if(body.dataset.mode==='loading')return;
 if(cmd==='pause'||cmd==='menu'||cmd==='restart')release();
 game.cmd=cmd;
}
function pause(){release();if(racing())action('pause')}
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('pointerdown',e=>{
 unlock();
 if(e.pointerType==='touch')body.classList.add('mobile');
 const btn=e.target.closest('button');
 if(btn){
  if(btn.dataset.key&&racing()){
   btn.setPointerCapture(e.pointerId);
   pressed.set(e.pointerId,+btn.dataset.key);sync();
  }
  return;
 }
 if(racing()&&e.pointerType==='mouse'&&(e.button===0||e.button===2))action(e.button===0?'left':'right');
});
document.addEventListener('pointermove',e=>{
 if(!pressed.has(e.pointerId))return;
 const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key]');
 let next=target?+target.dataset.key:0;
 // Bridge the visual gap between the steering buttons while sliding a thumb.
 if(!target && e.target.closest('#steer')){
  const r=$('steer').getBoundingClientRect();
  if(e.clientY>=r.top-14 && e.clientY<=r.bottom+14 && e.clientX>=r.left-18 && e.clientX<=r.right+18)
   next=e.clientX<r.left+r.width/2?1:2;
 }
 if(pressed.get(e.pointerId)!==next){pressed.delete(e.pointerId);pressed.set(e.pointerId,next);sync()}
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(event,e=>{
 if(pressed.delete(e.pointerId))sync();
});
for(const btn of document.querySelectorAll('[data-cmd]'))btn.onclick=()=>{btn.blur();action(btn.dataset.cmd)};
$('audio').onclick=()=>{muted=!muted;muted?silence():unlock();$('audio').textContent=muted?'Sound off':'Sound on'};
if(!document.fullscreenEnabled)$('full').hidden=true;
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
const binds={KeyA:1,ArrowLeft:1,KeyD:2,ArrowRight:2,KeyW:4,ArrowUp:4,KeyS:8,ArrowDown:8,Space:16};
window.addEventListener('keydown',e=>{
 if(e.repeat)return;
 unlock();
 if(binds[e.code]){
  e.preventDefault();
  if(body.dataset.mode==='menu'&&e.code==='KeyW')action('start');
  pressed.set(e.code,binds[e.code]);sync();
 }else if(e.code==='Enter'){e.preventDefault();action('start')}
 else if(e.code==='KeyP'||e.code==='Escape'){if(racing())pause();else if(body.dataset.mode==='paused')action('start');else if(body.dataset.mode==='result')action('menu')}
 else if(e.code==='KeyR'&&body.dataset.mode!=='menu')action('restart');
 else if(e.code==='KeyM')$('audio').click();
});
window.addEventListener('keyup',e=>{if(pressed.delete(e.code))sync()});
