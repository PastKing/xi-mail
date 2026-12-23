    import { defineStore } from 'pinia'

export const useAccountStore = defineStore('account', {
    state: () => ({
        currentAccountId: 0,
        currentAccount: {},
        mailboxRevision: 0,
        changeUserAccountName: ''
    })
})
