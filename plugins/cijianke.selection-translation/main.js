function clean(text) {
    return text.replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, " ").trim();
}

function refresh(input) {
    return {
        status: {
            state: "idle",
            label: input.httpsPostAuthorized ? "等待划词" : "请授权翻译服务",
            note: "在插件设置中授权划词、选择快捷键，并授权可信的 LibreTranslate 服务地址。选中文字后按快捷键，在这里确认原文。"
        }
    };
}

function event(input) {
    if (input.event.name !== "selection.triggered" || !input.httpsPostAuthorized) return refresh(input);
    const text = clean(input.event.text);
    if (!text) return refresh(input);
    if (Array.from(text).length > 200) {
        return {status: {state: "idle", label: "选区过长", note: "请重新选择不超过 200 字的内容。原文未发送。"}};
    }
    return {
        status: {
            state: "idle",
            label: "确认原文",
            note: "点击「发送翻译」将把框内文字发给你在设置里授权的 LibreTranslate 服务。请勿发送敏感信息。",
            fields: [{key: "text", label: "原文", value: text, max: 200, multiline: true}],
            actions: [{id: "translate", label: "发送翻译"}, {id: "clear", label: "清除"}]
        }
    };
}

function action(input) {
    const {id, form, lastWrite} = input.action;
    if (id !== "translate" || !input.httpsPostAuthorized) return refresh(input);
    if (lastWrite) {
        const result = lastWrite.body?.translatedText;
        const text = typeof result === "string" ? clean(result) : "";
        const chars = Array.from(text);
        if (lastWrite.error || lastWrite.status !== 200 || !text || chars.length > 2000) {
            return {status: {state: "error", label: "未获得有效译文", note: "请检查服务地址、语言支持或请求限额，再重新划词。"}};
        }
        return {
            status: {
                state: "succeeded",
                label: "译文",
                note: chars.length <= 300 ? text : chars.slice(0, 280).join("") + "…（复制可获取全文）",
                actions: [{id: "copy", label: "复制译文", copy: text}, {id: "clear", label: "清除"}]
            }
        };
    }
    const q = clean(form.text || "");
    if (!q || Array.from(q).length > 200) return refresh(input);
    const chinese = /[\u3400-\u9fff]/.test(q);
    return {httpsPost: {q, source: chinese ? "zh" : "en", target: chinese ? "en" : "zh", format: "text"}};
}
