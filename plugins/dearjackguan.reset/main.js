// 重置预告 · 岛仔 SDK 1。每个平台只接受时间不倒退的公告，原始检查时间单独保存。
const PRODUCTS = [
  { key: "codex", name: "Codex", width: 112, credits: true },
  { key: "antigravity", name: "Antigravity", width: 150, credits: false },
  { key: "claude", name: "Claude", width: 119, credits: true }
];
const AUTHORS = {
  thsottiaux: "Tibo", ajambrosino: "Andrew",
  _mohansolo: "Varun", claudedevs: "ClaudeDevs",
  lydiahallie: "Lydia"
};
const COLORS = {
  ink:"#EFF4F3", text:"#C5D1D4",
  muted:"#ABBBC0", sea:"#7ED4B4", amber:"#E8C16C", orange:"#F58061"
};
const BLACK = "#000000";
const BLACK_THEME = {
  background:BLACK, edge:"#FFFFFF38", rule:"#FFFFFF2B",
  hover:"#FFFFFF12", active:COLORS.sea, link:"#1CDEDF"
};
const TRANSPARENT_THEME = {
  background:"#00000000", edge:"#00000052", rule:"#0000003D",
  hover:"#00000012", active:BLACK, link:BLACK
};
const W = 387, H = 349, TOP = 39, BOTTOM = 277, STATS = 283;
const DAY = 86400000;
const BJ = 8 * 60 * 60 * 1000;
const MAX_AGE = 30 * 60 * 1000;
const MAX_REVISIONS = 32;
// 来源检查必须是带时区的完整日期时间；不能用执行时间或解析宽松的短日期替代。
function sourceTime(value) {
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return NaN;
  const t=Date.parse(value);
  if(!Number.isFinite(t))return NaN;
  const date=value.slice(0,10), day=Date.parse(date+"T00:00:00Z");
  return Number.isFinite(day) && new Date(day).toISOString().slice(0,10)===date ? t : NaN;
}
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
  const date=historical?d:d===localISO(now).slice(0,10)?"今天":d===localISO(now+86400000).slice(0,10)?"明天":md(d);
  const t=a.slice(11,16), u=b.slice(11,16);
  if (d!==b.slice(0,10)) return date+" "+t+" – "+(historical?b.slice(0,10):"次日")+" "+u;
  return date+" "+t+(t===u?"":" – "+u);
}
function monitoring(view, now) {
  const checked=sourceTime(view.checkedAt);
  const known=Number.isFinite(checked) && checked<=now;
  if (!known) return {ok:false,label:"检查时间未知"};
  const age=now-checked;
  const ok=age<MAX_AGE && view.monitor==="healthy";
  const label=age>=MAX_AGE?"数据较旧":ok?"监控正常":view.monitor==="delayed"?"更新延迟":"监控待确认";
  return {ok,label,checked,when:stamp(checked)};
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
    view.revision={version:page.version,server:page.serverNow};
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
  function postFields(p) {
    return {author:/^[A-Za-z0-9_]{1,40}$/.test(p.author)?p.author:"",
      id:limit(p.id,100),publishedAt:limit(p.publishedAt,40),
      url:validLink(p.url)?p.url:""};
  }
  const info=e?.presentation;
  return {product:key,checkedAt:limit(view.checkedAt,40),monitor:limit(view.monitor,30),nextDate:limit(view.nextDate,10),
    stats:{resets:s.resets,credits:s.credits,interval:s.interval,last:s.last,estimated:!!s.estimated},
    event:!e?null:{id:limit(e.id,120),type:e.type,status:e.status,occurredOn:limit(e.occurredOn,10),
      confirmationBasis:limit(e.confirmationBasis,40),confirmedAt:limit(e.confirmedAt,40),
      estimate:e.estimate?{from:limit(e.estimate.from,40),through:limit(e.estimate.through,40)}:null,
      presentation:{status:limit(info?.status,40)},
      posts:e.posts[0]?[postFields(e.posts[0])]:[]}};
}
function savedRecord(record,key,now) {
  if(record?.product!==key || record.monitor!=="healthy" || !(sourceTime(record.checkedAt)<=now) ||
     !validStats(record.stats) || !validEvent(record.event))return null;
  // 同时清理旧版 storage 中的原文、译文、引用和适用范围文本。
  return recordFor(record,key);
}
// 比较所有实际保留的展示事实，而不是页面长度、字符串片段或对象插入顺序。
function sameBulletin(a,b) {
  return a.nextDate===b.nextDate && JSON.stringify(a.stats)===JSON.stringify(b.stats) &&
    JSON.stringify(a.event)===JSON.stringify(b.event);
}
function validRevision(r,checked,now) {
  return typeof r?.version==="string" && /^[0-9a-f]{16,64}$/i.test(r.version) &&
    Number.isSafeInteger(r.server) && r.server>=checked && r.server<=now;
}
function savedRevision(r,checked,now) {
  if(!validRevision(r,checked,now))return null;
  const version=r.version.toLowerCase();
  const seen=Array.isArray(r.seen)?r.seen.filter(x=>typeof x==="string" && /^[0-9a-f]{16,64}$/i.test(x)).map(x=>x.toLowerCase()):[];
  const unique=[...new Set([...seen,version])];
  if(unique.length>MAX_REVISIONS)return null;
  return {version,server:r.server,seen:unique};
}
function acceptRevision(input,checked,now) {
  return savedRevision(input,checked,now);
}
// same checkedAt 的不同内容仅可通过不同且未见过的来源版本、严格递增的
// serverNow 共同确认更正。记录本检查时刻已接受版本，拒绝旧版本重放。
// 版本历史到达上限时保守等待更新的 checkedAt，而非遗忘旧版本。
function correctionRevision(prior,next) {
  if(!prior || !next || prior.seen.length>=MAX_REVISIONS || next.server<=prior.server ||
     prior.seen.includes(next.version))return null;
  return {...next,seen:[...prior.seen,next.version]};
}
function syncPlatforms(sources,state,now) {
  const records={},checks={},issues={},views={},revisions={};
  for(const {key} of PRODUCTS) {
    const input=readPlatform(sources?.[key],key);
    const prev=savedRecord(state.records?.[key],key,now);
    const prevTime=sourceTime(prev?.checkedAt);
    const prevRev=prev?savedRevision(state.revisions?.[key],prevTime,now):null;
    const carry=()=>{
      if(!prev)return false;
      records[key]=prev;
      if(prevRev)revisions[key]=prevRev;
      return true;
    };
    if(input.error) {
      if(!input.waiting)issues[key]=input.error;
      // 撤权不显示或继续保留历史；其他同步错误只能显示上次可信记录。
      if(input.waiting || !carry())views[key]=input;
    } else {
      const current=input.record,checked=sourceTime(current.checkedAt);
      if(checked<=now)checks[key]=current.checkedAt;
      const health=monitoring(current,now);
      const revision=acceptRevision(input.revision,checked,now);
      if(!health.ok) {
        issues[key]=health.label;
        if(!carry())views[key]={error:health.label,detail:"当前来源未确认正常，没有可展示的上次可信记录。请查看 AIHOT 原站。"};
      } else if(prev && checked<prevTime) {
        issues[key]=sameBulletin(prev,current)?"收到较早响应":"公告内容冲突";
        carry();
      } else if(prev && checked===prevTime) {
        const corrected=correctionRevision(prevRev,revision);
        if(!sameBulletin(prev,current) && !corrected) {
          issues[key]="公告内容冲突"; carry();
        } else if(corrected) {
          records[key]=current; revisions[key]=corrected;
        } else {
          carry();
          // 同一检查时刻已出现冲突，重复原样本并不是更新或恢复的证据。
          if(state.issues?.[key]==="公告内容冲突")issues[key]="公告内容冲突";
        }
      } else {
        records[key]=current;
        if(revision)revisions[key]=revision;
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
function eventDate(e,historical=false) {
  if(!e) return "";
  const inferred=e.presentation?.status==="likely_completed";
  const date=inferred?localISO(e.estimate?.through):e.occurredOn||localISO(e.confirmedAt);
  const label=historical&&/^\d{4}-\d\d-\d\d/.test(date)?date.slice(0,10):md(date);
  return label+(inferred?" 推算":e.confirmationBasis==="receipt_review"?" 已核实":" 确认");
}
function render(input,actionId) {
  const blackBackground=input.settings?.background!=="transparent";
  const theme=blackBackground?BLACK_THEME:TRANSPARENT_THEME;

  function text(nodes, value, x, y, size, width, color=COLORS.text, weight=400, lines=1, align="left") {
    if (value) nodes.push({text:String(value),at:[x,y],size,fill:blackBackground?color:BLACK,max_width:width,weight,lines,align});
  }
  function box(nodes, rect, r, edge=theme.edge) {
    nodes.push({rect,r,fill:theme.background,stroke:edge,width:0.65});
  }
  function rule(nodes, x1,y1,x2,y2,stroke=theme.rule) {
    nodes.push({line:[x1,y1,x2,y2],width:0.65,stroke});
  }
  function touch(nodes, rect, hit, hint) {
    nodes.push({rect,r:5,fill:"#FFFFFF00",hit,hover:{fill:theme.hover,hint}});
  }
  function page(selected, issues, hasData) {
    const nodes=[],body=[];
    const target=PRODUCTS.indexOf(selected);
    const moving=actionId==="tab_"+selected.key && state.selected!==selected.key;
    // 滑块始终位于全部标签下方。稳定的 id 让岛仔从当前帧接续位置和宽度。
    box(nodes,[0.5,0.5,386,32],16);
    const left=PRODUCTS.slice(0,target).reduce((x,p)=>x+p.width,3);
    nodes.push({
      id:"platform-pill",rect:[left,3,selected.width,27],r:13.5,
      fill:blackBackground?"#FFFFFF2B":"#FFFFFF99",
      stroke:blackBackground?"#FFFFFF33":"#00000026",width:0.75,
      ...(moving?{animate:{ms:270,ease:"spring"}}:{})
    });
    let x=3;
    for(const p of PRODUCTS) {
      const active=p===selected;
      const issue=issues[p.key];
      if(!active) nodes.push({rect:[x,2,p.width,29],r:14,fill:"#FFFFFF00",hit:{action:"tab_"+p.key},hover:{fill:theme.hover,hint:issue?p.name+" · "+issue:"查看 "+p.name}});
      nodes.push({
        id:"label-"+p.key,text:p.name,at:[x+p.width/2,22],align:"center",
        size:14.2,max_width:p.width-3,weight:600,
        fill:active?theme.active:blackBackground?COLORS.ink:BLACK,opacity:active?1:0.73,
        ...(moving?{animate:{ms:190,ease:"spring"}}:{})
      });
      if(issue)nodes.push({circle:[x+p.width-10,16.5,3],fill:COLORS.orange});
      x+=p.width;
    }
    // 固定外框与统计，只有内部公告移动，避免滑动中边框或底部时间被裁断。
    box(nodes,[0.5,TOP,386,hasData?BOTTOM-TOP:142],hasData?8:9);
    if(hasData)box(nodes,[194.5,46.5,185,223],6);
    // 非活动页只提供入场起点，既不保留旧公告，也不留下可点击的旧链接。
    const panes=PRODUCTS.map((p,i)=>({
      id:"pane-"+p.key,group:i===target?body:[],
      translate:[Math.sign(i-target)*7,0],opacity:i===target?1:0.16,
      ...(moving&&i===target?{animate:{ms:210,ease:"spring"}}:{})
    }));
    nodes.push({clip:[0,TOP,W,hasData?BOTTOM-TOP:142],group:panes});
    return {canvas:{height:hasData?H:182,nodes},body};
  }
  function statusDot(nodes,value,y,tone) {
    nodes.push({circle:[14,y-4,6],fill:tone+"25"},{circle:[14,y-4,2.7],fill:tone});
    text(nodes,value,24,y,11.9,164,tone,500);
  }
  function scopeBlock(nodes,e,y,rows) {
    text(nodes,"适用条件见原帖或 AIHOT",11,y,11.8,176,COLORS.text,400,rows);
  }
  function announcement(nodes,v,p,now,historyLabel) {
    const e=v.event, x=11, w=176;
    if(!e) {
      statusDot(nodes,historyLabel||"暂无新的待生效预告",119,historyLabel?COLORS.orange:COLORS.sea);
      text(nodes,"暂无重置记录",x,151,17,w,COLORS.ink,700);
      text(nodes,"按北京时间显示公告。",x,182,12,w,COLORS.muted);
      return;
    }
    if(isPending(e)) {
      const handle=e.posts?.[0]?.author;
      const person=Object.hasOwn(AUTHORS,handle)?AUTHORS[handle]:"";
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
      scopeBlock(nodes,e,207,2);
      const next=!historyLabel && v.nextDate ? md(v.nextDate) : "";
      text(nodes,next ? "下一次预计  "+next : "以 "+p.name+" 中的实际用量为准。",x,248,11.8,w,next?COLORS.amber:COLORS.muted,500,2);
    } else {
      const est=e.presentation?.status==="likely_completed";
      const y=86;
      statusDot(nodes,historyLabel||(est?"按公告时间推算":"暂无新的待生效预告"),y,historyLabel?COLORS.orange:est?COLORS.amber:COLORS.sea);
      text(nodes,eventTitle(e),x,y+29,17,w,COLORS.ink,700);
      text(nodes,eventDate(e,!!historyLabel),x,y+54,historyLabel?14.5:17.2,w,COLORS.ink,700);
      scopeBlock(nodes,e,y+79,3);
      rule(nodes,x,205,x+w,205);
      const note=est ? "尚无确认帖，实际情况请查看账号用量。" :
        cardEvent(e)?"发卡与直接重置分开统计。使用条件及有效期见原帖。" :
        e.confirmationBasis==="receipt_review"?"已核实部分账户到账。请以你账户里的用量为准。" :
        "确认帖时间不代表精确到账时间。下一次重置尚未公布。";
      text(nodes,note,x,225,11.6,w,COLORS.muted,400,3);
    }
  }
  function article(nodes,e,p) {
    const post=e?.posts?.[0];
    if(!post) {
      text(nodes,e?"暂无对应原帖":"暂无公开公告",206,123,14.5,162,COLORS.ink,700);
      text(nodes,e?.confirmationBasis==="receipt_review"?"这条记录来自账户到账核实。":"可在 AIHOT 查看重置监控。",206,150,12,162,COLORS.text,400,3);
    } else {
      const x=204,author=Object.hasOwn(AUTHORS,post.author)?AUTHORS[post.author]:limit(post.author,24);
      // 自制文字头像，不随包分发第三方人物照片或商标。
      const letter=(author||"X").slice(0,1).toUpperCase();
      box(nodes,[x,54,24,24],12);
      text(nodes,letter,x+12,70.5,14,22,COLORS.ink,700,1,"center");
      text(nodes,author||"原帖作者",x+29,64,12.3,141,COLORS.ink,700);
      if(post.author)text(nodes,"@"+limit(post.author,20),x+29,77,10.9,141,COLORS.muted);
      text(nodes,"公告原帖",x,113,16,167,COLORS.ink,700);
      text(nodes,"仅显示公告的来源、时间与事实数据。完整内容和适用条件请查看原帖。",x,140,12.8,167,COLORS.text,400,4);
      const posted=stamp(post.publishedAt);
      if(posted)text(nodes,"发布 "+posted,x,204,11.3,167,COLORS.muted);
      if(validLink(post.url)) {
        text(nodes,"在 X 查看原帖 ↗",x,235,12.5,167,theme.link,500);
        touch(nodes,[200,217,175,25],{open:post.url},"查看 X 原帖");
      }
    }
    text(nodes,"查看 AIHOT 记录 ↗",204,260,11.8,167,theme.link,500);
    touch(nodes,[200,243,175,24],{open:linkFor(p)},"查看重置监控");
  }

  function stats(nodes,view,product,monitor) {
    const s=view.stats;
    const period="近90天";
    const metrics=[[period+"额度重置",s.resets+" 次"]];
    if(product.credits || s.credits)metrics.push([period+"发重置卡",s.credits+" 次"]);
    metrics.push(["通常间隔",s.interval==null?"—":s.interval===0?"同日":s.interval+" 天"],["上次额度重置",md(s.last)]);
    box(nodes,[0.5,STATS,386,49],6);
    const w=386/metrics.length;
    metrics.forEach(([key,value],i)=>{
      const x=0.5+i*w, pad=metrics.length===4?5:9;
      if(i)rule(nodes,x,STATS+1,x,STATS+48);
      text(nodes,key,x+pad,STATS+16,11.5,w-pad*2+1,COLORS.text);
      text(nodes,value,x+pad,STATS+40,17.5,w-pad*2+1,COLORS.ink,700);
    });
    text(nodes,s.estimated?"AIHOT · 含推算记录 ↗":"AIHOT · 重置监控 ↗",2,345,10.7,169,theme.link);
    text(nodes,monitor.label+(monitor.when?" · "+monitor.when:""),385,345,10.6,206,monitor.ok?COLORS.muted:COLORS.orange,400,1,"right");
    touch(nodes,[0,332,387,17],{open:linkFor(product)},monitor.detail||"打开 "+product.name+" 重置监控");
    return metrics.map(([label,value])=>({label,value}));
  }
  function problem(product,reason,detail,now,waiting,storage) {
    const {canvas,body:nodes}=page(product,storage.issues,false);
    text(nodes,product.name+" · "+reason,15,76,15,357,waiting?COLORS.amber:COLORS.orange,700);
    text(nodes,detail,15,103,12.4,358,COLORS.text,400,3);
    text(nodes,"在 AIHOT 查看来源 ↗",15,161,12.5,358,theme.link);
    touch(nodes,[10,142,220,27],{open:linkFor(product)},"在 AIHOT 查看");
    const checked=sourceTime(storage.checks?.[product.key]);
    return {status:{state:waiting?"running":"error",label:product.name,alert:reason,
      ...(checked<=now?{observed_at:Math.floor(checked/1000)}:{})},
      canvas,storage:{...storage,selected:product.key,mode:"side"}};
  }

  const now=input.now??Date.now(), state=input.storage||{};
  const requested=PRODUCTS.find(p=>actionId==="tab_"+p.key);
  const p=requested||PRODUCTS.find(p=>p.key===state.selected)||PRODUCTS[0];
  const {views,storage}=syncPlatforms(input.sources,state,now);
  const v=views[p.key],issue=storage.issues[p.key];
  if(v.error)return problem(p,v.error,v.detail,now,v.waiting,storage);
  const event=v.event;
  const key={...storage,selected:p.key,mode:"side"};
  const monitor=monitoring(v,now);
  if(issue){monitor.ok=false;monitor.label=issue}
  const received=sourceTime(storage.checks[p.key]);
  if(received<monitor.checked) {
    monitor.detail="收到 "+stamp(received)+(issue?"，内容有差异":"，内容相同")+"，保留 "+monitor.when;
  }
  const historyLabel=monitor.ok?"":monitor.label;
  const {canvas,body}=page(p,storage.issues,true);
  const pending=event && isPending(event);
  announcement(body,v,p,now,historyLabel);
  article(body,event,p);
  const metrics=stats(canvas.nodes,v,p,monitor);
  const description=pending?windowLabel(event.estimate,now,!!historyLabel):eventDate(event,!!historyLabel);
  const observed_at=Number.isFinite(monitor.checked)?Math.floor(monitor.checked/1000):undefined;
  const expires_at=monitor.ok?Math.floor(Math.min(now+1200000,monitor.checked+MAX_AGE)/1000):undefined;
  const status=issue==="同步失败"?"offline":monitor.ok?"succeeded":"running";
  return {status:{state:status,label:p.name,summary:lineText(eventTitle(event,!!historyLabel)+" "+description),
    metrics,alert:monitor.label,note:monitor.detail||"AIHOT · 北京时间"+(historyLabel && monitor.when?" · 上次记录 "+monitor.when:""),
    ...(observed_at===undefined?{}:{observed_at}),...(expires_at===undefined?{}:{expires_at})},canvas,storage:key};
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
