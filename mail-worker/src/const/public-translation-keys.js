// Only the text used before authentication is exposed by the public language
// pack. The full generated dictionary is available through the authenticated
// translation endpoint after login.
export const PUBLIC_TRANSLATION_KEYS = new Set([
  'attachments', 'authCreate', 'authSignIn', 'botVerifyMsg', 'confirm', 'confirmPwd',
  'confirmPwdFailMsg', 'copySuccess', 'emailAccount', 'emptyEmailMsg', 'emptyPwdMsg',
  'emptyRegKeyMsg', 'getRegKey', 'loginAccountPlaceholder',
  'hasAccount', 'languageChoose', 'languageNoResults', 'languageSearch', 'languageSwitchFailed',
  'languageSwitching', 'loadingIndicator', 'loginBtn', 'loginSubTitle', 'loginSwitch', 'minEmailPrefix',
  'noAccount', 'notEmailMsg', 'oauthSignInWith',
  'openSource', 'orDivider', 'password', 'passwordLengthCheck',
  'passwordLowerCheck', 'passwordNumberCheck', 'passwordRequirementsMet',
  'passwordRequirementsTitle', 'passwordSpaceCheck', 'passwordSymbolCheck',
  'passwordUpperCheck', 'pwdRuleHint', 'pwdWeakMsg', 'refresh', 'regBtn',
  'regKey', 'regKeyOptional', 'regSubTitle', 'regSuccessMsg', 'regSwitch', 'registerAddressHint',
  'serverConnect', 'serverConnectFail', 'serverConnectSuccess', 'serverConnecting', 'serverName',
  'serverNamePlaceholder', 'serverUrl', 'serverUrlPlaceholder', 'setupDesc', 'setupTitle',
  'shareAutoRefresh', 'shareCodeInbox', 'shareConnectionEnded', 'shareConnecting',
  'shareConnected', 'shareCopyAddress', 'shareCopyCode', 'shareCopyManual', 'shareExpires',
  'shareHolderNote', 'shareLatestCode', 'shareLinkDetails', 'shareLoadFailed', 'shareLoadMore',
  'shareLoading', 'shareLoadingHint', 'shareMailbox', 'shareMailboxHint',
  'shareMessageUnavailable', 'sharePreviousCodes', 'shareReadMail', 'shareRecentLimit',
  'shareScopeShort', 'shareTimeRemaining', 'shareTitle', 'shareTryAgain', 'shareUnavailable',
  'shareUnavailableHint', 'shareUpdatedAt', 'shareWaiting', 'shareWaitingHint', 'simpleAndFocused',
  'twoFactorCode', 'twoFactorLoginHint', 'twoFactorTitle', 'verifyModuleFailed',
]);
