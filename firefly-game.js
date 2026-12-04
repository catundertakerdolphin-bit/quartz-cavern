(() => {
  'use strict';
  const TAU=2*Math.PI, CAP=64;
  const durations={holding:6,merged:1.5,burst:2.65,rebirth:2.35};
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};

  function create({seeds,reduced=false}) {
    const homes=seeds.map(f=>({id:f.id,seed:f.seed,base:Array.from(f.base)}));
    if(homes.length>CAP)throw Error('Too many initial fireflies');
    let particles=[],pending=new Map(),events=[],held=null,holdAge=0;
    let phase='idle',phaseStart=0,core=null;
    let seconds=0,sceneTime=0,taps=0,tension=0,warmth=0,revision=0,nextId=0;

    function rootPosition(slot) {
      const f=homes[slot],phase=(reduced?0:sceneTime)*(.11+.055*f.seed)+f.id*2.4;
      return [f.base[0]+.65*Math.sin(phase),
        f.base[1]+Math.min(.35,Math.max(.1,f.base[1]-.12))*Math.sin(phase*.71+f.id),
        f.base[2]+.52*Math.cos(phase*.83)];
    }
    function newRoot(slot,initial) {
      const f=homes[slot],id=initial?f.id:nextId++;
      return {id,slot,seed:f.seed,generation:0,radius:.017+.012*f.seed,born:initial?-10:seconds,
        origin:[0,0,0],flight:[0,0,0],pull:[0,0,0],stretch:0,expires:Infinity};
    }
    function homeOf(p) {
      if(p.source){
        const spread=1-Math.exp(-1.6*Math.max(0,seconds-p.born));
        return p.source.map((v,k)=>v+p.flight[k]*spread);
      }
      const pos=rootPosition(p.slot);
      if(p.generation===0)return pos;
      const age=seconds-p.born,spread=1-Math.exp(-2.8*age);
      for(let k=0;k<3;k++) {
        const drift=reduced ? 0 : .027*(Math.sin(age*(.38+p.seed*.26)+p.seed*9+k*2)-Math.sin(p.seed*9+k*2));
        pos[k]+=p.origin[k]+p.flight[k]*spread+drift;
      }
      return pos;
    }
    function positionOf(p) {return homeOf(p).map((x,i)=>x+p.pull[i]);}
    function describe(p) {
      const age=seconds-p.born;
      const pulseTime=reduced?0:sceneTime;
      const phase=TAU*p.seed+p.slot*1.7, frequency=.78+p.seed*.92;
      const pulse=reduced?.8:.34+.60*(.5+.5*Math.sin(pulseTime*frequency+phase))**2+.06*(.5+.5*Math.cos(pulseTime*(.63+p.seed*.2)-phase));
      let alpha=1;
      if(p.generation===0)alpha=smooth(age/1.8);
      if(p.generation===2)alpha=smooth((p.expires-seconds)/1.65);
      if(p.generation===1 && p.expires!==Infinity)alpha=smooth((p.expires-seconds)/1.2);
      alpha*=1-(p.dimming||0);
      return {id:p.id,position:positionOf(p),size:p.radius*(1+.8*p.stretch),pulse,seed:p.seed,
        generation:p.generation,trackable:p.generation<2&&alpha>.05,alpha};
    }
    function snapshot() {
      return {particles:particles.map(describe),holdingId:held,phase,phaseProgress:durations[phase]?clamp((seconds-phaseStart)/durations[phase],0,1):0,tension,warmth,lineBoost:held===null?0:1,revision};
    }
    function initialize(initial) {
      phase='idle';phaseStart=0;core=null;pending.clear();events=[];held=null;holdAge=0;seconds=0;taps=0;tension=0;warmth=0;
      if(initial)nextId=1+Math.max(-1,...homes.map(h=>h.id));
      particles=homes.map((_,slot)=>newRoot(slot,initial));
      if(!initial)particles.forEach(p=>{p.born=-10;});
      revision++;
    }
    function event(kind,p,reason) {
      const e={kind,id:p.id,generation:p.generation,seed:p.seed};
      if(reason!==undefined)e.reason=reason;
      events.push(e);
    }
    function usable(id) {
      const p=particles.find(f=>f.id===id);
      return p && p.generation<2 && describe(p).trackable ? p : null;
    }
    function reserve(n) {
      // Only transient descendants are replaceable. Prefer the oldest dust,
      // then the oldest released child. Keeping roots makes every cycle replayable.
      while(particles.length+n>CAP){
        let index=-1;
        for(let i=0;i<particles.length;i++){
          const f=particles[i];
          if(!f.generation || f.id===held)continue;
          if(index<0 || f.generation>particles[index].generation ||
             (f.generation===particles[index].generation && f.born<particles[index].born))index=i;
        }
        if(index<0)return false;
        particles.splice(index,1); revision++;
      }
      return true;
    }
    function scheduleRoots() {
      const present=new Set(particles.filter(p=>p.generation===0).map(p=>p.slot));
      const missing=homes.map((_,i)=>i).filter(i=>!present.has(i)&&!pending.has(i));
      // Stagger condensation early enough for every returning light to finish within five seconds.
      missing.forEach((slot,i)=>pending.set(slot,seconds+2.05+1.14*(i+.5)/missing.length));
    }
    function tap(id) {
      if(phase!=='idle')return false;
      const parent=usable(id);
      if(!parent)return false;
      const start=positionOf(parent),root=rootPosition(parent.slot),generation=parent.generation+1;
      const count=generation===1?3:3+(parent.id%2);
      const parentIndex=particles.indexOf(parent);
      particles.splice(parentIndex,1);
      if(!reserve(count)){particles.splice(parentIndex,0,parent);return false;}
      const angle=parent.seed*TAU+parent.id*.77;
      for(let i=0;i<count;i++){
        const childId=nextId++,seed=hash(childId+parent.seed),a=angle+i*TAU/count;
        const dir=[Math.cos(a),.68*Math.sin(a),.58*Math.sin(a+parent.seed*2.5)];
        const range=(generation===1?.20:.25)*(.76+.48*seed)*(reduced?.58:1);
        particles.push({id:childId,slot:parent.slot,seed,generation,radius:parent.radius*(generation===1?.65:.46),
          born:seconds,origin:start.map((v,k)=>v-root[k]+dir[k]*parent.radius*.84),flight:dir.map(v=>v*range),
          pull:[0,0,0],stretch:0,expires:generation===2?seconds+2.4+.23*seed:Infinity});
      }
      taps++;revision++;event('split',parent);
      if(taps%5===0)scheduleRoots();
      return true;
    }
    function beginHold(id) {
      if(phase!=='idle')return false;
      const p=usable(id);if(!p)return false;
      phase='holding';phaseStart=seconds;held=id;holdAge=0;tension=0;
      p.expires=Infinity;
      event('holdstart',p);
      return true;
    }
    function releaseHold(reason='pointerup') {
      if(phase!=='holding')return false;
      const p=particles.find(f=>f.id===held);
      if(p)event('release',p,reason);
      phase='idle';held=null;holdAge=0;
      return true;
    }
    function merge(anchor) {
      phaseStart+=durations.holding;phase='merged';
      const focus=positionOf(anchor);
      anchor.source=focus;anchor.flight=[0,0,0];anchor.pull=[0,0,0];anchor.stretch=1;anchor.dimming=0;
      particles=[anchor];core=anchor;warmth=1;tension=1;pending.clear();taps=0;revision++;
      event('merge',anchor);
    }
    function burst() {
      phaseStart+=durations.merged;phase='burst';held=null;tension=0;
      event('release',core,'burst');event('burst',core);
      particles=[];
      const count=48;
      // Golden-angle directions fill a sphere evenly; range and lifetime vary per mote.
      for(let i=0;i<count;i++){
        const id=nextId++,seed=hash(id+core.seed),angle=i*Math.PI*(3-Math.sqrt(5))+TAU*core.seed;
        const y=1-2*(i+.5)/count,h=Math.sqrt(1-y*y),range=(.65+1.1*seed)*(reduced?.55:1);
        particles.push({id,slot:core.slot,seed,generation:2,radius:.006+.006*seed,born:phaseStart,
          source:core.source,flight:[Math.cos(angle)*h*range,y*range,Math.sin(angle)*h*range],
          pull:[0,0,0],stretch:0,expires:phaseStart+2.35+.9*hash(id+5)});
      }
      revision++;
    }
    function rebirth(){
      phaseStart+=durations.burst;phase='rebirth';event('rebirth',core);
      // Keep the last fading dust within the shared GPU slot budget.
      reserve(homes.length);
      homes.forEach((_,slot)=>{
        const p=newRoot(slot,false);
        p.born=phaseStart+.55*(slot/Math.max(1,homes.length-1));
        particles.push(p);
      });
      revision++;
    }
    function update(dt,worldTime) {
      const step=clamp(Number.isFinite(dt)?dt:0,0,.10);
      if(Number.isFinite(worldTime))sceneTime=worldTime;
      seconds+=step;
      const previousCount=particles.length;
      particles=particles.filter(p=>p.expires>seconds);
      if(particles.length!==previousCount)revision++;
      if(phase==='merged' || phase==='burst' || phase==='rebirth'){
        if(phase==='merged' && seconds+1e-8>=phaseStart+durations.merged)burst();
        if(phase==='burst'||phase==='rebirth')warmth*=Math.exp(-step*1.45);
        if(phase==='burst' && seconds+1e-8>=phaseStart+durations.burst)rebirth();
        if(phase==='rebirth' && seconds+1e-8>=phaseStart+durations.rebirth){phase='idle';core=null;}
        return snapshot();
      }
      for(const [slot,due] of pending){
        if(seconds+.000001<due || !reserve(1))continue;
        particles.push(newRoot(slot,false));pending.delete(slot);revision++;
      }
      const anchor=held===null?null:particles.find(p=>p.id===held);
      const chase=1-Math.exp(-step*4.5);
      if(anchor){
        holdAge=seconds-phaseStart;
        tension=smooth(holdAge/durations.holding);
        warmth+=(smooth((holdAge-1.5)/3.7)-warmth)*chase;
      }else{
        tension*=Math.exp(-step*3.3);
        warmth*=Math.exp(-step*1.45);
      }
      const focus=anchor?positionOf(anchor):null;
      const gather=chase+(1-chase)*smooth((holdAge-5.1)/.9);
      for(const p of particles){
        const home=homeOf(p);
        const toward=focus&&p!==anchor&&p.generation<2 ? tension : 0;
        for(let k=0;k<3;k++){
          const desired=toward*(focus?focus[k]-home[k]:0);
          p.pull[k]+=(desired-p.pull[k])*(toward?gather:chase);
        }
        // Transfer light to the core as the glow overlaps; a cancelled hold relights gradually.
        if(anchor&&p!==anchor&&p.generation<2)p.dimming=Math.max((p.dimming||0)*(1-chase),.94*smooth((holdAge-5.25)/.75));
        else if(p.dimming)p.dimming*=1-chase;
        p.stretch+=((p===anchor?tension:0)-p.stretch)*chase;
        if(p.generation===1 && p.id!==held && particles.length>42 && seconds-p.born>20 && p.expires===Infinity)p.expires=seconds+1.2;
      }
      if(anchor&&holdAge>=durations.holding-1e-8)merge(anchor);
      return snapshot();
    }
    initialize(true);
    return {update,tap,beginHold,releaseHold,cancel:()=>releaseHold('cancel'),
      reset(){initialize(false);return snapshot();},snapshot,drainEvents(){const out=events;events=[];return out;}};
  }
  window.CavernFireflyGame=Object.freeze({create});
})();
