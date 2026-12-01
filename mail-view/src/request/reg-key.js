import http from '@/axios/index.js';

export function regKeyList(params) {
    return http.get('/regKey/list', {params:{...params}})
}

export function regKeyAdd(form) {
    return http.post('/regKey/add',form)
}

export function regKeyUpdate(form) {
    return http.put('/regKey/update', form)
}

export function regKeyDelete(regKeyIds) {
    return http.delete('/regKey/delete?regKeyIds='+ regKeyIds)
}

export function regKeyClearNotUse() {
    return http.delete('/regKey/clearNotUse')
}

export function regKeyHistory(regKeyId, page) {
    return http.get('/regKey/history', {params:{regKeyId, page}})
}
