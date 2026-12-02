import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import rateLimit from './security-rate-limit-service';
import settingService from './setting-service';
import turnstileService from './turnstile-service';

export async function checkPasswordLogin(c, email, token) {
  const ip = c.req?.header('CF-Connecting-IP') || 'unknown';
  await rateLimit.consume(c, 'login-ip', ip, 60, 300);
  const failures = await rateLimit.check(c, 'login-failure-ip', ip, 20);
  const { loginVerify, loginVerifyCount } = await settingService.loginVerificationPolicy(c);
  if (loginVerify === 0 || (loginVerify === 2 && failures >= loginVerifyCount)) {
    if (!token) throw new BizError(t('emptyBotToken'), 428);
    await turnstileService.verify(c, token, 'login');
  }
  await rateLimit.loginCredentials(c, email);
}

export async function recordPasswordLoginFailure(c) {
  await rateLimit.consume(c, 'login-failure-ip', c.req?.header('CF-Connecting-IP') || 'unknown', 20, 900);
}
