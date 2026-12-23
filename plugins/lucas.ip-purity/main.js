// IP 纯净度：只读本地桥接的脱敏结果；默认测代理出口，直连需用户明确点击。
function level(s){return s<=15?"低风险 · 很纯净":s<=35?"较低风险":s<=55?"中等风险":s<=75?"偏高风险":"高风险 · 不纯净";}
function buttons(){return [{id:"test_proxy",label:"测代理"},{id:"test_direct",label:"测直连"}];}
function validResult(d){
  if(!d||typeof d!=="object")return false;
  if(d.via!=="proxy"&&d.via!=="direct")return false;
  if(d.score!==null&&(!Number.isFinite(d.score)||d.score<0||d.score>100))return false;
  return true;
}
function renderResult(d,stale,err){
  const tags=[d.via==="direct"?"直连出口":"机场节点"];
  if(typeof d.residential==="boolean")tags.push(d.residential?"住宅 IP":"机房 IP");
  if(typeof d.broadcast==="boolean")tags.push(d.broadcast?"广播 IP":"原生 IP");
  const metrics=[
    {label:"出口 IP",value:String(d.ipMasked||"未知")},
    {label:"地区",value:String(d.place||"未知地区").slice(0,32)},
    {label:"ASN",value:d.asn?"AS"+d.asn:"未知"},
    {label:"运营商",value:String(d.org||"未知").slice(0,32)}];
  const when=d.measuredAt?new Date(d.measuredAt*1000).toLocaleTimeString():"";
  if(d.score===null){
    return {status:{state:stale?"offline":"idle",label:(stale?"已过期 · ":"")+(d.ipv6?"IPv6 无评分":"暂无评分"),
      summary:(err?err+"；":"")+"上次出口 "+(d.ipMasked||"")+"，IPPure 未给出风险分"+(when?"（"+when+"）":""),
      metrics,tags,actions:buttons(),
      note:"默认只测代理出口；「测直连」会把真实出口 IP 发给 IPPure。"},
      pinned:{text:"纯净度",value:"--"}};
  }
  return {status:{state:stale?"offline":(d.score<=35?"succeeded":d.score<=55?"paused":"error"),
    label:(stale?"已过期 · ":"")+"风险分 "+d.score+" · "+level(d.score),
    summary:(err?err+"；":"")+(d.place||"")+" · "+tags.join(" · ")+(when?"（"+when+"）":""),
    progress_pct:d.score,metrics,tags,actions:buttons(),
    note:"分数越低越纯净（0-100）。默认只测代理出口；「测直连」会把真实出口 IP 发给 IPPure。"},
    pinned:{text:"纯净度",value:stale?"--":String(d.score)}};
}
function fail(label,summary,stored){
  if(stored&&validResult(stored))return Object.assign(renderResult(stored,true,label),{storage:{last:stored}});
  return {status:{state:"offline",label,summary,actions:buttons(),
    note:"默认只测代理出口；「测直连」会把真实出口 IP 发给 IPPure。"},
    pinned:{text:"纯净度",value:"--"},storage:{}};
}
function refresh(input){
  const src=input&&input.source;
  const stored=input&&input.storage&&input.storage.last;
  if(!src||src.status==="unconfigured"){
    return {status:{state:"idle",label:"等待授权",summary:"授权本地桥接接口后，点「测代理」开始检测",actions:buttons()},
      pinned:{text:"纯净度",value:"--"},storage:{}};
  }
  if(src.status!=="ready")return fail("桥接失联","连不上本地桥接程序，确认它在运行",stored);
  let d;try{d=JSON.parse(src.text);}catch(e){d=null;}
  if(!d||typeof d!=="object")return fail("数据异常","桥接返回内容无法解析",stored);
  if(d.status==="testing"){
    const base=stored&&validResult(stored)?renderResult(stored,true,"检测中"):null;
    if(base)return Object.assign(base,{storage:{last:stored}});
    return {status:{state:"idle",label:"检测中…",summary:"正在检测，稍等几秒自动更新",actions:buttons()},
      pinned:{text:"纯净度",value:"--"},storage:{}};
  }
  if(d.status==="failed")return fail("检测失败",String(d.error||"检测失败，请确认代理已开启"),stored);
  if(d.status==="idle"){
    return {status:{state:"idle",label:"尚未检测",summary:"点「测代理」测当前节点出口",actions:buttons()},
      pinned:{text:"纯净度",value:"--"},storage:{}};
  }
  if(d.status!=="ok"||!validResult(d.result))return fail("数据异常","桥接返回的检测结果不合法",stored);
  return Object.assign(renderResult(d.result,false),{storage:{last:d.result}});
}
function action(input){
  const a=input&&input.action;
  if(a&&a.lastWrite){
    const w=a.lastWrite;
    if(w.error||(w.status&&w.status>=400)){
      return {status:{state:"offline",label:"检测未启动",summary:"桥接拒绝了请求，确认配对凭据和桥接状态",actions:buttons()},
        pinned:{text:"纯净度",value:"--"}};
    }
    return {status:{state:"idle",label:"检测中…",summary:"正在检测，稍等几秒自动更新",actions:buttons()},
      pinned:{text:"纯净度",value:"--"}};
  }
  const key=a&&a.id==="test_direct"?"test_direct":"test_proxy";
  return {request:{key,method:"POST",body:{}}};
}
