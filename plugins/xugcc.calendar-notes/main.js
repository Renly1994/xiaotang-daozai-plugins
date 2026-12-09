// The compatible host draws the offline journal in its owned calendar panel.
// Older hosts display this compatibility message instead of a second notes database.
function refresh(input) {
    return {
        status: {
            state: "idle", label: "日历记事",
            summary: "请使用支持日历记事面板的岛仔版本。今天是 " + input.today
        }
    };
}


