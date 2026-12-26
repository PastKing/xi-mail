import http from '@/axios/index.js';

export function createRecipientMailbox(emailId, token) {
    return http.post('/allEmail/createMailbox', {emailId, token})
}

export function allEmailList(params) {
    return http.get('/allEmail/list', {params: {...params, skipStats: params.emailId ? '1' : undefined}})
}

export function allEmailSenderStatistics(params) {
    return http.get('/allEmail/senderStatistics', {params, noMsg:true, timeout:35000})
}

export function allEmailDelete(emailIds) {
    return http.delete('/allEmail/delete?emailIds=' + emailIds)
}

export function allEmailBatchDelete(params) {
    return http.delete('/allEmail/batchDelete', {params: params} )
}

export function allEmailLatest(emailId, filters = {}) {
    return http.get('/allEmail/latest', {params: {...filters, emailId, poll: 1}, noMsg: true, timeout: 35 * 1000})
}
