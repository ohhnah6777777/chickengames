// Runs inside the same-origin game wrapper. Flush synchronously before its
// iframe disappears, rather than relying on a delayed polling snapshot.
export function autosaveScript(key: string) {
  return `
var KEY=${JSON.stringify(key)};
var OWNER=KEY+":"+Date.now()+":"+Math.random();
var ACTIVE="cg-active-save";
function gameKey(k){return k.indexOf("cg-")!==0&&k.indexOf("kootz-")!==0&&!/^(sb-|supabase\\.)|auth.?token|access.?token|refresh.?token/i.test(k);}
window.kootzFlushSave=function(){
  try {
    var s=localStorage,d={};
    if(s.getItem(ACTIVE)!==OWNER)return;
    for(var i=0;i<s.length;i++){var k=s.key(i);if(k&&gameKey(k))d[k]=s.getItem(k);}
    var text=JSON.stringify(d);
    if(s.getItem(KEY)!==text)s.setItem(KEY,text);
  }catch(e){}
};
try{
  var previous=localStorage.getItem(ACTIVE);
  localStorage.setItem(ACTIVE,OWNER);
  var saved=JSON.parse(localStorage.getItem(KEY)||"null");
  if(saved===null&&previous&&previous.indexOf(KEY+":")!==0)saved={};
  if(saved&&typeof saved==="object"&&!Array.isArray(saved)){
    var old=[];
    for(var i=0;i<localStorage.length;i++){var name=localStorage.key(i);if(name&&gameKey(name))old.push(name);}
    for(var i=0;i<old.length;i++)localStorage.removeItem(old[i]);
    for(var k in saved)if(gameKey(k)&&typeof saved[k]==="string")localStorage.setItem(k,saved[k]);
  }
}catch(e){}
addEventListener("storage",function(e){if(e.key===null||gameKey(e.key))window.kootzFlushSave();});
addEventListener("pagehide",window.kootzFlushSave);
addEventListener("beforeunload",window.kootzFlushSave);
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")window.kootzFlushSave();});
setInterval(window.kootzFlushSave,250);
`;
}

export function flushGameFrame(frame: HTMLIFrameElement | null) {
  if (!frame) return;
  try {
    const win = frame.contentWindow as (Window & { kootzFlushSave?: () => void }) | null;
    win?.kootzFlushSave?.();
  } catch { /* External games cannot expose their storage to the site. */ }
}