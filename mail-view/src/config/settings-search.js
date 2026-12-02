// Public setting labels only; never index configured values or credentials.
export const SETTINGS_SEARCH_KEYS = {
 website:['websiteReg','loginDomain','regKey','regKeyHint','regKeyLink','websiteTitle','websiteSubtitle'],
 security:['autoBan','banMessage','emailKeywordBlacklist','senderDomainBlacklist','syncDelete','autoCleanEmail','newEmailNotify','globalToken'],
 registration:['addAccount','multipleEmail','emailPrefix','randomPrefixLength','receiveEmail','autoRefresh','sendEmail','noRecipientTitle','sendProvider','resendWebhookTitle'],
 domain:['domainList','domainMapping'],
 integration:['workersAi','aiModel','aiCodeEnable','s3Configuration','storageType','tgBot','feishuBot','otherEmail','forwardingRules','signUpVerification','loginVerification','addEmailVerification','noticeTitle','noticePopup','popUp'],
 oauth:['oauthIntegration'], 'sub-workers':['subWorkerManage'], appearance:['colorTheme','layoutMode','loginTemplate'],language:['languageSettings','interfaceLanguages','mailTranslation'],servers:['serverManage'],about:['about'],
};
export const SETTINGS_SEARCH_ALIASES = {
 languageSettings:['语言 翻译 多语言 国旗 English 日本語 Edge'],
 senderDomainBlacklist:['senderDomainWhitelist','senderDomainWhitelistDesc','senderFilterModeDesc'],
 autoCleanEmail:['autoCleanExclude'],
 sendProvider:['Cloudflare Resend QueenSMTP SendFlare token SMTP'],
 signUpVerification:['Cloudflare Turnstile CAPTCHA Site Key Secret Key'],
 loginVerification:['Cloudflare Turnstile CAPTCHA login'],
 addEmailVerification:['Cloudflare Turnstile CAPTCHA'],
 oauthIntegration:['NodeLoc Telegram Discord DC LinuxDo GitHub Google OAuth Client ID Client Secret'],
 s3Configuration:['S3 R2 AWS storage'],tgBot:['Telegram Bot token Chat ID','wecomBot','wecomDesc'],
 feishuBot:['Feishu Bot Webhook'],
};
