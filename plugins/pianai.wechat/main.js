// Only a native pinned canvas is drawn. No notification queue or durable storage.
"use strict";
var phases = {
  install: ["idle", "等待安装", "在岛仔的开发者工具里选择偏爱的 plugin.json。"],
  enable: ["paused", "插件未启用", "请启用偏爱和它的状态详情页。"],
  grant: ["idle", "还未连接", "请在本插件的详情页授权预填的本机地址。"],
  first: ["idle", "只等一个人", "在本机填好微信备注，下一条新消息才会提醒。"],
  paused: ["paused", "已暂停", "恢复时从最新一条开始，不会补发暂停期间的消息。"],
  host: ["offline", "还差一步", "在消息提醒的「本机通知来源」授权 pianai.wechat，显示名称填「偏爱」。"],
  disabled: ["paused", "岛仔通知已关闭", "请打开岛仔的消息提醒总开关。"],
  offline: ["offline", "等待岛仔连接", "请检查本机通知来源授权。恢复连接后从新消息开始。"],
  waiting: ["idle", "等待微信", "请打开电脑版微信并登录。"],
  warm: ["idle", "正在连接", "只关注指定会话，启动时不补发旧消息。"],
  missing: ["idle", "等待指定会话", "确认备注完全一致，并让这个会话出现在微信最近聊天列表里。"],
  duplicate: ["error", "存在同名会话", "为对方设置一个独有的备注，再重新选择。"],
  unavailable: ["offline", "等待连接会话", "打开微信聊天列表，等偏爱显示「正在等来信」后可点 ×。"],
  system: ["idle", "尚未连上微信", "打开微信聊天列表以连接指定会话。暂未收到可匹配的微信系统通知。"],
  toast: ["running", "系统通知已接通", "只有来自指定会话的新通知会显示在岛上。"],
  ready: ["running", "正在等来信", "岛上只显示最新一条来信。打开「偏爱设置」可调整正文预览。"],
  silent: ["idle", "监听暂时中断", "请打开微信聊天列表，偏爱会自动重新检查。"]
};
function read(input) {
  var src = input.source;
  if (!src || src.status !== "ready") return null;
  try {
    var data = JSON.parse(src.text);
    return data && data.v === 1 && Object.prototype.hasOwnProperty.call(phases, data.phase) ? data : null;
  } catch (e) { return null; }
}
// Leave a blank one-pixel slot while connected. Removing the visible slot
// entirely makes Daozai poll a background loopback source only once a minute.
function messageSlot(i, line) {
  function strip(width) {
    if (!line) return {width:1,height:22,nodes:[]};
    var size=12;
    return {width:width,height:22,fit_width:true,nodes:[
      {text:line,at:[0,15],size:size,weight:500,max_width:width,
       loop:{kind:"flow",period_ms:4800}}
    ]};
  }
  var slot={canvas:strip(156)};
  if(i.supports_pinned_side_canvas===true) slot.side_canvas=strip(32);
  if(line && i.supports_pinned_primary===true) slot.primary={view:"home"};
  return slot;
}
function textOnly(s) {
  if(typeof s!=="string" || !s || s.length>512) return "";
  // Plain, single-line user text. Do not interpret canvas binding syntax.
  var line=s.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g," ")
            .replace(/\s+/g," ").trim().replace(/\{/g,"｛").replace(/\}/g,"｝");
  if(/^\[(草稿|draft)\]/i.test(line)) return "";
  if(/验证码|校验码|动态码|口令|登录码|取件码|verification code|one.time code|passcode|\bOTP\b/i.test(line)) return "含敏感信息的消息";
  return line.replace(/(^|[^0-9])([0-9]{4,8})(?![0-9])/g,"$1••••");
}
function validSerial(value) {
  return typeof value==="string" && value.length===32 && /^[a-f0-9]{32}$/.test(value);
}
function incoming(data) {
  return data.active===true && data.bound===true && data.host===true && data.recent===true &&
         (data.phase==="ready" || data.phase==="toast");
}
function view(i, data, feedback) {
  if (!data) {
    var notYet = !i.source || i.source.status === "unconfigured";
    return {status:{state:notYet?"idle":"offline",label:notYet?"连接偏爱":"接入端未连接",
      summary:notYet?"启动「偏爱接入端」，在本插件详情授权预填的本机地址。":"检查「偏爱接入端」是否正在运行，然后重新打开本页。"}};
  }
  var p = phases[data.phase], active = data.active === true;
  var listening=active && data.bound===true && data.host===true;
  var recent = incoming(data);
  var preview = data.preview === true && data.hostPreview === true;
  var keep=!!(i.settings && i.settings.compact==="keep");
  var status = {state:p[0],label:recent?"有新消息":p[1],summary:recent?(keep?"新消息会替换当前内容，也可以手动收起。":"微信读完后自动收起，新消息会替换当前内容。"):p[2]};
  var actions = [{id:"setup",label:data.bound?"偏爱设置":"选联系人"}];
  if (data.bound) actions.push({id:active?"pause":"resume",label:active?"暂停":"恢复"});
  // The host reads the source again before an action. Bind the click to
  // the displayed line, never to a replacement returned by that read.
  if (recent) {
    if (validSerial(data.serial)) actions.push({id:"dismiss-"+data.serial,label:"收起消息"});
  } else if(listening) actions.push({id:"test",label:"测试显示"});
  status.actions=actions;
  status.items = [
    {label:"提醒方式", detail:preview?"只显示最新一条":"隐藏正文", state:preview?"running":"idle",action:"privacy"},
    {label:"全屏显示", detail:data.fullscreen?"岛仔会隐藏":"跟随岛仔", state:data.fullscreen?"paused":"running"}
  ];
  if(data.avoidBrowser) status.items.push({label:"浏览器",detail:"已开启自动避让",state:"paused"});
  if (feedback) status.alert=feedback;
  else if (data.preview && !data.hostPreview && data.host) status.alert="岛仔的「显示通知正文」已关闭。";
  else if(data.fullscreen && data.avoidBrowser) status.alert="看视频时请关闭「全屏时隐藏」和「常用浏览器」避让。";
  else if(data.fullscreen) status.alert="看全屏视频时，需在岛仔关闭「全屏时隐藏」。";
  else if(data.avoidBrowser) status.alert="网页上只剩细线时，请关闭「常用浏览器」避让。";
  var result={status:status};
  if(active && data.bound===true) {
    var line=recent && preview ? textOnly(data.line) : "";
    if(recent && !line) line="新消息";
    // The host renews this short lease on every visible refresh. If the
    // bridge stops, a stale private preview must not linger in its cache.
    if(line && typeof i.now==="number" && isFinite(i.now) && i.now>0) {
      status.observed_at=Math.floor(i.now/1000);
      status.expires_at=status.observed_at+20;
    }
    result.pinned=messageSlot(i,line);
  }
  return result;
}
function refresh(i) { return view(i,read(i),""); }
function action(i) {
  var data=read(i), a=i.action||{};
  if (!data) return view(i,null,"");
  var clicked=typeof a.id==="string" && a.id.slice(0,8)==="dismiss-" ? a.id.slice(8) : "";
  var dismiss=validSerial(clicked);
  if (!dismiss && ["setup","test","pause","resume","privacy"].indexOf(a.id)===-1) return view(i,data,"");
  if (dismiss && (!incoming(data) || data.serial!==clicked)) return view(i,data,"");
  var kind=dismiss ? "dismiss" : a.id;
  if (a.lastWrite) {
    var res=a.lastWrite, b=res.body;
    if (res.status!==200 || !b || b.v!==1 || !Object.prototype.hasOwnProperty.call(phases,b.phase)) return view(i,data,"未能连接本机接入端，请重试。");
    var msgs={privacy:"请在本机窗口调整预览。",setup:"请在本机窗口里完成设置。",test:"测试文字会自动收起。",dismiss:"这条消息已收起。",pause:"提醒已暂停。",resume:"已恢复，从现在起等新消息。"};
    return view(i,b,b.accepted===true?msgs[kind]:"操作未完成，请检查接入端的连接状态。");
  }
  var id=kind==="privacy"?"setup":kind;
  if (["setup","test","pause","resume","dismiss"].indexOf(id)===-1) return view(i,data,"");
  if((id==="test" || id==="dismiss") && (!data.host || !data.active || !data.bound)) return view(i,data,"请先连接并开启偏爱。");
  var out=view(i,data,"");
  out.request={key:"control",method:"POST",body:{command:id}};
  if(dismiss) out.request.body.serial=clicked;
  return out;
}
