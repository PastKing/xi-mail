export const ATTACHMENT_LIMIT_KEYS = ['attachmentMaxFile','attachmentMaxEmail','attachmentStorageWarning','attachmentStorageLimit']

// Public setting labels only; never index configured values or credentials.
export const SETTINGS_SEARCH_KEYS = {
 website:['websiteReg','loginDomain','regKey','regKeyHint','regKeyLink','websiteTitle','websiteSubtitle'],
 security:['autoBan','banMessage','emailKeywordBlacklist','senderDomainBlacklist','syncDelete','autoCleanEmail','newEmailNotify','globalToken','cleanupTitle'],
 registration:['addAccount','multipleEmail','emailPrefix','randomPrefixLength','receiveEmail','autoRefresh','sendEmail','noRecipientTitle','sendProvider','resendWebhookTitle'],
 domain:['domainList','domainMapping'],
 integration:['workersAi','aiModel','aiCodeEnable','s3Configuration','storageType',...ATTACHMENT_LIMIT_KEYS,'tgBot','feishuBot','otherEmail','forwardingRules','signUpVerification','loginVerification','addEmailVerification','noticeTitle','noticePopup','popUp','noticeTimeline','announcement'],
 oauth:['oauthIntegration'], 'sub-workers':['subWorkerManage'], appearance:['colorTheme','loadingAnimation','layoutMode','loginTemplate'],language:['languageSettings','interfaceLanguages','mailTranslation'],servers:['serverManage'],about:['about'],
};
export const SETTINGS_SEARCH_ALIASES = {
 languageSettings:['语言 翻译 多语言 国旗 English 日本語 Edge'],
 loadingAnimation:['加载动画 加载中 过渡效果 四点旋转 能量条 波形 圆环 spinner'],
 senderDomainBlacklist:['senderDomainWhitelist','senderDomainWhitelistDesc','senderFilterModeDesc'],
 autoCleanEmail:['autoCleanExclude'],
 cleanupTitle:['cleanupImages','cleanupFiles','attachmentCleanDays'],
 sendProvider:['Resend QueenSMTP SendFlare SMTPDog Cloudflare Email token SMTP'],
 signUpVerification:['Cloudflare Turnstile CAPTCHA Site Key Secret Key'],
 loginVerification:['Cloudflare Turnstile CAPTCHA login'],
 addEmailVerification:['Cloudflare Turnstile CAPTCHA'],
 oauthIntegration:['NodeLoc Telegram Discord DC LinuxDo GitHub Google OAuth Client ID Client Secret'],
 s3Configuration:['S3 R2 AWS storage'],tgBot:['Telegram Bot token Chat ID'],
 feishuBot:['Feishu Bot Webhook'],
};
