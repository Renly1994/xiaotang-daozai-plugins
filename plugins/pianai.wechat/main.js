// 偏爱 · 岛仔 SDK 1. Only connection flags cross the status API.
// The immediate notice takes the host's documented provider route, independent of timer refresh.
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
  ready: ["running", "正在等来信", "指定会话新增未读时提醒。可在「偏爱设置」查看托盘连接和送达状态。"],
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
function view(i, data, feedback) {
  if (!data) {
    var notYet = !i.source || i.source.status === "unconfigured";
    return {status:{state:notYet?"idle":"offline",label:notYet?"连接偏爱":"接入端未连接",
      summary:notYet?"启动「偏爱接入端」，在本插件详情授权预填的本机地址。":"检查「偏爱接入端」是否正在运行，然后重新打开本页。"}};
  }
  var p = phases[data.phase], active = data.active === true;
  var recent = active && data.recent === true && (data.phase === "ready" || data.phase === "toast");
  var preview = data.preview === true && data.hostPreview === true;
  var status = {state:p[0],label:recent?"有新消息":p[1],summary:p[2]};
  var actions = [{id:"setup",label:data.bound?"偏爱设置":"选联系人"}];
  if (data.bound) actions.push({id:active?"pause":"resume",label:active?"暂停":"恢复"});
  actions.push({id:"test",label:"测试提醒"});
  status.actions=actions;
  status.items = [
    {label:"提醒方式", detail:preview?"显示消息摘要":"只提示来信", state:preview?"running":"idle",action:"privacy"},
    {label:"全屏显示", detail:data.fullscreen?"岛仔会隐藏":"跟随岛仔", state:data.fullscreen?"paused":"running"}
  ];
  if(data.avoidBrowser) status.items.push({label:"浏览器",detail:"已开启自动避让",state:"paused"});
  if (feedback) status.alert=feedback;
  else if (data.preview && !data.hostPreview && data.host) status.alert="岛仔的「显示通知正文」已关闭。";
  else if(data.fullscreen && data.avoidBrowser) status.alert="看视频时请关闭「全屏时隐藏」和「常用浏览器」避让。";
  else if(data.fullscreen) status.alert="看全屏视频时，需在岛仔关闭「全屏时隐藏」。";
  else if(data.avoidBrowser) status.alert="网页上只剩细线时，请关闭「常用浏览器」避让。";
  var result={status:status};
  if (recent || (i.settings||{}).compact === "quiet") {
    result.pinned={text:"偏爱",value:recent?"新消息":(data.phase==="ready"||data.phase==="toast"?"等来信":p[1])};
    if(i.supports_pinned_primary===true) result.pinned.primary={view:"home"};
  }
  return result;
}
function refresh(i) { return view(i,read(i),""); }
function action(i) {
  var data=read(i), a=i.action||{};
  if (!data) return view(i,null,"");
  if (a.lastWrite) {
    var res=a.lastWrite, b=res.body;
    if (res.status!==200 || !b || b.v!==1 || !Object.prototype.hasOwnProperty.call(phases,b.phase)) return view(i,data,"未能连接本机接入端，请重试。");
    var msgs={privacy:"请在本机窗口调整预览。",setup:"请在本机窗口里完成设置。",test:"测试提醒已发送。",pause:"提醒已暂停。",resume:"已恢复，从现在起等新消息。"};
    return view(i,b,b.accepted===true?msgs[a.id]:"操作未完成，请检查接入端的连接状态。");
  }
  var id=a.id==="privacy"?"setup":a.id;
  if (["setup","test","pause","resume"].indexOf(id)===-1) return view(i,data,"");
  if(id==="test" && !data.host) {
    var local=view(i,data,"已发送插件演示，接收微信还需要授权本机通知来源。");
    local.notice={id:"demo-"+String(i.now || 0),title:"偏爱 · 测试提醒",body:"今晚月亮很好看。",icon:"heart"};
    return local;
  }
  var out=view(i,data,"");
  out.request={key:"control",method:"POST",body:{command:id}};
  return out;
}
