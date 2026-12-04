(() => {
  'use strict';
  const DATA=__FIREFLY_DATA__;
  const AIM = [.15, 1.65, 0];
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const ID_FONT = '400 9px '+MONO, XYZ_FONT = '4.5px '+MONO;
  const EMPTY = Object.freeze({targets: Object.freeze([]), links: Object.freeze([]), trails: Object.freeze([]), hitPoints: Object.freeze([])});
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

  function trackingSettings(values = {}) {
    const number = (name, fallback, low, high) =>
      clamp(Number.isFinite(values[name]) ? values[name] : fallback, low, high);
    return {
      maxTargets: Math.round(number('maxTargets',6,1,12)), captureRate: number('captureRate',24,1,24),
      boxSize: number('boxSize',20,12,40), lineWidth: number('lineWidth',1,.5,2),
      curve: number('curve',.6,0,1), connections: Math.round(number('connections',3,0,8)),
      labels: values.labels !== false, duty: number('duty',.38,.15,1),
      dashed: values.dashed !== false, trail: number('trail',.22,0,.8)
    };
  }

  function positions(sceneTime) {
    return DATA.map(({id, base, seed}) => {
      const phase = sceneTime * (.11 + .055*seed) + id*2.4;
      return {
        id,
        position: [
          base[0] + Math.sin(phase)*.48,
          base[1] + Math.sin(phase*.71 + id)*.26,
          base[2] + Math.cos(phase*.83)*.38
        ],
        size: .017 + .012*seed,
        pulse: .45 + .55*(.5 + .5*Math.sin(sceneTime*.59 + id*1.7))**2
      };
    });
  }

  function particleList(frame) {
    if (frame.particles == null) return positions(frame.sceneTime).map((p, slot) => ({...p, slot}));
    if (!Array.isArray(frame.particles)) return [];
    const seen = new Set(), particles = [];
    for (const [slot, p] of frame.particles.slice(0,64).entries()) {
      if (!p || !Number.isSafeInteger(p.id) || p.id < 0 || seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.trackable === false || !(p.alpha > .025) || !Array.isArray(p.position) || p.position.length !== 3 || !p.position.every(Number.isFinite)) continue;
      if (!Number.isFinite(p.size) || p.size <= 0) continue;
      particles.push({...p, slot, size:clamp(p.size,.001,.20)});
    }
    return particles;
  }

  // All currently visible interaction candidates, independent of transient locks.
  function projectVisible(frame) {
    const {camera,width,height,visibility}=frame;
    const basis=cameraFrame(camera,width,height);
    if (!basis || !visibility) return [];
    const points=[];
    for (const particle of particleList(frame)) {
      if (!(visibility[particle.slot*4]>127)) continue;
      const point=projectWithFrame(particle.position,camera,width,height,basis);
      if (point.visible) points.push({...particle,...point});
    }
    return points;
  }

  function cameraFrame(camera, width, height) {
    const front = AIM.map((v, i) => v-camera[i]);
    const distance = Math.hypot(...front);
    if (!distance || !Number.isFinite(distance) || width <= 0 || height <= 0) return null;
    for (let i=0; i<3; i++) front[i] /= distance;
    const right = cross(front, [0, 1, 0]);
    const horizontal = Math.hypot(...right);
    if (horizontal < 1e-7) return null;
    for (let i=0; i<3; i++) right[i] /= horizontal;
    return {front, right, up: cross(right, front), focalPixels: height*1.58/Math.max(1, 1.11*height/width)};
  }

  function projectWithFrame(position, camera, width, height, frame) {
    const relative = position.map((v, i) => v-camera[i]);
    const depth = frame ? dot(relative, frame.front) : 0;
    if (depth <= .001) return {x: NaN, y: NaN, depth, scale: 0, visible: false};
    const scale = frame.focalPixels / depth;
    const x = width*.5 + dot(relative, frame.right)*scale;
    const y = height*.5 - dot(relative, frame.up)*scale;
    return {x, y, depth, scale, visible: x >= 0 && x <= width && y >= 0 && y <= height};
  }

  function project(position, camera, width, height) {
    return projectWithFrame(position, camera, width, height, cameraFrame(camera, width, height));
  }

  function overlaps(a, b, gap = 3) {
    return a.x < b.x+b.w+gap && a.x+a.w+gap > b.x && a.y < b.y+b.h+gap && a.y+a.h+gap > b.y;
  }
  function readout(value) {
    const fixed = Math.abs(value) < .005 ? 0 : value;
    return (fixed < 0 ? '−' : '+') + Math.abs(fixed).toFixed(2);
  }

  function labelFor(target, occupied, width, bottom, top, measure, showCoordinates) {
    const box = target.box;
    const first = 'F'+String(target.id+1).padStart(2, '0');
    const coordinates = target.position.map((v, i) => 'XYZ'[i]+readout(v)).join(' ');
    for (const lines of (showCoordinates ? [[first, coordinates], [first]] : [[first]])) {
      const w = Math.ceil(Math.max(...lines.map(measure)))+2;
      const h = lines.length === 2 ? 19 : 12;
      const right = box.x+box.w+7, left = box.x-w-7;
      const above = box.y-h-5, below = box.y+box.h+5;
      const candidates = [
        [right, box.y-1], [left, box.y-1], [box.x, above], [box.x, below],
        [box.x+box.w-w, above], [box.x+box.w-w, below]
      ];
      for (const [x, y] of candidates) {
        const label = {x: Math.round(x), y: Math.round(y), w, h, lines};
        if (label.x<6 || label.x+w>width-6 || label.y<top || label.y+h>bottom) continue;
        if (occupied.every(rect => !overlaps(rect, label))) return label;
      }
    }
    return null;
  }

  // Trim at the bracket in the direction of the actual departure/arrival tangent.
  function frameEdge(frame, toX, toY) {
    const dx=toX-frame.x, dy=toY-frame.y;
    const fraction=(frame.box.w*.5+1)/Math.max(.001, Math.abs(dx),Math.abs(dy));
    return [frame.x+dx*fraction,frame.y+dy*fraction];
  }

  function connection(a, b, beat, curve, width, top, bottom) {
    const dx=b.x-a.x, dy=b.y-a.y;
    if (Math.max(Math.abs(dx),Math.abs(dy))<(a.box.w+b.box.w)/2+11) return null;
    let c1=null, c2=null;
    if (curve>0) {
      // Long near-straight sweeps alternate with tighter returns. The two
      // asymmetric handles make the occasional elliptical turn near a target.
      const signature=(a.id*17+b.id*23+beat*19)%97;
      const length=Math.hypot(dx,dy), nx=-dy/length, ny=dx/length;
      const returnArc=signature%4===0, sign=signature%2 ? 1 : -1;
      const reach=Math.min(length, width*.52, (bottom-top)*.81);
      const bend=sign*curve*reach*(returnArc ? .79 : .12+.32*(signature%11)/10);
      const along1=returnArc ? .21 : .29;
      const along2=returnArc ? 1+.32*curve : .71;
      c1=[clamp(a.x+dx*along1+nx*bend,3,width-3),clamp(a.y+dy*along1+ny*bend,top,bottom)];
      c2=[clamp(a.x+dx*along2+nx*bend*(returnArc ? .73 : .91),3,width-3),
          clamp(a.y+dy*along2+ny*bend*(returnArc ? .73 : .91),top,bottom)];
    }
    const [x1,y1]=frameEdge(a, ...(c1 || [b.x,b.y]));
    const [x2,y2]=frameEdge(b, ...(c2 || [a.x,a.y]));
    return {from:a.id, to:b.id, x1,y1,x2,y2,c1,c2};
  }

  function plan(frame, measure, settings, projected) {
    const {width, height, camera, sceneTime, visibility, reduced} = frame;
    const mobile = width <= 720;
    const top = Number.isFinite(frame.topInset) ? Math.max(0, frame.topInset) : (mobile ? 126 : 80);
    const bottom = height-30;
    const basis = cameraFrame(camera, width, height);
    if (!basis || !visibility || !frame.enabled || !(frame.intensity>0) || bottom<=top) return EMPTY;
    const visible = [];
    for (const firefly of particleList(frame)) {
      if (!(visibility[firefly.slot*4]>127)) continue;
      const point = projectWithFrame(firefly.position, camera, width, height, basis);
      if (!point.visible) continue;
      const side = clamp(settings.boxSize * clamp(.83 + firefly.size*point.scale*.061,.84,1.19),12,40);
      const margin = Math.min(40, Math.round(side)+4)*.5+1;
      if (point.y-margin<top || point.y+margin>bottom || point.x-margin<4 || point.x+margin>width-4) continue;
      const candidate={...firefly,...point,side,box:{w:Math.round(side)}};
      visible.push(candidate);
      projected.set(firefly.id,candidate);
    }
    // Consecutive IDs are not necessarily spatial neighbours. The permutation
    // gives independent groups without reidentifying any of the tracked points.
    visible.sort((a,b) => (a.id*7 % 13) - (b.id*7 % 13));
    const clock = reduced ? 0 : Math.max(0, frame.time);
    const beat = Math.floor(clock*settings.captureRate);
    const acquiring = !reduced && clock-beat/settings.captureRate < Math.min(.06,.28/settings.captureRate);
    const capacity=Math.min(visible.length,settings.maxTargets,mobile ? 4 : frame.particles == null ? DATA.length : 64);
    const expected=capacity*settings.duty;
    // Dither only the fractional last lock over groups of three beats. A single
    // visible point can rest; in a larger group the other locks remain on screen.
    const phase=(.5+Math.floor(beat/3)*.61803398875)%1;
    const limit=reduced && capacity ? Math.max(1,Math.round(expected)) : Math.floor(expected+phase);
    const handoff=settings.duty===1 ? beat : Math.floor(beat*.63);
    const offset=!reduced && visible.length>limit ? handoff%visible.length : 0;
    const targets = [], boxes = [];
    for (let i=0; i<visible.length && targets.length<limit; i++) {
      const p = visible[(offset+i)%visible.length];
      // With spare candidates the newest lock is at the tail. When every visible
      // point is already held, reacquire a single bracket and leave its peers alone.
      const slot = visible.length>limit ? limit-1 : beat%Math.max(1,visible.length);
      const enter = acquiring && targets.length===slot;
      const side = Math.min(40, Math.round(p.side)+(enter ? 1 : 0));
      const box = {x: p.x-side*.5, y: p.y-side*.5, w: side, h: side};
      if (boxes.some(rect => overlaps(rect, box, 1))) continue;
      targets.push({...p, box, enter});
      boxes.push(box);
    }
    const occupied = [...boxes];
    for (const target of targets) {
      target.label = labelFor(target, occupied, width, bottom, top, measure, settings.labels);
      if (target.label) occupied.push(target.label);
    }

    const links=[], pairs=[];
    for (let a=0; a<targets.length; a++) {
      for (let b=a+1; b<targets.length; b++) {
        const link=connection(targets[a], targets[b], beat, settings.curve, width, top, bottom);
        if (link) pairs.push(link);
      }
    }
    const maxLinks=Math.min(settings.connections,pairs.length);
    const drawn=new Set(), deferred=[];
    for (let k=0; k<pairs.length && links.length<maxLinks; k++) {
      const link=pairs[(beat*5+k)%pairs.length];
      if (drawn.has(link.from)&&drawn.has(link.to)) {
        deferred.push(link);
      } else {
        drawn.add(link.from); drawn.add(link.to); links.push(link);
      }
    }
    if (links.length<maxLinks) links.push(...deferred.slice(0,maxLinks-links.length));
    return {targets, links};
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    let drawn=false, disposed=false, lastTime=-Infinity;
    let held=[], fading=[];
    function resetHistory() {
      held=[]; fading=[]; lastTime=-Infinity;
    }
    function erase() {
      if (!drawn || !ctx) return;
      ctx.setTransform(1,0,0,1,0,0);
      ctx.clearRect(0,0,canvas.width,canvas.height);
      drawn=false;
    }
    function clear() {
      resetHistory();
      erase();
    }
    function trailsFor(frame, settings, projected, links) {
      if (frame.reduced || settings.trail===0 || settings.connections===0 || !projected.size) {
        resetHistory();
        return [];
      }
      const time=frame.time;
      if (time<lastTime || time-lastTime>settings.trail) resetHistory();
      const beat=Math.floor(Math.max(0,time)*settings.captureRate);
      const active=links.map(link=>({
        from:link.from,to:link.to,beat,curve:settings.curve,
        until:(beat+1)/settings.captureRate,
        key:link.from+'/'+link.to+'/'+(settings.curve ? beat : 'line')+'/'+settings.curve
      }));
      const keys=new Set(active.map(link=>link.key));
      for (const old of held) {
        if (!keys.has(old.key)) fading.push({...old, end:Math.min(time,old.until)});
      }
      const cap=Math.min(12,settings.connections*2);
      fading=fading.filter(link=>
        !keys.has(link.key) && time-link.end<settings.trail && projected.has(link.from) && projected.has(link.to)
      ).slice(-cap);
      held=active;
      lastTime=time;
      const top=Number.isFinite(frame.topInset) ? Math.max(0,frame.topInset) : (frame.width<=720 ? 126 : 80);
      const tails=[];
      for (const old of fading) {
        // Keep identities and bend phase, never old screen coordinates. The
        // endpoints follow this exact frame even after the two boxes release.
        const line=connection(projected.get(old.from),projected.get(old.to),old.beat,old.curve,frame.width,top,frame.height-30);
        const age=time-old.end;
        if (line) tails.push({...line, alpha:.12*(1-age/settings.trail)**1.65, age});
      }
      return tails;
    }
    function traceLink(link) {
      ctx.moveTo(link.x1,link.y1);
      if (link.c1) ctx.bezierCurveTo(...link.c1,...link.c2,link.x2,link.y2);
      else ctx.lineTo(link.x2,link.y2);
    }
    function render(frame) {
      if (disposed || !ctx) return EMPTY;
      const width=frame.width, height=frame.height;
      const dpr=clamp(frame.dpr || 1, 1, 2);
      const w=Math.max(0,Math.round(width*dpr)), h=Math.max(0,Math.round(height*dpr));
      if (canvas.width!==w) canvas.width=w;
      if (canvas.height!==h) canvas.height=h;
      erase();
      if (!frame.enabled || frame.hidden || !frame.visibility || !(frame.intensity>0) || !w || !h) {
        resetHistory();
        return EMPTY;
      }
      ctx.setTransform(w/width,0,0,h/height,0,0);
      const settings=trackingSettings(frame.settings);
      const projected=new Map();
      const selection = plan(frame, (text, line) => {
        ctx.font = line === 0 ? ID_FONT : XYZ_FONT;
        return ctx.measureText(text).width;
      }, settings, projected);
      const trails=trailsFor(frame,settings,projected,selection.links);
      const overlay={...selection,trails,hitPoints:projectVisible(frame)};
      if (!overlay.targets.length && !trails.length) return overlay;
      drawn=true;
      ctx.strokeStyle='#fff'; ctx.fillStyle='#fff'; ctx.lineCap='butt'; ctx.lineJoin='miter';
      // A restrained overlay: finer strokes, quiet corners, and only a small hold accent.
      ctx.lineWidth=settings.lineWidth*.6+(frame.lineBoost>0 ? .3 : 0);
      ctx.setLineDash(settings.dashed ? [1.5,5] : []);
      for (const trail of trails) {
        ctx.globalAlpha=trail.alpha;
        ctx.lineDashOffset=-trail.age*17;
        ctx.beginPath(); traceLink(trail); ctx.stroke();
      }
      ctx.globalAlpha=.27; ctx.lineDashOffset=0;
      ctx.setLineDash(settings.dashed ? [2,5] : []);
      ctx.beginPath();
      for (const link of overlay.links) traceLink(link);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const target of overlay.targets) {
        const {x, y, w, h} = target.box, tick = Math.min(6, w*.28);
        ctx.globalAlpha=.12; ctx.lineWidth=settings.lineWidth*.6; ctx.strokeRect(x,y,w,h);
        ctx.globalAlpha=target.enter ? .53 : .39; ctx.lineWidth=settings.lineWidth*.6;
        ctx.beginPath();
        for (const [cx,cy,dx,dy] of [[x,y,1,1],[x+w,y,-1,1],[x+w,y+h,-1,-1],[x,y+h,1,-1]]) {
          ctx.moveTo(cx+dx*tick,cy); ctx.lineTo(cx,cy); ctx.lineTo(cx,cy+dy*tick);
        }
        ctx.stroke();
      }
      ctx.textBaseline='top';
      for (const {label} of overlay.targets) {
        if (!label) continue;
        ctx.globalAlpha=.58; ctx.font=ID_FONT;
        ctx.shadowColor='rgba(0,0,0,.8)'; ctx.shadowBlur=2;
        ctx.fillText(label.lines[0],label.x,label.y+1);
        if (label.lines.length>1) {
          ctx.globalAlpha=.42; ctx.font=XYZ_FONT;
          ctx.fillText(label.lines[1],label.x,label.y+13);
        }
      }
      ctx.shadowBlur=0; ctx.globalAlpha=1;
      return overlay;
    }
    return {render, clear, dispose() {clear(); disposed=true;}};
  }

  window.CavernTracking = Object.freeze({positions, project, projectVisible, create});
})();
