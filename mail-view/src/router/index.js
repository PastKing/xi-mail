import {ATTACHMENT_LIMIT_KEYS} from '@/config/settings-search.js'
import {createRouter, createWebHistory} from 'vue-router'
import NProgress from 'nprogress';
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {useServerStore} from "@/store/server.js";
import {cvtR2Url} from "@/utils/convert.js";
import {OAUTH_PROVIDERS} from '@/config/oauth-providers.js';

const routes = [
    { path: '/share', name: 'mail-share', component: () => import('@/views/mail-share/index.vue') },
    {
        path: '/',
        name: 'layout',
        redirect: '/inbox',
        component: () => import('@/layout/index.vue'),
        children: [
            {
                path: '/inbox',
                name: 'email',
                component: () => import('@/views/email/index.vue'),
                meta: {
                    title: 'inbox',
                    name: 'email',
                    menu: true
                }
            },
            {
                path: '/message',
                name: 'content',
                component: () => import('@/views/content/index.vue'),
                meta: {
                    title: 'message',
                    name: 'content',
                    menu: false
                }
            },
            {
                path: '/settings',
                name: 'setting',
                component: () => import('@/views/setting/index.vue'),
                meta: {
                    title: 'settings',
                    name: 'setting',
                    menu: true
                }
            },
            {
                path: '/starred',
                name: 'star',
                component: () => import('@/views/star/index.vue'),
                meta: {
                    title: 'starred',
                    name: 'star',
                    menu: true
                }
            },
            {
                path: '/sessions',
                name: 'session',
                component: () => import('@/views/session/index.vue'),
                meta: {
                    title: 'loginSessions',
                    name: 'session',
                    menu: true
                }
            },
        ]

    },
    {
        path: '/login',
        name: 'login',
        component: () => import('@/views/login/index.vue')
    },
    {
        path: `/oauth/:provider(${OAUTH_PROVIDERS.map(provider => provider.id).join('|')})`,
        name: 'oauth-provider-callback',
        component: () => import('@/views/oauth-callback/index.vue')
    },
    {
        path: '/setup',
        name: 'setup',
        component: () => import('@/views/setup/index.vue')
    },
    {
        path: '/test',
        name: 'test',
        component: () => import('@/views/test/index.vue')
    },
    {
        path: '/:pathMatch(.*)*',
        name: '404',
        component: () => import('@/views/404/index.vue')
    }
]


const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes
})

NProgress.configure({
    showSpinner: false,   // 不显示旋转图标
    trickleSpeed: 50,    // 自动递增速度
    minimum: 0.1          // 最小百分比
});

let timer
let first = true

router.beforeEach((to, from, next) => {

    if (to.name === 'sys-setting-security' && ['attachmentPolicy','attachmentPolicyTitle',...ATTACHMENT_LIMIT_KEYS].includes(to.query.find)) {
        const find = ATTACHMENT_LIMIT_KEYS.includes(to.query.find) ? to.query.find : 's3Configuration'
        return next({name:'sys-setting-integration', query:{...to.query, find}, replace:true})
    }

    if (timer) {
        clearTimeout(timer)
    }

    timer = setTimeout(() => {
        NProgress.start()
    }, first ? 200 : 100)

    const serverStore = useServerStore()

    if (serverStore.needSetup && to.name !== 'setup') {
        return next({ name: 'setup' })
    }
    if (!serverStore.needSetup && to.name === 'setup') {
        return next({ name: 'login' })
    }

    const token = serverStore.getToken()

    if (!token && !['login', 'setup', 'oauth-provider-callback', 'mail-share'].includes(to.name)) {
        return next({name: 'login'})
    }

    if (!token && to.name === 'login') {
        loadBackground(next)
        return
    }

    if (token && to.name === 'login') {
        return next(from.path)
    }

    next()

})

function loadBackground(next) {

    const settingStore = useSettingStore();

    if (settingStore.settings.background) {

        const src = cvtR2Url(settingStore.settings.background);

        const img = new Image();
        img.src = src;

        img.onload = () => {
            next()
        };

        img.onerror = () => {
            console.warn("背景图片加载失败:", img.src);
            next()
        };

        setTimeout(() => {
            console.warn("背景加载超时，已放行");
            next()
        }, 3000)

    } else {
        next()
    }

}

router.afterEach((to) => {

    clearTimeout(timer)
    NProgress.done();

    const uiStore = useUiStore()
    if (to.meta.menu) {
        if (['content', 'email', 'send'].includes(to.meta.name)) {
            uiStore.accountShow = window.innerWidth > 767;
        } else {
            uiStore.accountShow = false
        }
    }

    if (window.innerWidth < 1025) {
        uiStore.asideShow = false
    }

    first = false
})

export default router
