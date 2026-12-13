'use strict';
const $=id=>document.getElementById(id);
const body=document.body;
const modes=['menu','race','paused','result'];
const touch=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches||innerWidth<1024;
body.classList.toggle('mobile',touch);
const buttons=document.querySelectorAll('[data-key]');
const pressed=new Map();
const fmt=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0');
const put=(node,text)=>{if(node.textContent!==text)node.textContent=text};
let audio,osc,gain,air,airGain,muted=false;
function unlock(){
 if(muted)return;
 try{
 if(!audio){
  audio=new (window.AudioContext||window.webkitAudioContext)();
  gain=audio.createGain();gain.gain.value=0;gain.connect(audio.destination);
  osc=audio.createOscillator();osc.type='triangle';osc.connect(gain);osc.start();
  const noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  air=audio.createBufferSource();air.buffer=noise;air.loop=true;
  airGain=audio.createGain();airGain.gain.value=0;airGain.connect(audio.destination);
  air.connect(airGain);air.start();
 }
 if(audio.state==='suspended')audio.resume().catch(()=>{});
 }catch{}
}
function silence(){if(gain){gain.gain.value=0;airGain.gain.value=0}}
function sound(type){
 if(!gain||muted)return;
 const t=audio.currentTime,g=audio.createGain();
 if(type==='pass'){
  const whoosh=audio.createBufferSource(),filter=audio.createBiquadFilter();
  whoosh.buffer=air.buffer;filter.type='lowpass';
  filter.frequency.setValueAtTime(2100,t);filter.frequency.exponentialRampToValueAtTime(240,t+.28);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.24,t+.045);
  g.gain.exponentialRampToValueAtTime(.001,t+.29);
  whoosh.connect(filter);filter.connect(g);g.connect(audio.destination);whoosh.start();whoosh.stop(t+.3);
  return;
 }
 const src=audio.createOscillator();
 const tick=type==='tick';
 src.type=tick?'sine':'sawtooth';src.frequency.value=tick?990:125;
 src.frequency.exponentialRampToValueAtTime(tick?420:30,t+(tick?.035:.28));
 g.gain.value=tick?.055:type==='rail'?.07:.19;g.gain.exponentialRampToValueAtTime(.001,t+(tick?.04:.29));
 src.connect(g);g.connect(audio.destination);src.start();src.stop(t+.31);
}
function best(){
 document.querySelectorAll('.best').forEach(el=>el.innerText=game.bestHits===9999?'':'BEST RUN\n'+game.bestHits+' HITS / '+fmt(game.bestTime));
}
function release(){pressed.clear();sync();silence()}
function sync(){
 let mask=0;
 // The newest steering press wins while the other hand is releasing the old one.
 for(const key of pressed.values())mask=(key&3)?(mask&~3)|key:mask|key;
 game.keys=mask;
 buttons.forEach(btn=>btn.classList.toggle('down',[...pressed.values()].includes(+btn.dataset.key)));
}
const game=window.Northbound={
 bestHits:9999,bestTime:0,keys:0,cmd:'',sound,
 save(h,t){
  this.bestHits=h;this.bestTime=t;best();
  try{localStorage.setItem('northbound.v1',JSON.stringify([h,t]))}catch{}
 },
 ready(){best()},
 render(mode,s,v,t,hits,passes,nos,dir,blink,boost,drift,damage,record,chain){
  const name=modes[mode];
  if(body.dataset.mode!==name){
   if(mode!==1)release();body.dataset.mode=name;
   if(mode===2||mode===3){
    $('caption').textContent=mode===2?'Paused':'Finish';
    $('resume').textContent=mode===2?'Resume':'Race again';
    $('restart').hidden=mode===3;
    $('summary').innerHTML=mode===2?
     (body.classList.contains('mobile')?'Hold GAS to accelerate. Steer with the chevrons.<br>Brake and steer above 47 km/h to drift.<br>Tap the small arrows to signal. Hold NOS to boost.':'W A S D to drive. Brake and steer above 47 km/h to drift.<br>Space for NOS. Left or right click to signal.') :
     '<strong>'+(record?'NEW BEST · ':'')+hits+' HITS</strong>'+passes+' clean passes &nbsp; / &nbsp; '+fmt(t);
   }
  }
  if(mode!==1)return;
  put($('meters'),String(Math.floor(s)).padStart(4,'0'));put($('clock'),fmt(t));$('line').style.width=s/50+'%';
  put($('hits'),String(hits).padStart(2,'0'));$('hits').style.color=hits?'var(--red)':'';
  put($('speed'),String(Math.round(v*3.6)).padStart(3,'0'));put($('gear'),String(Math.min(6,1+Math.floor(v/14))));
  put($('percent'),Math.round(nos)+'%');$('fuel').style.width=nos+'%';
  $('signals').children[0].classList.toggle('lit',blink&&dir<0);
  $('signals').children[1].classList.toggle('lit',blink&&dir>0);
  const close=chain>1?'CLOSE PASS ×'+chain:'CLOSE PASS';
  put($('alert'),damage>0?'TRAFFIC HIT +1':drift?'DRIFT':chain?close:boost?'NITRO':'');
  $('alert').classList.toggle('close',!!chain&&!drift&&damage<=0);
  $('alert').classList.toggle('hit',damage>0);
  if(gain&&!muted){
   const now=audio.currentTime;
   osc.frequency.setTargetAtTime(44+Math.min(13,v)*5.6+Math.max(0,v-13)%14*3.35,now,.04);
   gain.gain.setTargetAtTime(.068+.00065*v,now,.05);
   airGain.gain.setTargetAtTime(drift?.084:boost?.043:.00025*v,now,.04);
  }
 }
};
try{
 const [h,t]=JSON.parse(localStorage.getItem('northbound.v1'));
 if(Number.isInteger(h)&&h>=0&&Number.isFinite(t)&&t>0){game.bestHits=h;game.bestTime=t}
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

