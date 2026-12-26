import http from '@/axios/index.js'

export function accountList(accountId, size, lastSort, folderId, folderPosition, keyword) {
    const params = {accountId, size, lastSort};
    if (folderId >= 0) Object.assign(params,{folderId,folderPosition});
    if (keyword) params.keyword = keyword;
    return http.get('/account/list', {params});
}

// Local pickers need every page, including accounts beyond the API's 100-row cap.
export async function accountOptionsList() {
    const rows = new Map();
    let last;
    for (;;) {
        const page = await accountList(last?.accountId || 0, 100, last?.sort ?? null);
        const previous = rows.size;
        for (const item of page) rows.set(item.accountId, item);
        if (page.length < 100 || previous === rows.size) return [...rows.values()];
        last = page.at(-1);
    }
}

export const listFolders = () => http.get('/account/folders');
export const folderCandidates = (folderId, after) => http.get('/account/folders', {params:{candidates:1,folderId,after}});
export const updateFolders = data => http.post('/account/folders', data);

export function accountAdd(email,token) {
    return http.post('/account/add', {email,token})
}

export function accountSetName(accountId,name) {
    return http.put('/account/setName', {name,accountId})
}

export function accountDelete(accountId) {
    return http.delete('/account/delete', {params: {accountId}})
}

export function accountSetAllReceive(accountId) {
    return http.put('/account/setAllReceive', {accountId})
}

export function accountSetAsTop(accountId) {
    return http.put('/account/setAsTop', {accountId})
}

export function accountCancelTop(accountId) {
    return http.put('/account/cancelTop', {accountId})
}
