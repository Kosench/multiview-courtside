"use strict";

const View = (() => {
  const modes=["grid","focus","free","pair"];
  const colors=["#9f88ff","#66b3ff","#3ddbb4","#fbc453","#fe8857","#ff708e"];
  function rect(r) {
    if (!r || ![r.x,r.y,r.w,r.h].every(v=>Number.isFinite(v) && v>=0 && v<=1)
        || !r.w || !r.h) return null;
    const z=Number.isSafeInteger(r.z) && r.z>=0 && r.z<1000000 ? r.z : 1;
    return {x:r.x,y:r.y,w:r.w,h:r.h,z};
  }
  // Positions refer to numbered slots, so a layout can be reused with new URLs.
  function preset(value) {
    if (!value || typeof value.name!=="string" || !modes.includes(value.mode)) return null;
    const name=value.name.trim().slice(0,40);
    const {mode,order}=value;
    if (!name || !Array.isArray(order) || !order.length || new Set(order).size!==order.length ||
        !order.every(i=>Number.isInteger(i) && i>=0 && i<order.length)) return null;
    const result={name,mode,order};
    if (mode==="free") {
      if (!Array.isArray(value.rects) || value.rects.length!==order.length) return null;
      result.rects=value.rects.map(rect);
      if (result.rects.some(r=>!r)) return null;
    }
    return result;
  }
  function remaining(deadline,now) {
    const seconds=Math.max(0,Math.ceil((deadline-now)/1000));
    return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  }
  function workspace() {
    let slots=[],lastId;
    const numbers=new Map();
    const labels=new Map(),templates=new Map();
    const number=c=>numbers.get(c.id);
    const name=c=>labels.get(c.id)?.name || c.name;
    const color=c=>labels.get(c.id)?.color || "";
    const previous=channels=>channels.find(c=>c.id===lastId && c!==channels[0]);

    function sync(channels,favorites) {
      const active=new Set(channels.map(c=>c.id));
      slots=[...new Set([...slots.filter(id=>active.has(id)),...active])];
      numbers.clear();
      slots.forEach((id,i)=>numbers.set(id,i+1));
      if (!active.has(lastId)) lastId=undefined;
      const kept=new Set([...active,...favorites.map(c=>c.id)]);
      for (const id of labels.keys()) if (!kept.has(id)) labels.delete(id);
    }
    function promote(channels,c) {
      const i=channels.findIndex(item=>item.id===c.id);
      if (i<=0) return;
      lastId=channels[0].id;
      [channels[0],channels[i]]=[channels[i],channels[0]];
    }
    function rename(c,title,tint) {
      const name=typeof title==="string" ? title.trim().slice(0,48) : "";
      const color=colors.includes(tint) ? tint : "";
      if (name || color) labels.set(c.id,{name,color});
      else labels.delete(c.id);
    }
    function capture(name,mode,channels,rects) {
      const item=preset({name,mode,order:channels.map(c=>number(c)-1),rects});
      if (!item || templates.has(item.name)) return false;
      templates.set(item.name,item);
      return true;
    }
    function resolve(name,channels) {
      const item=templates.get(name);
      if (!item || item.order.length!==channels.length) return null;
      const byId=new Map(channels.map(c=>[c.id,c]));
      const ordered=item.order.map(i=>byId.get(slots[i]));
      if (ordered.some(c=>!c)) return null;
      const manual=new Map();
      item.rects?.forEach((r,i)=>manual.set(ordered[i].id,{...r}));
      return {mode:item.mode,channels:ordered,manual};
    }
    function settings() {
      return {slots:[...slots],labels:[...labels],presets:[...templates.values()]};
    }
    function restore(data,channels,favorites,merge=false) {
      if (!merge && Array.isArray(data.slots)) slots=data.slots;
      for (const entry of Array.isArray(data.labels) ? data.labels : []) {
        if (!Array.isArray(entry) || typeof entry[0]!=="string" || labels.has(entry[0])) continue;
        rename({id:entry[0]},entry[1]?.name,entry[1]?.color);
      }
      for (const raw of Array.isArray(data.presets) ? data.presets : []) {
        const item=preset(raw);
        if (item && !templates.has(item.name)) templates.set(item.name,item);
      }
      sync(channels,favorites);
    }
    return {sync,number,name,color,previous,promote,rename,capture,resolve,settings,restore,
      presets:()=>templates.values(),deletePreset:key=>templates.delete(key)};
  }
  return {modes,colors,rect,preset,remaining,workspace};
})();
if (typeof module!=="undefined") module.exports=View;
