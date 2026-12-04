/* Pointer arbitration: tap / deliberate hold / camera drag / pinch. Times in ms. */
(function(global){
 'use strict';
 global.CavernGestures=Object.freeze({create(callbacks){
  const points=new Map();let gesture=null,pinch=0;
  const call=(name,...args)=>callbacks[name]?.(...args);
  const distance=()=>{const [a,b]=points.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
  function stopHold(reason){if(gesture?.held){gesture.held=false;call('release',reason);}}
  function cancel(){stopHold('cancel');points.clear();gesture=null;pinch=0;}
  function down(e,now){
   if(e.button>0)return;
   call('unlock');points.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(points.size===1){gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,since:now,target:call('hitTest',e.clientX,e.clientY,e.pointerType),threshold:e.pointerType==='touch'?12:8,dragged:false,held:false,hadHold:false,blocked:false};}
   else {stopHold('multitouch');if(gesture)gesture.blocked=true;pinch=distance();}
  }
  function move(e){
   const old=points.get(e.pointerId);if(!old)return;
   points.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(points.size>=2){const d=distance();if(pinch)call('pinch',pinch-d);pinch=d;return;}
   if(!gesture||gesture.id!==e.pointerId||gesture.blocked)return;
   const total=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y);
   if(!gesture.dragged&&total>gesture.threshold){stopHold('drag');gesture.dragged=true;call('drag',e.clientX-gesture.x,e.clientY-gesture.y);}
   else if(gesture.dragged)call('drag',e.clientX-old.x,e.clientY-old.y);
   gesture.lastX=e.clientX;gesture.lastY=e.clientY;
  }
  function tick(now){
   if(points.size!==1||!gesture||gesture.blocked||gesture.dragged||gesture.hadHold||gesture.target?.kind!=='firefly')return;
   if(now-gesture.since>=420){gesture.hadHold=true;gesture.held=call('hold',gesture.target)!==false;}
  }
  function up(e,now){
   if(!points.has(e.pointerId))return;
   // Touch/pen acquire browser user activation on release, unlike a mouse.
   // Resume in this synchronous event stack before dispatching its tap sound.
   if(e.pointerType==='touch'||e.pointerType==='pen')call('unlock');
   // A long press between low-rate frames still becomes a hold, never a split.
   tick(now);
   if(gesture?.id===e.pointerId){
    stopHold('release');
    if(!gesture.blocked&&!gesture.dragged&&!gesture.hadHold)call('tap',gesture.target,{x:gesture.lastX,y:gesture.lastY});
    gesture=null;
   }
   points.delete(e.pointerId);pinch=0;
   if(!points.size)gesture=null;
  }
  return{down,move,up,tick,cancel,get active(){return points.size>0;},get holding(){return !!gesture?.held;}};
 }});
})(window);
