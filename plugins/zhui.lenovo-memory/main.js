// 每轮由岛仔重新执行。只保留最近一次经管家确认的结果。
function percent(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}

function verified(result) {
  return result && Number.isSafeInteger(result.bytes) && result.bytes >= 0
    && percent(result.before) && percent(result.after);
}

function readStatus(source) {
  if (!source || source.status !== "ready") return null;
  try {
    const data = JSON.parse(source.text);
    if (data.version !== 1 || !Number.isSafeInteger(data.free) || data.free < 0
        || !Number.isSafeInteger(data.total) || data.total <= 0 || data.free > data.total
        || !["idle", "running", "succeeded", "error"].includes(data.state)) return null;
    if (data.state === "succeeded" && !verified(data.result)) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function size(bytes) {
  if (bytes === 0) return "0 MiB";
  if (bytes < 1048576) return "<1 MiB";
  if (bytes < 1073741824) return Math.round(bytes / 1048576) + " MiB";
  return (bytes / 1073741824).toFixed(1) + " GiB";
}

function refresh(input) {
  const storage = verified(input.storage) ? input.storage : {};
  const data = readStatus(input.source);
  if (!data) {
    const invalid = input.source && input.source.status === "ready";
    return {
      storage,
      status: {
        state: invalid ? "error" : "offline",
        label: invalid ? "内存数据异常" : "桥接未连接",
        summary: invalid ? "请检查桥接版本" : "启动桥接后，在插件设置中配对"
      }
    };
  }
  const last = data.state === "succeeded" ? data.result : storage;
  const used = Math.round(100 * (data.total - data.free) / data.total);
  const status = {
    state: data.state,
    label: "内存占用 " + used + "%",
    progress_pct: used,
    metrics: [
      { label: "当前可用", value: size(data.free) },
      { label: "上次释放", value: verified(last) ? size(last.bytes) : "—" }
    ],
    actions: [{ id: "clean", label: "一键加速" }]
  };
  if (data.state === "running") {
    status.summary = "联想电脑管家正在清理…";
    status.actions = [];
  } else if (data.state === "error") {
    const errors = {
      missing: "请安装或更新联想电脑管家",
      signature: "联想组件签名验证失败",
      unsupported: "当前管家版本未提供内存加速",
      timeout: "等待超时，请查看管家状态"
    };
    status.summary = errors[data.error] || "未收到有效结果，请检查电脑管家";
  } else if (verified(last)) {
    status.summary = "上次加速  " + last.before + "% → " + last.after + "%";
  }
  return { status, storage: verified(last)
    ? { bytes: last.bytes, before: last.before, after: last.after } : {} };
}

function action(input) {
  const view = refresh(input);
  const click = input.action;
  if (!click || click.id !== "clean" || !view.status.actions || !view.status.actions.length) {
    return view;
  }
  // 岛仔会把 POST 回执交给 action 再运行一次，回执不能触发第二次提交。
  if (click.lastWrite) {
    const receipt = click.lastWrite;
    if (receipt.status !== 202 || !receipt.body || receipt.body.state !== "running") {
      view.status.state = "error";
      view.status.summary = "未确认提交，请等状态刷新";
      view.status.actions = [];
      return view;
    }
  } else {
    view.request = { key: "clean", method: "POST", body: {} };
  }
  view.status.state = "running";
  view.status.summary = "联想电脑管家正在清理…";
  view.status.actions = [];
  return view;
}
