function refresh({ settings }) {
    const hotkey = settings.hotkey;
    const parts = hotkey.trim().toUpperCase().split(/[+＋]/).map(part => part.trim());
    const key = parts.pop();
    const modifiers = parts.map(part => part === "CONTROL" ? "CTRL" : part);
    const ctrlTab = key === "TAB" && modifiers.length === 1 && modifiers[0] === "CTRL";
    const regularShortcut = /^[A-Z0-9]$|^F(?:[1-9]|1[0-2])$/.test(key) &&
        modifiers.length > 0 &&
        modifiers.every(part => ["CTRL", "ALT", "SHIFT"].includes(part)) &&
        new Set(modifiers).size === modifiers.length &&
        !(modifiers.includes("ALT") && key === "F4") &&
        !(modifiers.length === 1 && modifiers[0] === "CTRL" && key === "C");
    const valid = ctrlTab || regularShortcut;
    return {
        status: valid ? {
            state: "idle",
            label: "等待宿主支持",
            note: "当前可查看设置和说明。划词翻译与回车复制等待宿主支持。"
        } : {
            state: "idle",
            label: "快捷键格式有误",
            note: "请在插件设置里输入类似 Ctrl+Alt+T 的组合键。"
        }
    };
}
