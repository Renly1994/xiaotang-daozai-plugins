// 重置预告 · 岛仔 SDK 1。每个平台只接受时间不倒退的公告，原始检查时间单独保存。
const PRODUCTS = [
  { key: "codex", name: "Codex", width: 112, credits: true },
  { key: "antigravity", name: "Antigravity", width: 150, credits: false },
  { key: "claude", name: "Claude", width: 119, credits: true }
];
const AUTHORS = {
  thsottiaux: ["Tibo", "tibo"], ajambrosino: ["Andrew", "andrew"],
  _mohansolo: ["Varun", "mohansolo"], claudedevs: ["ClaudeDevs", "claudedevs"],
  lydiahallie: ["Lydia", "lydiahallie"]
};
const COLORS = {
  bg:"#1B2326", edge:"#374346", subtle:"#334043", ink:"#EFF4F3", text:"#C5D1D4",
  muted:"#ABBBC0", sea:"#7ED4B4", amber:"#E8C16C", orange:"#F58061", link:"#1CDEDF"
};
const W = 387, H = 349, TOP = 39, BOTTOM = 277, STATS = 283;
const DAY = 86400000;
const BJ = 8 * 60 * 60 * 1000;
const MAX_AGE = 30 * 60 * 1000;
const limit = (text, n) => {
  const s = String(text || "").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufe0e\ufe0f]/g, "").trim();
  if(s.length<=n)return s;
  const c=Array.from(s.slice(0,n*2));
  return c.length>n ? c.slice(0,n-1).join("")+"…" : s;
};
const lineText = s => String(s || "").replace(/\s+/g," ").trim();
const linkFor = p => "https://aihot.news/" + p.key + "-reset";
const validLink = url => typeof url === "string" && url.length<=160 && /^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/[0-9]+$/.test(url);
function localISO(time) {
  const v = typeof time === "number" ? time : Date.parse(time);
  return Number.isFinite(v) ? new Date(v + BJ).toISOString() : "";
}
function stamp(time) {
  const iso = localISO(time);
  return iso ? iso.slice(5,10).replace("-","/")+" "+iso.slice(11,16) : "";
}
function md(date) {
  return date && /^\d{4}-\d\d-\d\d/.test(date) ? Number(date.slice(5,7))+"月"+Number(date.slice(8,10))+"日" : "—";
}
function windowLabel(estimate, now, historical=false) {
  if (!estimate) return "";
  const a=localISO(estimate.from), b=localISO(estimate.through);
  if (!a || !b) return "";
  const d=a.slice(0,10);
  const date=historical?d.slice(5).replace("-","/"):d===localISO(now).slice(0,10)?"今天":d===localISO(now+86400000).slice(0,10)?"明天":md(d);
  const t=a.slice(11,16), u=b.slice(11,16);
  if (d!==b.slice(0,10)) return date+" "+t+" – 次日 "+u;
  return date+" "+t+(t===u?"":" – "+u);
}
function monitoring(view, now) {
  const checked=Date.parse(view.checkedAt);
  const known=Number.isFinite(checked) && checked<=now;
  if (!known) return {ok:false,label:"检查时间未知"};
  const age=now-checked;
  const ok=age<MAX_AGE && view.monitor==="healthy";
  const label=age>=MAX_AGE?"数据较旧":ok?"监控正常":view.monitor==="delayed"?"更新延迟":"监控待确认";
  return {ok,label,checked,when:stamp(checked)};
}
function text(nodes, value, x, y, size, width, color=COLORS.text, weight=400, lines=1, align="left") {
  if (value) nodes.push({text:String(value),at:[x,y],size,fill:color,max_width:width,weight,lines,align});
}
function box(nodes, rect, r, fill, edge) {
  nodes.push({rect,r,fill,...(edge ? {stroke:edge,width:0.65} : {})});
}
function rule(nodes, x1,y1,x2,y2,stroke=COLORS.subtle) {
  nodes.push({line:[x1,y1,x2,y2],width:0.65,stroke});
}
function touch(nodes, rect, hit, hint) {
  nodes.push({rect,r:5,fill:"#FFFFFF00",hit,hover:{fill:"#FFFFFF12",hint}});
}
function tabBar(nodes, selected, issues) {
  box(nodes,[0.5,0.5,386,32],16,COLORS.bg,COLORS.edge);
  let x=3;
  for (const p of PRODUCTS) {
    const active=p===selected;
    if(active) box(nodes,[x,3,p.width,27],13.5,"#2D3C40","#425256");
    text(nodes,p.name,x+p.width/2,22,14.2,p.width-3,active?COLORS.ink:"#BAC6C9",active?700:500,1,"center");
    const issue=issues[p.key];
    if(issue)nodes.push({circle:[x+p.width-10,16.5,3],fill:COLORS.orange});
    if(!active) nodes.push({rect:[x,2,p.width,29],r:14,fill:"#FFFFFF00",hit:{action:"tab_"+p.key},hover:{fill:"#FFFFFF12",hint:issue?p.name+" · "+issue:"查看 "+p.name}});
    x+=p.width;
  }
}
function statusDot(nodes,value,y,tone) {
  nodes.push({circle:[14,y-4,6],fill:tone+"25"},{circle:[14,y-4,2.7],fill:tone});
  text(nodes,value,24,y,11.9,164,tone,500);
}
const isPending = e => e.status==="announced" && e.presentation?.status!=="likely_completed";
const cardEvent = e => e.type==="reset_credit";
// 监控页自带首屏公告、日历与原站统计。沿用单平台版的 React Router 数据入口，
// 只解析 JSON，绝不执行页面脚本。按产品名取路由，防止跨标签显示原帖。
const STREAM = "window.__reactRouterContext.streamController.enqueue(";
function readPage(html,key) {
  const start=html.indexOf(STREAM);
  const end=html.indexOf(");</script>",start);
  if(start<0 || end<0)throw Error("没有找到公告数据");
  const table=JSON.parse(JSON.parse(html.slice(start+STREAM.length,end)));
  const page=decodePageTable(table)?.loaderData?.[key+"-reset"];
  const view=pageView(page,key);
  // 页面版本和生成时间均由来源给出，缺一时按新页面完整校验。
  if(typeof page.version==="string" && /^[0-9a-f]{16,64}$/i.test(page.version) &&
     Number.isSafeInteger(page.serverNow) && page.serverNow>0) {
    view.revision={version:page.version,server:page.serverNow,offset:start,length:html.length};
  }
  return view;
}
function validStats(s) {
  return Number.isSafeInteger(s?.resets) && s.resets>=0 && Number.isSafeInteger(s.credits) && s.credits>=0 &&
    (s.interval===null || (Number.isFinite(s.interval) && s.interval>=0)) &&
    (s.last===null || (typeof s.last==="string" && /^\d{4}-\d\d-\d\d$/.test(s.last)));
}
function validEvent(e) {
  return e===null || (!!e?.id && ["direct_reset","reset_credit"].includes(e.type) &&
    ["confirmed","announced"].includes(e.status) && Array.isArray(e.posts) &&
    (!e.posts[0] || typeof e.posts[0].author==="string"));
}
function pageView(page,key) {
  const s=page?.stats;
  const stats={resets:s?.resets90,credits:s?.credits90,interval:s?.medianIntervalDays,last:s?.lastResetDate};
  if(page?.schemaVersion!==1 || page.product!==key || page.timezone!=="Asia/Shanghai" ||
     !Array.isArray(page.calendar) || !validStats(stats) ||
     !("current" in page) || !("lastLanded" in page)) throw Error("监控页结构有变化");
  const event=page.current || page.lastLanded;
  if(!validEvent(event))throw Error("公告格式有变化");
  // 日历可能只给出下一次的日期，不推测起止时刻。
  let nextDate="";
  const since=new Date(Date.parse(page.today+"T00:00:00Z")-89*DAY).toISOString().slice(0,10);
  stats.estimated=false;
  for(const r of page.calendar) {
    if(r.state==="estimated" && r.date>=since && r.date<=page.today)stats.estimated=true;
    if(page.current && r.state==="pending" && r.eventId!==event.id && r.date>=page.today &&
       (!nextDate || r.date<nextDate))nextDate=r.date;
  }
  return {checkedAt:page.checkedAt,monitor:page.monitor?.status,event,nextDate,stats};
}
function readPlatform(source,key) {
  if(!source || source.status==="unconfigured")
    return {waiting:true,error:"等待连接",detail:"请在岛仔的插件设置中允许读取 AIHOT 的公开重置监控页。"};
  if(source.status!=="ready")
    return {offline:source.status==="offline",error:"同步失败",detail:"本次没有收到 AIHOT 的数据。岛仔会自动重试，也可以点击下方链接查看原站。"};
  try {
    const page=readPage(source.text,key);
    return {record:recordFor(page,key),revision:page.revision};
  }
  catch(err) {
    console.log(key+" 监控页读取失败",err.message);
    return {error:"页面格式异常",detail:"本次收到的内容缺少公告或统计字段，请查看 AIHOT 原站。"};
  }
}
// 只保留画布使用的公开字段。每个平台一条，不存网页、脚本或整个日历。
function recordFor(view,key) {
  const s=view.stats,e=view.event;
  function postFields(p,length) {
    return {author:limit(p.author,40),text:limit(p.text,length),url:validLink(p.url)?p.url:""};
  }
  function articleFields(p) {
    const quote=p.context?.[0];
    return {...postFields(p,1100),id:limit(p.id,100),stage:limit(p.stage,6),publishedAt:limit(p.publishedAt,40),
      fullText:limit(p.fullText,1100),originalText:limit(p.originalText,1100),fullOriginalText:limit(p.fullOriginalText,1100),
      context:quote?[{...postFields(quote,400),relation:limit(quote.relation,20)}]:[]};
  }
  const info=e?.presentation;
  return {product:key,checkedAt:limit(view.checkedAt,40),monitor:limit(view.monitor,30),nextDate:limit(view.nextDate,10),
    stats:{resets:s.resets,credits:s.credits,interval:s.interval,last:s.last,estimated:!!s.estimated},
    event:!e?null:{id:limit(e.id,120),type:e.type,status:e.status,occurredOn:limit(e.occurredOn,10),
      confirmationBasis:limit(e.confirmationBasis,40),confirmedAt:limit(e.confirmedAt,40),
      estimate:e.estimate?{from:limit(e.estimate.from,40),through:limit(e.estimate.through,40)}:null,
      presentation:{status:limit(info?.status,40),scopeLabel:limit(info?.scopeLabel,200),
        audienceZh:limit(info?.audienceZh,500),productsZh:limit(info?.productsZh,200)},
      posts:e.posts[0]?[articleFields(e.posts[0])]:[]}};
}
function savedRecord(record,key,now) {
  if(record?.product!==key || typeof record.checkedAt!=="string" || !(Date.parse(record.checkedAt)<=now) ||
     !validStats(record.stats) || !validEvent(record.event))return null;
  return recordFor(record,key);
}
// 导入的 storage 和新页面均用 recordFor 规范化，先后顺序不影响字段比较。
function sameBulletin(a,b) {
  return a.nextDate===b.nextDate && JSON.stringify(a.stats)===JSON.stringify(b.stats) &&
    JSON.stringify(a.event)===JSON.stringify(b.event);
}
// 点击按钮时宿主通常交回同一个页面。只复用同一产品已经校验的版本；
// 页面的版本、生成时间或检查时间变动都会走正常的同步流程。
function sameResponse(source,key,r,checked) {
  if(source?.status!=="ready" || !r || typeof checked!=="string" || !checked || typeof source.text!=="string")return false;
  const h=source.text, i=r.offset;
  if(!Number.isSafeInteger(i) || i<0 || h.length!==r.length || !h.startsWith(STREAM,i) ||
     !Number.isSafeInteger(r.server) || typeof r.version!=="string" || !/^[0-9a-f]{16,64}$/i.test(r.version))return false;
  const end=h.indexOf(");</script>",i);
  if(end<0)return false;
  for(const token of [key+"-reset",r.version,String(r.server),checked]) {
    const at=h.indexOf(token,i);
    if(at<0 || at>=end)return false;
  }
  return true;
}
function syncPlatforms(sources,state,now,interactive) {
  const records={},checks={},issues={},views={},revisions={};
  for(const {key} of PRODUCTS) {
    const source=sources?.[key],prev=state.records?.[key];
    const priorTime=prev?.product===key?Date.parse(prev.checkedAt):NaN;
    const rev=state.revisions?.[key],lastCheck=state.checks?.[key];
    if(interactive && priorTime<=now && sameResponse(source,key,rev,lastCheck)) {
      const known=savedRecord(prev,key,now);
      if(known) {
        views[key]=records[key]=known;
        checks[key]=lastCheck;
        revisions[key]=rev;
        if(state.issues?.[key]==="公告内容冲突")issues[key]=state.issues[key];
        continue;
      }
    }
    const input=readPlatform(source,key);
    if(input.error) {
      if(!input.waiting)issues[key]=input.error;
      // 连接状态不推进公告时间。撤权、串台或格式错误时不展示旧内容。
      const prior=input.offline && savedRecord(prev,key,now);
      if(prior)records[key]=prior;
      else views[key]=input;
    } else {
      const current=input.record,checked=Date.parse(current.checkedAt);
      if(current.checkedAt)checks[key]=current.checkedAt;
      const prior=(!(checked<=now) || checked<priorTime) && savedRecord(prev,key,now);
      if(!(checked<=now)) {
        issues[key]="检查时间未知";
        if(prior)records[key]=prior;
        else views[key]=current;
      } else {
        if(input.revision)revisions[key]=input.revision;
        // 同一公告可能先后从不同缓存返回。旧样本不能重写公告，也不能延长有效期。
        if(prior && !sameBulletin(prior,current))issues[key]="公告内容冲突";
        records[key]=prior || current;
      }
    }
    if(records[key])views[key]=records[key];
  }
  return {views,storage:{records,checks,issues,revisions}};
}
function eventTitle(e,historical=false) {
  if(!e) return "暂无重置记录";
  if(historical && isPending(e))return cardEvent(e)?"上次预告 · 重置卡":"上次预告 · 额度重置";
  if(isPending(e)) return cardEvent(e)?"等待重置卡发放":"等待额度重置生效";
  return cardEvent(e)?"上次重置卡发放":"上次额度重置";
}
function eventDate(e) {
  if(!e) return "";
  const inferred=e.presentation?.status==="likely_completed";
  return inferred ? md(localISO(e.estimate?.through))+" 推算" :
    md(e.occurredOn || localISO(e.confirmedAt))+(e.confirmationBasis==="receipt_review"?" 已核实":" 确认");
}
function scopeOf(e) {
  const info=e.presentation||{};
  const audience=info.audienceZh || info.scopeLabel || "未说明适用范围";
  const products=info.productsZh && !audience.toLowerCase().includes(info.productsZh.toLowerCase()) ? " · "+info.productsZh : "";
  return lineText(audience+products);
}
function scopeBlock(nodes,e,scope,y,rows) {
  const long=scope.length>(rows===2?22:34);
  if(!long) {
    text(nodes,"适用范围："+scope,11,y,11.8,176,COLORS.text,400,rows);
    return;
  }
  const short=e.presentation?.scopeLabel;
  if(rows>2 && short && short.length<=38) {
    text(nodes,"适用范围："+short,11,y,11.8,176,COLORS.text,400,3);
    y+=53;
  }
  text(nodes,"查看适用条件  ›",11,y,12.4,176,COLORS.link,500);
  touch(nodes,[8,y-16,179,25],{action:"scope"},"查看适用条件");
}
function announcement(nodes,v,p,now,historyLabel) {
  const e=v.event, x=11, w=176;
  if(!e) {
    statusDot(nodes,historyLabel||"暂无新的待生效预告",119,historyLabel?COLORS.orange:COLORS.sea);
    text(nodes,"暂无重置记录",x,151,17,w,COLORS.ink,700);
    text(nodes,"按北京时间显示公告。",x,182,12,w,COLORS.muted);
    return;
  }
  const scope=limit(scopeOf(e),165);
  if(isPending(e)) {
    const person=AUTHORS[e.posts?.[0]?.author]?.[0];
    const tone=COLORS.orange;
    statusDot(nodes,historyLabel||(cardEvent(e)?"重置卡":"额度重置")+(person?" · "+person+" 已宣布":" · 已宣布"),63,tone);
    text(nodes,eventTitle(e,!!historyLabel),x,87,15.8,w,COLORS.ink,700);
    const window=windowLabel(e.estimate,now,!!historyLabel);
    const estimate=window ? (historyLabel?"原预计 ":"预计 ")+window : "暂未公布具体时间";
    const multiline=estimate.length>20;
    text(nodes,estimate,x,110,multiline?13.5:15.5,w,COLORS.amber,700,multiline?2:1);
    const through=Date.parse(e.estimate?.through);
    const late=Number.isFinite(through) && now>through;
    const mins=late?Math.floor((now-through)/60000):0;
    const note=historyLabel ? "这是上次公告的北京时间。最新进度请查看原站。" :
      late ? "已超过预计时间 "+Math.floor(mins/60)+" 小时 "+mins%60+" 分，仍在等待确认。" :
      e.presentation?.status==="in_progress" ? "已开始分批下发，实际到账时间因账号而异。" :
      "预计时间为北京时间，实际到账以账号用量为准。";
    text(nodes,note,x,multiline?148:134,11.8,w,COLORS.text,400,3);
    rule(nodes,x,189,x+w,189);
    scopeBlock(nodes,e,scope,207,2);
    const next=!historyLabel && v.nextDate ? md(v.nextDate) : "";
    text(nodes,next ? "下一次预计  "+next : "以 "+p.name+" 中的实际用量为准。",x,248,11.8,w,next?COLORS.amber:COLORS.muted,500,2);
  } else {
    const est=e.presentation?.status==="likely_completed";
    const long=scope.length>34;
    const y=long?64:86;
    statusDot(nodes,historyLabel||(est?"按公告时间推算":"暂无新的待生效预告"),y,historyLabel?COLORS.orange:est?COLORS.amber:COLORS.sea);
    text(nodes,eventTitle(e),x,y+29,17,w,COLORS.ink,700);
    text(nodes,eventDate(e),x,y+54,17.2,w,COLORS.ink,700);
    scopeBlock(nodes,e,scope,y+79,long?5:3);
    rule(nodes,x,205,x+w,205);
    const note=est ? "尚无确认帖，实际情况请查看账号用量。" :
      cardEvent(e)?"发卡与直接重置分开统计。使用条件及有效期见原帖。" :
      e.confirmationBasis==="receipt_review"?"已核实部分账户到账。请以你账户里的用量为准。" :
      "确认帖时间不代表精确到账时间。下一次重置尚未公布。";
    text(nodes,note,x,long?229:225,11.6,w,COLORS.muted,400,3);
  }
}
function postHeader(nodes,post,full) {
  const x=full?12:204;
  const author=Object.hasOwn(AUTHORS,post.author)?AUTHORS[post.author]:null;
  if(author) nodes.push({image:"images/"+author[1]+".png",rect:[x,54,24,24],fit:"cover"});
  const left=x+(author?28:0);
  text(nodes,author?.[0]||limit(post.author,24),left,64,12.3,full?168:85,COLORS.ink,700);
  const handle="@"+limit(post.author,20);
  text(nodes,handle,left,77,handle.length>12?10.2:10.9,full?168:85,COLORS.muted);
  const stage=limit(post.stage,6);
  if(stage) {
    const badge=stage.length<=2?stage+"原帖":stage;
    box(nodes,[316,57,57,18],9,"#111B1E");
    text(nodes,badge,344.5,70.5,10.8,54,COLORS.text,500,1,"center");
  }
}
function postFooter(nodes,post,full) {
  const x=full?12:204;
  text(nodes,stamp(post.publishedAt),x,241,11.3,98,COLORS.muted);
  if(validLink(post.url)) {
    text(nodes,"在 X 查看",359,241,11.7,62,COLORS.link,500,1,"right");
    nodes.push({path:"M363 240 L370 233 M364 233 H370 V239",stroke:COLORS.link,width:1.15,cap:"round"});
    touch(nodes,[296,227,78,21],{open:post.url},"查看 X 原帖");
  }
  rule(nodes,x,248,full?375:371,248);
}
function actionText(nodes,x,w,label,id) {
  text(nodes,label,x+w/2,263,11.6,w-2,COLORS.text,500,1,"center");
  touch(nodes,[x,249,w,21],{action:id},label);
}
function normalized(value) {
  return String(value||"").replace(/\n\s*\n/g,"\n").replace(/🙂/g,"☺").trim();
}
function scrollText(nodes,body,x,top,width,height,size,color=COLORS.ink) {
  // 大段中英文共用岛仔原生纵向滚动。为换行、标点和英文单词折行留空间。
  const words=limit(normalized(body),1100);
  const rows=words.split("\n").reduce((sum,paragraph)=>{
    const ascii=paragraph.replace(/[^\x00-\x7F]/g,"").length;
    const units=paragraph.length-ascii*0.46;
    return sum+Math.max(1,Math.ceil(units*size/(width-size)));
  },0);
  const content=Math.max(height,Math.ceil(rows*size*1.42+6));
  const group=[];
  text(group,words,x,top+size+1,size,width,color,400,Math.min(200,rows+6));
  nodes.push({group,clip:[x,top,width,height],...(content>height?{scroll:{axis:"y",content}}:{})});
}
function article(nodes,e,p,mode) {
  if(mode==="scope" && e) {
    text(nodes,p.name+" · 适用条件",12,69,16,362,COLORS.ink,700);
    scrollText(nodes,scopeOf(e),12,82,362,148,13.6);
    rule(nodes,12,248,375,248);
    actionText(nodes,11,117,"‹ 返回公告","back");
    return;
  }
  const post=e?.posts?.[0];
  const full=mode!=="side";
  if (!full) box(nodes,[194.5,46.5,185,223],6,COLORS.bg,COLORS.edge);
  if(!post) {
    text(nodes,e?"暂无对应原帖":"暂无公开公告",206,123,14.5,162,COLORS.ink,700);
    text(nodes,e?.confirmationBasis==="receipt_review"?"这条记录来自账户到账核实。":"可在 AIHOT 查看重置监控。",206,150,12,162,COLORS.text,400,3);
    text(nodes,"查看 "+p.name+" 记录 ↗",206,218,12.5,164,COLORS.link);
    touch(nodes,[202,198,171,31],{open:linkFor(p)},"查看重置监控");
    return;
  }
  postHeader(nodes,post,full);
  const translated=normalized(post.fullText||post.text);
  const english=normalized(post.fullOriginalText||post.originalText);
  const quote=post.context?.[0];
  if(full) {
    scrollText(nodes,mode==="en"?english:translated,12,83,362,141,13.5);
    postFooter(nodes,post,true);
    actionText(nodes,11,117,"‹ 返回公告","back");
    if(english)actionText(nodes,252,123,mode==="en"?"中文译文":post.fullOriginalText?"英文原文":"英文摘录",mode==="en"?"read":"english");
  } else {
    if(quote?.text) {
      scrollText(nodes,lineText(translated),204,82,167,79,14.2);
      rule(nodes,204.5,163,204.5,224,"#54666A");
      text(nodes,(quote.relation==="reply"?"回复 ":"引用 ")+"@"+limit(quote.author,20),211,173,11.2,160,COLORS.muted);
      scrollText(nodes,lineText(quote.text),211,176,160,49,11.7,COLORS.text);
      if(validLink(quote.url)) touch(nodes,[204,161,167,16],{open:quote.url},"查看上下文原帖");
    } else {
      scrollText(nodes,translated,204,83,167,141,13.7);
    }
    postFooter(nodes,post,false);
    actionText(nodes,200,82,post.fullText?"展开全文":"查看摘录","read");
    if(english) {
      rule(nodes,283,252,283,266);
      actionText(nodes,284,91,post.fullOriginalText?"英文原文":"英文摘录","english");
    }
  }
}

function stats(nodes,view,product,monitor) {
  const s=view.stats;
  const period="近90天";
  const metrics=[[period+"额度重置",s.resets+" 次"]];
  if(product.credits || s.credits)metrics.push([period+"发重置卡",s.credits+" 次"]);
  metrics.push(["通常间隔",s.interval==null?"—":s.interval===0?"同日":s.interval+" 天"],["上次额度重置",md(s.last)]);
  box(nodes,[0.5,STATS,386,49],6,COLORS.bg,COLORS.edge);
  const w=386/metrics.length;
  metrics.forEach(([key,value],i)=>{
    const x=0.5+i*w, pad=metrics.length===4?5:9;
    if(i)rule(nodes,x,STATS+1,x,STATS+48);
    text(nodes,key,x+pad,STATS+16,11.5,w-pad*2+1,COLORS.text);
    text(nodes,value,x+pad,STATS+40,17.5,w-pad*2+1,COLORS.ink,700);
  });
  text(nodes,s.estimated?"AIHOT · 含推算记录 ↗":"AIHOT · 重置监控 ↗",2,345,10.7,169,COLORS.link);
  text(nodes,monitor.label+(monitor.when?" · "+monitor.when:""),385,345,10.6,206,monitor.ok?COLORS.muted:COLORS.orange,400,1,"right");
  touch(nodes,[0,332,387,17],{open:linkFor(product)},monitor.detail||"打开 "+product.name+" 重置监控");
  return metrics.map(([label,value])=>({label,value}));
}
function problem(product,reason,detail,now,waiting,storage) {
  const nodes=[];
  tabBar(nodes,product,storage.issues);
  box(nodes,[0.5,TOP,386,142],9,COLORS.bg,COLORS.edge);
  text(nodes,product.name+" · "+reason,15,76,15,357,waiting?COLORS.amber:COLORS.orange,700);
  text(nodes,detail,15,103,12.4,358,COLORS.text,400,3);
  text(nodes,"在 AIHOT 查看来源 ↗",15,161,12.5,358,COLORS.link);
  touch(nodes,[10,142,220,27],{open:linkFor(product)},"在 AIHOT 查看");
  return {status:{state:waiting?"running":"error",label:product.name,alert:reason,observed_at:Math.floor(now/1000)},
    canvas:{height:182,nodes},storage:{...storage,selected:product.key,mode:"side"}};
}
function render(input,actionId) {
  const now=input.now??Date.now(), state=input.storage||{};
  const requested=PRODUCTS.find(p=>actionId==="tab_"+p.key);
  const p=requested||PRODUCTS.find(p=>p.key===state.selected)||PRODUCTS[0];
  const {views,storage}=syncPlatforms(input.sources,state,now,!!actionId);
  const v=views[p.key],issue=storage.issues[p.key];
  if(v.error)return problem(p,v.error,v.detail,now,v.waiting,storage);
  const event=v.event, post=event?.posts?.[0];
  const key={...storage,selected:p.key,postId:post?.id||"",mode:"side"};
  if(!requested && state.selected===p.key && state.postId===key.postId && state.eventId===event?.id) {
    const modes={read:"zh",english:"en",scope:"scope",back:"side"};
    const mode=Object.hasOwn(modes,actionId)?modes[actionId]:state.mode;
    if((mode==="scope" && event) || (post && (mode==="zh" || (mode==="en" && (post.fullOriginalText||post.originalText))))) key.mode=mode;
  }
  key.eventId=event?.id||"";
  const monitor=monitoring(v,now);
  if(issue){monitor.ok=false;monitor.label=issue}
  const received=Date.parse(storage.checks[p.key]);
  if(received<monitor.checked) {
    monitor.detail="收到 "+stamp(received)+(issue?"，内容有差异":"，内容相同")+"，保留 "+monitor.when;
  }
  const historyLabel=issue || (monitor.label==="数据较旧"?monitor.label:"");
  const nodes=[];
  tabBar(nodes,p,storage.issues);
  const pending=event && isPending(event);
  box(nodes,[0.5,TOP,386,BOTTOM-TOP],8,{linear:[[0,TOP],[306,BOTTOM]],stops:[[0,pending?"#2D2726":"#203031"],[0.55,"#1D272A"],[1,COLORS.bg]]},COLORS.edge);
  if(key.mode==="side")announcement(nodes,v,p,now,historyLabel);
  article(nodes,event,p,key.mode);
  const metrics=stats(nodes,v,p,monitor);
  const description=pending?windowLabel(event.estimate,now,!!historyLabel):eventDate(event);
  const observed_at=Math.floor((monitor.checked??now)/1000);
  const expires_at=Math.floor(now/1000)+1200;
  const status=issue==="同步失败"?"offline":monitor.ok?"succeeded":"running";
  return {status:{state:status,label:p.name,summary:lineText(eventTitle(event,!!historyLabel)+" "+description),
    metrics,alert:monitor.label,note:monitor.detail||"AIHOT · 北京时间"+(historyLabel && monitor.when?" · 上次记录 "+monitor.when:""),
    observed_at,expires_at},canvas:{height:H,nodes},storage:key};
}
function refresh(input){return render(input,"")}
function action(input){return render(input,input.action.id)}

// turbo-stream · 按 2.4.1 的字段索引读取普通 JSON，采用 2.1.0 的 hydrate 直接取值。
// 限制递归深度和引用范围，拒绝特殊对象，输出对象使用空原型。
// https://www.npmjs.com/package/turbo-stream/v/2.1.0
// https://www.npmjs.com/package/turbo-stream/v/2.4.1
/*
Copyright (c) 2018-19 [these people](https://github.com/rich-harris/devalue/graphs/contributors)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
function decodePageTable(table) {
  if(!Array.isArray(table) || table.length===0 || table.length>5000)throw new SyntaxError("无效的公告数据表");
  const hydrated=new Array(table.length);
  return hydrate(0,0);
  function hydrate(index,depth) {
    if(!Number.isInteger(index) || index>=table.length || depth>20)throw new SyntaxError("无效的公告引用");
    switch(index) {
      case -7:return undefined;
      case -6:return Infinity;
      case -5:return null;
      case -4:return -0;
      case -3:return -Infinity;
      case -2:return NaN;
    }
    if(index<0)throw new SyntaxError("无效的数据类型");
    const value=table[index];
    if(!value || typeof value!=="object")return value;
    if(hydrated[index])return hydrated[index];
    if(Array.isArray(value)) {
      if(typeof value[0]==="string")throw new SyntaxError("仅支持普通 JSON 数据");
      const arr=hydrated[index]=[];
      for(let i=0;i<value.length;i++)if(value[i]!==-1)arr[i]=hydrate(value[i],depth+1);
      return arr;
    }
    const obj=hydrated[index]=Object.create(null);
    for(const k in value) {
      const name=table[k.slice(1)];
      if(k[0]!=="_" || typeof name!=="string")throw new SyntaxError("无效的数据字段");
      obj[name]=hydrate(value[k],depth+1);
    }
    return obj;
  }
}
