'use strict';
// Each stem loops on its own clock. Keep phase through throttle changes.
class Powertrain {
 static files=['idle','low','high','growl','rubber','shift'];
 static preload=Powertrain.files.map(name=>fetch('audio/'+name+'.wav').then(r=>{
  if(!r.ok)throw Error('Missing sound: '+name);
  return r.arrayBuffer();
 }).catch(e=>{console.warn(e);return null}));
 constructor(ctx){
  this.ctx=ctx;
  this.out=ctx.createGain();
  this.out.gain.value=0;
  this.engine=ctx.createGain();
  this.filter=ctx.createBiquadFilter();
  this.filter.type='lowpass';
  this.filter.Q.value=.48;
  this.filter.frequency.value=1900;
  this.engine.connect(this.filter).connect(this.out);
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-8;
  limiter.knee.value=5;limiter.ratio.value=5;limiter.attack.value=.003;limiter.release.value=.1;
  this.out.connect(limiter).connect(ctx.destination);
  this.tyres=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain();
  this.tyres.connect(this.out);
  this.loops={};
  this.running=false;
  this.lastPop=-10;
  this.loaded=Promise.all(Powertrain.preload.map(async(req,i)=>{
   const data=await req;
   if(!data)return;
   const name=Powertrain.files[i];
   const buffer=await ctx.decodeAudioData(data.slice(0));
   if(name==='shift'){this.popSample=buffer;return}
   if(name==='rubber'){
    this.loop('squeal',buffer,this.tyres);
    const scrub=ctx.createBiquadFilter();
    scrub.type='lowpass';scrub.frequency.value=1100; scrub.Q.value=.56;
    scrub.connect(this.tyres);
    this.loop('scrub',buffer,scrub,.41);
   }else this.loop(name,buffer,this.engine);
  })).catch(e=>console.warn('Sound decoding:',e));
 }
 loop(name,buffer,output,offset=0){
  const c=this.ctx,source=c.createBufferSource(),level=c.createGain();
  source.buffer=buffer;source.loop=true;
  level.gain.value=0;
  source.connect(level).connect(output);
  source.start(0,offset);
  this.loops[name]={source,level};
 }
 stem(name,rate,volume,t,fade=.042){
  const l=this.loops[name];if(!l)return;
  l.source.playbackRate.setTargetAtTime(rate,t,.026);
  l.level.gain.setTargetAtTime(volume,t,fade);
 }
 pop(t,rate,volume){
  if(!this.popSample||t-this.lastPop<.155)return;
  const c=this.ctx,s=c.createBufferSource(),g=c.createGain();
  s.buffer=this.popSample;s.playbackRate.value=rate;
  g.gain.value=volume;
  s.connect(g).connect(this.out);s.start(t+.014);
  this.lastPop=t;
 }
 stop(){
  this.running=false;
  const t=this.ctx.currentTime;
  this.out.gain.cancelScheduledValues(t);
  this.out.gain.setTargetAtTime(0,t,.009);
 }
 drive(v,gear,gas,boost,drift,steer,brake,raceTime){
  const t=this.ctx.currentTime;
  const fresh=!this.running||raceTime<this.prevTime;
  const dt=fresh?0:Math.min(.1,Math.max(.001,raceTime-this.prevTime));
  const load=boost?1.16:drift?.67:gas&&!brake?1:0;
  if(fresh){
   this.out.gain.setTargetAtTime(.82,t,.013);
   this.running=true;this.prevGear=gear;this.prevLoad=0;
   this.shift=-10;this.slide=0;this.lift=-10;
   this.rpm=1000;
  }
  const up=gear>this.prevGear;
  if(up&&load>.5&&raceTime>.22){
   this.shift=t;
   this.pop(t,.92+gear*.02,.36);
  }else if(this.prevLoad>.8&&load===0&&v>23&&!brake){
   this.lift=t;
   this.pop(t,.81+.09*Math.sin(t*30),.135);
  }else if(gear<this.prevGear&&gear===this.prevGear-1&&brake&&v>13){
   this.pop(t,1.31,.105);
  }
  const since=t-this.shift;
  const cut=since<.103?Math.sin(Math.PI*Math.sqrt(since/.103)):0;
  const overrun=Math.exp(-(t-this.lift)*6);
  // The HUD advances every 14 m/s. Higher gears have closer ratios.
  const base=[0,950,4090,4950,5510,5910,6300][gear];
  const portion=Math.min(1,Math.max(0,(v-(gear-1)*14)/(gear===6?15:14)));
  let rpm=base+(7560-base)*portion;
  if(gear===1)rpm+=load*1220*(1-portion);
  if(drift)rpm=Math.min(8060,rpm+780+210*Math.sin(t*21));
  rpm+=load*130+boost*225+27*Math.sin(t*12.4)+18*Math.sin(t*29);
  this.rpm+=(rpm-this.rpm)*(1-Math.exp(-dt*(since<.14?45:25)));
  const r=this.rpm;
  const top=Math.max(0,Math.min(1,(r-3000)/3250));
  const idle=Math.max(0,Math.min(1,(2750-r)/1580));
  const effort=.33+.67*load;
  const punch=1-cut*.84;
  const open=effort*punch;
  this.filter.frequency.setTargetAtTime(860+load*4300+r*.16+overrun*880,t,.034);
  this.stem('idle',Math.min(2.6,r/920),idle*(.29+load*.21),t);
  this.stem('low',r/3000,(1-.82*top)*(.67-.31*idle)*open,t,.016);
  this.stem('high',r/7200,Math.sqrt(top)*.47*open,t,.014);
  this.stem('growl',.50+r/8800,(.105+load*.423+overrun*.135)*punch,t,.021);
  this.slide+=((drift?1:0)-this.slide)*(1-Math.exp(-dt*(drift?16:12)));
  const slip=this.slide,heat=Math.min(1,v/59);
  const pitch=.67+heat*.16+slip*.17+.025*Math.sin(t*16)+.011*Math.sin(t*41);
  this.stem('squeal',pitch,slip*(.32+.19*heat),t,.024);
  this.stem('scrub',pitch*.716,slip*(.29-.08*heat),t,.042);
  if(this.tyres.pan)this.tyres.pan.setTargetAtTime(-steer*.27,t,.068);
  this.prevLoad=load;this.prevGear=gear;this.prevTime=raceTime;
 }
}
if(typeof module!=='undefined')module.exports=Powertrain;
