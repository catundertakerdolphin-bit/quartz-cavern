/* Connect the pure particle simulation to gestures, GPU hit tests, and sound. */
(function(global){
 'use strict';
 global.createCavernPlay=function(options){
  const sim=global.CavernFireflyGame.create({seeds:options.seeds,reduced:options.reduced});
  let active=false,view=null,mask=null,snapshot=sim.snapshot(),effects=null,unlocked=false,muted=false,volume=options.volume??.25,keyHeld=false,disposed=false,ready=Promise.resolve(false),tapRevision=0;
  const say=text=>options.status?.(text);
  const changed=()=>options.input?.();
  function sfx(method,arg,tapRequest=null){const engine=effects,at=Date.now();ready.then(ok=>{if(ok&&active&&!disposed&&!muted&&effects===engine&&(tapRequest===null||tapRequest===tapRevision)&&Date.now()-at<(tapRequest===null?250:1500))engine?.[method](arg);});}
  function events(tapRequest=null){for(const e of sim.drainEvents()){
   if(e.kind==='split'){sfx('split',e,tapRequest);say(e.generation===0?'Three smaller lights. Tap one to scatter it.':'The light scatters into dust.');}
   if(e.kind==='merge'){sfx('merge',e);say('The swarm has gathered into one light.');}
   if(e.kind==='burst'){sfx('burst',e);say('The swarm scatters into light dust.');}
   if(e.kind==='rebirth'){sfx('rebirth',e);say('A new swarm is forming.');}
   if(e.kind==='holdstart')say('Keep holding to gather the swarm.');
   if(e.kind==='release'){effects?.release();if(e.reason!=='burst')say(e.reason==='auto'?'The swarm has dispersed.':'The fireflies drift back.');}
  }}
  function unlock(){
   if(muted||disposed)return;
   try{if(!effects){effects=global.createCavernInteractionAudio();effects.setVolume(volume);effects.setMuted(false);}
    const engine=effects,pending=engine.unlock({retry:true});
    const attempt=Promise.resolve(pending).then(ok=>{if(ready===attempt&&effects===engine&&!disposed){unlocked=!!ok;options.soundChanged?.();}return !!ok;}).catch(()=>{if(ready===attempt&&effects===engine&&!disposed){unlocked=false;options.soundChanged?.();say('Sound is unavailable. Try the Sound control.');}return false;});
    ready=attempt;options.soundChanged?.();
   }catch(_){say('Sound is unavailable.');}
  }
  function hit(x,y,type){
   if(!active||!view||!mask)return null;
   const points=global.CavernTracking.projectVisible({...view,visibility:mask});
   let best=null,bestD=Infinity;
   for(const p of points){const d=Math.hypot(p.x-x,p.y-y),radius=Math.max(type==='touch'?25:17,p.size*p.scale*1.8+7);
    if(d<=radius&&d<bestD){bestD=d;best={kind:'firefly',id:p.id};}}
   return best;
  }
  function tap(target,point){
   if(!active)return;
   const request=++tapRevision;
   if(target){if(sim.tap(target.id)){snapshot=sim.snapshot();events(request);changed();}}
   else if(view){const id=options.renderer.pickCrystal({...point,width:view.width,height:view.height});if(id!==null){sfx('crystal',id,request);say('The crystal rings.');options.crystalHit?.(id);changed();}}
  }
  const gestures=global.CavernGestures.create({hitTest:hit,unlock,tap,hold(target){const ok=sim.beginHold(target.id);snapshot=sim.snapshot();events();changed();return ok;},release(reason){sim.releaseHold(reason);snapshot=sim.snapshot();events();changed();},drag:(dx,dy)=>options.drag?.(dx,dy),pinch:d=>options.pinch?.(d)});
  function cancel(){gestures.cancel();keyHeld=false;sim.cancel();snapshot=sim.snapshot();events();effects?.release();}
  function setEnabled(on){
   if(disposed||active===!!on)return;
   cancel();active=!!on;view=null;mask=null;
   if(!active){effects?.dispose();effects=null;unlocked=false;sim.reset();snapshot=sim.snapshot();options.soundChanged?.();}
   say(active?'Tap a firefly to split it. Hold to gather the swarm.':'');
   options.toggle?.(active);changed();
  }
  function advance(dt,sceneTime,now){
   if(active){gestures.tick(now);let remaining=Math.max(0,Math.min(1,dt));do{const step=Math.min(.05,remaining);snapshot=sim.update(step,sceneTime);remaining-=step;}while(remaining>.000001);events();if(snapshot.holdingId!==null)effects?.hold(snapshot.tension);}
   return snapshot;
  }
  function pointer(type,e,now){if(!active)return false;if(type==='move'&&!gestures.active)return true;if(type==='cancel')cancel();else gestures[type]?.(e,now);changed();return true;}
  function nearest(){
   if(!view||!mask)return null;
   const pts=global.CavernTracking.projectVisible({...view,visibility:mask});
   pts.sort((a,b)=>Math.hypot(a.x-view.width/2,a.y-view.height/2)-Math.hypot(b.x-view.width/2,b.y-view.height/2));
   return pts[0]?{kind:'firefly',id:pts[0].id}:null;
  }
  function key(e,up=false){
   if(!active)return false;
   if(e.key==='Escape'){cancel();return true;}
   if(e.key===' '){e.preventDefault?.();if(up){if(keyHeld){sim.releaseHold('keyboard');keyHeld=false;events();}}else if(!e.repeat&&!keyHeld){unlock();const target=nearest();if(target){keyHeld=sim.beginHold(target.id);events();}}return true;}
   if(e.key==='Enter'&&!up&&!e.repeat){e.preventDefault?.();unlock();tap(nearest(),{x:view?.width/2||0,y:view?.height/2||0});return true;}
   return false;
  }
  return {setEnabled,advance,pointer,key,cancel,unlock,
   useFrame(frame,visibility){view=frame;mask=visibility;},snapshot:()=>snapshot,
   reset(){tapRevision++;cancel();sim.reset();snapshot=sim.snapshot();view=null;mask=null;say('A new swarm. Tap a firefly.');changed();},
   setVolume(value){volume=Math.max(0,Math.min(1,value));effects?.setVolume(volume);},
   setMuted(value){muted=!!value;effects?.setMuted(muted);if(muted)effects?.release();options.soundChanged?.();},
   dispose(){if(disposed)return;cancel();disposed=true;active=false;effects?.dispose();effects=null;},
   get active(){return active;},get busy(){return gestures.active||keyHeld||snapshot.holdingId!==null;},get audible(){return active&&!!effects&&unlocked&&!muted;}
  };
 };
})(window);
