import {onBeforeUnmount, onMounted, ref} from 'vue';

// 三栏布局断点：>=1280px 时列表 + 阅读窗格同屏（加上左侧菜单/邮箱栏共三栏），
// 窄屏保持原有单栏跳转详情页。
export const THREE_PANE_MIN_WIDTH = 1280;

export function useThreePane() {
    const wide = ref(window.innerWidth >= THREE_PANE_MIN_WIDTH);
    const paneEmailId = ref(0);
    const mq = window.matchMedia(`(min-width: ${THREE_PANE_MIN_WIDTH}px)`);
    const onChange = (e) => {
        wide.value = e.matches;
    };
    onMounted(() => mq.addEventListener('change', onChange));
    onBeforeUnmount(() => mq.removeEventListener('change', onChange));

    // 宽屏时在右栏打开并返回 true；窄屏返回 false，调用方走原路由跳转
    function openInPane(email) {
        if (!wide.value) return false;
        paneEmailId.value = email.emailId;
        return true;
    }

    return {wide, paneEmailId, openInPane};
}
