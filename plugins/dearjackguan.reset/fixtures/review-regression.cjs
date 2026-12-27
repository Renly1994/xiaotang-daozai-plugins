// Synthetic inputs only. Tests exercise the actual refresh/action interface and stream decoder.
const fs=require("node:fs");
const vm=require("node:vm");
const assert=require("node:assert/strict");
const path=require("node:path");
const context=vm.createContext({console:{log(){}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../main.js"),"utf8"),context);
const now=Date.parse("2026-12-27T10:58:00+08:00");
const iso=t=>new Date(t).toISOString();
const checked=now-60000;
const version=n=>n.toString(16).padStart(16,"0");
const products=["codex","antigravity","claude"];
const source=(key,opts={})=>{
  const time=opts.checked??checked, server=opts.server??now-10000;
  const raw={
    schemaVersion:1,product:key,timezone:"Asia/Shanghai",today:"2026-12-27",checkedAt:opts.checkedText??iso(time),
    monitor:{status:opts.monitor??"healthy"},version:version(opts.version??1),serverNow:server,
    stats:{resets90:opts.resets??3,credits90:2,medianIntervalDays:2,lastResetDate:"2026-12-25"},
    calendar:[],
    current:{id:opts.id??"synthetic-event",type:"direct_reset",status:"announced",
      estimate:{from:iso(now-3600000),through:iso(now+3000000)},occurredOn:"2026-12-27",
      presentation:{status:"in_progress",scopeLabel:"THIRD_PARTY_SENTINEL_SCOPE",audienceZh:"THIRD_PARTY_SENTINEL_AUDIENCE",productsZh:"THIRD_PARTY_SENTINEL_PRODUCTS"},
      posts:[{id:"fake-post",author:"example_author",url:"https://x.com/example_author/status/1234567890",
        publishedAt:iso(checked),text:"THIRD_PARTY_SENTINEL_TEXT",fullText:"THIRD_PARTY_SENTINEL_FULL",
        originalText:"THIRD_PARTY_SENTINEL_ORIGINAL",fullOriginalText:"THIRD_PARTY_SENTINEL_ENGLISH",context:[{author:"someone",text:"THIRD_PARTY_SENTINEL_QUOTE"}]}]},
    lastLanded:null
  };
  if(opts.noRevision){delete raw.version;delete raw.serverNow;}
  const table=[];
  function enc(v){
    if(v===null)return -5;
    const idx=table.length;table.push(null);
    if(Array.isArray(v))table[idx]=v.map(enc);
    else if(v && typeof v==="object"){
      const obj={};for(const [k,val] of Object.entries(v))obj["_"+enc(k)]=enc(val);
      table[idx]=obj;
    }else table[idx]=v;
    return idx;
  }
  enc({loaderData:{[key+"-reset"]:raw}});
  return {status:"ready",text:"<script>window.__reactRouterContext.streamController.enqueue("+JSON.stringify(JSON.stringify(table))+");</script>"};
};
const initialSources=Object.fromEntries(products.map(k=>[k,source(k)]));
const refresh=(over={},storage={},time=now,actionId="")=>{
  const input={now:time,storage,sources:{...initialSources,...over}};
  return actionId?context.action({...input,action:{id:actionId}}):context.refresh(input);
};
const txt=r=>JSON.stringify(r);
const noCurrent=r=>{assert.ok(!txt(r).includes("已开始分批下发"));assert.ok(!txt(r).includes("等待额度重置生效"));assert.notEqual(r.status.state,"succeeded")};
let count=0;
function test(name,f){f();count++;console.log("PASS",name);}
let good=refresh();
test("healthy fresh real source clock and progress",()=>{
  assert.equal(good.status.state,"succeeded");
  assert.equal(good.status.observed_at,Math.floor(checked/1000));
  assert.ok(txt(good).includes("已开始分批下发"));
});
for(const monitor of ["delayed","unknown","offline","unhealthy","error",""]){
  test("untrusted "+JSON.stringify(monitor)+" preserves history",()=>{
    const r=refresh({codex:source("codex",{monitor,checked:now-30000,resets:99,id:"untrusted-event"})},good.storage);
    noCurrent(r);assert.equal(r.storage.records.codex.stats.resets,3);assert.equal(r.storage.records.codex.checkedAt,iso(checked));
    assert.ok(txt(r).includes("原预计 2026-12-27"));assert.ok(txt(r).includes("上次预告"));
    assert.ok(!txt(r).includes("untrusted-event"));
  });
}
test("delay without trusted record fails closed",()=>{
  const r=refresh({codex:source("codex",{monitor:"delayed"})});noCurrent(r);
  assert.equal(r.storage.records.codex,undefined);assert.ok(!JSON.stringify(r.canvas).includes("synthetic-event"));
});
test("invalid check time without prior never passes execution time",()=>{
  const r=refresh({codex:source("codex",{checkedText:"invalid"})});
  noCurrent(r);assert.equal(r.status.observed_at,undefined);assert.equal(r.storage.records.codex,undefined);
});
test("future check time with prior keeps original time",()=>{
  const r=refresh({codex:source("codex",{checked:now+1000})},good.storage);
  noCurrent(r);assert.equal(r.status.observed_at,Math.floor(checked/1000));
});
test("expired source at 30 minutes is historical",()=>{
  const r=refresh({},good.storage,checked+30*60000);
  noCurrent(r);assert.equal(r.status.observed_at,Math.floor(checked/1000));assert.equal(r.status.alert,"数据较旧");
});
test("offline preserves original, no current ETA",()=>{
  const r=refresh({codex:{status:"offline"}},good.storage);noCurrent(r);
  assert.equal(r.storage.records.codex.checkedAt,iso(checked));assert.equal(r.status.alert,"同步失败");
});
test("revoked source drops history and observed_at",()=>{
  const r=refresh({codex:{status:"unconfigured"}},good.storage);noCurrent(r);
  assert.equal(r.storage.records.codex,undefined);assert.equal(r.status.observed_at,undefined);
});
test("wrong product source preserves only own historical record",()=>{
  const r=refresh({codex:source("claude")},good.storage);noCurrent(r);assert.equal(r.storage.records.codex.product,"codex");
});
test("earlier conflicting response cannot overwrite",()=>{
  const r=refresh({codex:source("codex",{checked:checked-3000,id:"other",resets:4})},good.storage);
  noCurrent(r);assert.equal(r.storage.records.codex.stats.resets,3);assert.equal(r.status.alert,"公告内容冲突");
});
let conflict;
test("same check/revision, same-length changed facts on interactive path",()=>{
  const different=source("codex",{resets:9,id:"different-event"});
  // Pad both encodings to equal lengths without changing the stream payload.
  const h=initialSources.codex.text, n=Math.max(h.length,different.text.length);
  const started=refresh({codex:{...initialSources.codex,text:h.padEnd(n," ")}});
  different.text=different.text.padEnd(n," ");
  conflict=refresh({codex:different},started.storage,now,"tab_codex");
  noCurrent(conflict);assert.equal(conflict.storage.records.codex.stats.resets,3);assert.equal(conflict.status.alert,"公告内容冲突");
});
test("same time, changed version without later server time rejected",()=>{
  const r=refresh({codex:source("codex",{version:2,resets:9})},good.storage);noCurrent(r);assert.equal(r.status.alert,"公告内容冲突");
});
test("same version, later server timestamp and different facts rejected",()=>{
  const r=refresh({codex:source("codex",{server:now-1000,resets:9})},good.storage);noCurrent(r);assert.equal(r.storage.records.codex.stats.resets,3);
});
test("same time, no source revision rejected",()=>{
  const r=refresh({codex:source("codex",{noRevision:true,resets:9})},good.storage);noCurrent(r);
});
let corrected;
test("explicit different new version and increasing generation permits correction",()=>{
  corrected=refresh({codex:source("codex",{version:2,server:now-1000,resets:9,id:"corrected-event"})},conflict.storage);
  assert.equal(corrected.status.state,"succeeded");assert.equal(corrected.storage.records.codex.stats.resets,9);
});
test("replay old accepted version even with newer generation rejects",()=>{
  const r=refresh({codex:source("codex",{version:1,server:now,resets:3})},corrected.storage);
  noCurrent(r);assert.equal(r.storage.records.codex.stats.resets,9);
});
test("same accepted response cannot clear prior same-time conflict",()=>{
  const r=refresh({},conflict.storage);noCurrent(r);assert.equal(r.status.alert,"公告内容冲突");
});
test("new checkedAt restores after conflict",()=>{
  const r=refresh({codex:source("codex",{checked:now-1000,server:now,version:3,resets:6})},conflict.storage);
  assert.equal(r.status.state,"succeeded");assert.equal(r.storage.records.codex.stats.resets,6);
});
test("normal same healthy source recovers after temporary offline",()=>{
  const down=refresh({codex:{status:"offline"}},good.storage);
  const up=refresh({},down.storage);assert.equal(up.status.state,"succeeded");
});
test("another platform stays separate; tab switch does not extend validity",()=>{
  const r=refresh({codex:source("codex",{monitor:"delayed"})},good.storage,now,"tab_claude");
  assert.equal(r.status.label,"Claude");assert.equal(r.status.observed_at,Math.floor(checked/1000));assert.equal(r.storage.issues.codex,"更新延迟");
});
test("source text/translation/citation and images neither rendered nor stored",()=>{
  assert.ok(!txt(good).includes("THIRD_PARTY_SENTINEL"));
  assert.ok(!txt(good).includes('"image":'));
  assert.ok(txt(good).includes("https://x.com/example_author/status/1234567890"));
  assert.ok(txt(good).includes("https://aihot.news/codex-reset"));
});
test("legacy stored prose removed on offline historical view",()=>{
  const legacy=JSON.parse(JSON.stringify(good.storage));
  legacy.records.codex.event.posts[0].fullText="THIRD_PARTY_SENTINEL_LEGACY";
  legacy.records.codex.event.presentation.audienceZh="THIRD_PARTY_SENTINEL_LEGACY_SCOPE";
  const r=refresh({codex:{status:"offline"}},legacy);noCurrent(r);assert.ok(!txt(r).includes("THIRD_PARTY_SENTINEL"));
});
const flatten=nodes=>nodes.flatMap(n=>n.group?flatten(n.group):[n]);
for(const background of ["transparent","black"]){
  test(background+" theme survives navigation, refresh and first-load failure",()=>{
    const check=out=>{
      const nodes=flatten(out.canvas.nodes);
      const boxes=nodes.filter(n=>n.rect&&!n.hit&&n.id!=="platform-pill");
      assert.ok(boxes.length>=2);
      for(const n of boxes)assert.equal(n.fill,background==="black"?"#000000":"#00000000");
      for(const n of nodes.filter(n=>n.text))assert.equal(n.fill==="#000000",background==="transparent");
      for(const n of nodes.filter(n=>n.hit))assert.equal(n.fill,"#FFFFFF00");
    };
    const input={now,settings:{background},sources:initialSources};
    let out=context.refresh({...input,storage:good.storage});
    check(out);
    for(const key of ["claude","antigravity","codex"]){
      out=context.action({...input,storage:out.storage,action:{id:"tab_"+key}});
      assert.equal(out.storage.selected,key);
      check(out);
    }
    check(context.refresh({...input,sources:{codex:{status:"offline"}}}));
  });
}
test("only active tab changes animate; selector, labels and page use stable ids",()=>{
  const pill=r=>r.canvas.nodes.find(n=>n.id==="platform-pill");
  const panes=r=>r.canvas.nodes.find(n=>n.group).group;
  const geometry={codex:[3,3,112,27],antigravity:[115,3,150,27],claude:[265,3,119,27]};
  let out=good;
  assert.ok(!txt(out.canvas).includes('"animate"'));
  for(const k of ["antigravity","claude","codex","claude","antigravity","codex"]){
    const before=out;
    out=refresh({},out.storage,now,"tab_"+k);
    assert.deepEqual([...pill(out).rect],geometry[k]);
    assert.equal(pill(out).animate.ease,"spring");
    assert.equal(pill(out).animate.ms,270);
    const tabs=out.canvas.nodes.filter(n=>n.hit?.action);
    assert.equal(tabs.length,2);
    assert.ok(!tabs.some(n=>n.hit.action==="tab_"+k));
    const pane=panes(out).find(n=>n.id==="pane-"+k);
    const start=panes(before).find(n=>n.id===pane.id);
    assert.equal(start.translate[0],Math.sign(pill(out).rect[0]-pill(before).rect[0])*7);
    assert.equal(pane.translate[0],0);
    assert.equal(pane.animate.ms,210);
    assert.equal(panes(out).filter(n=>n.group.length).length,1);
    assert.ok(panes(out).filter(n=>n!==pane).every(n=>!n.group.length&&!n.animate));
    assert.ok(!txt(refresh({},out.storage).canvas).includes('"animate"'));
    assert.ok(!txt(refresh({},out.storage,now,"tab_"+k).canvas).includes('"animate"'));
  }
});
test("switching into an offline tab animates without exposing prior links",()=>{
  const bad=refresh({claude:{status:"offline"}},{selected:"codex"},now,"tab_claude");
  assert.equal(bad.canvas.height,182);
  assert.ok(bad.canvas.nodes.find(n=>n.id==="platform-pill").animate);
  const links=flatten(bad.canvas.nodes).flatMap(n=>n.hit?.open?[n.hit.open]:[]);
  assert.deepEqual([...links],["https://aihot.news/claude-reset"]);
});
console.log(count+" review regression cases passed");
if(process.argv.includes("--cover-json"))fs.writeFileSync(path.join(__dirname,"cover-canvas.json"),JSON.stringify(good.canvas));
