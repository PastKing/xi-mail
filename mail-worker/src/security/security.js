import BizError from '../error/biz-error';
import constant from '../const/constant';
import jwtUtils from '../utils/jwt-utils';
import KvConst from '../const/kv-const';
import dayjs from 'dayjs';
import userService from '../service/user-service';
import permService from '../service/perm-service';
import sessionService from '../service/session-service';
import { trustedStateChangeOrigin } from './response-headers';
import { t } from '../i18n/i18n'
import app from '../hono/hono';

const publicExact = [
	'/translation/public-pack',
	'/attachment/view',
	'/mail-share/read',
	'/mail-share/content',
	'/mail-share/attachment',
	'/login',
	'/login/two-factor',
	'/register',
	'/setting/websiteConfig',
	'/setting/loginBackground',
	'/public/latestRelease',
	'/webhooks',
	'/public/genToken',
];
const publicTrees = ['/attachment/sent/', '/init/', '/telegram/', '/oauth/', '/admin/'];

const requirePerms = [
	'/translation/config', '/translation/save', '/translation/generate', '/translation/catalog/refresh', '/translation/register',
	'/mail-share/',
	'/transfer/', '/my/oauth',
	'/email/send',
	'/email/delete',
	'/account/list',
	'/account/folders',
	'/account/delete',
	'/account/add',
	'/my/delete',
	'/analysis/echarts',
	'/role/add',
	'/role/list',
	'/role/delete',
	'/role/permTree',
	'/role/selectUse',
	'/role/set',
	'/role/setDefault',
	'/allEmail/list',
	'/allEmail/createMailbox',
	'/allEmail/delete',
	'/allEmail/batchDelete',
	'/allEmail/latest',
	'/allEmail/senderStatistics',
	'/setting/setBackground',
	'/setting/deleteBackground',
	'/setting/set',
	'/setting/query',
	'/setting/senderDomain/block',
	'/setting/s3/test',
	'/setting/globalToken',
	'/user/delete',
	'/user/setPwd',
	'/user/setStatus',
	'/user/setType',
	'/user/list',
	'/user/resetSendCount',
	'/user/add',
	'/user/deleteAccount',
	'/user/allAccount',
	'/user/restore',
	'/user/batchSetStatus',
	'/user/batchRestore',
	'/regKey/add',
	'/regKey/update',
	'/regKey/list',
	'/regKey/delete',
	'/regKey/clearNotUse',
	'/regKey/history',
	'/sub-worker/',
];

const premKey = {
	'account:share': ['/mail-share/list', '/mail-share/create', '/mail-share/revoke'],
	'transfer:query': ['/transfer/pending', '/transfer/sent', '/transfer/received-history'],
	'transfer:send': ['/transfer/create'],
	'transfer:receive': ['/transfer/accept', '/transfer/reject'],
	'oauth:manage': ['/my/oauth', '/my/oauth/'],
	'email:delete': ['/email/delete'],
	'email:send': ['/email/send'],
	'account:add': ['/account/add'],
	'account:query': ['/account/list', '/account/folders'],
	'account:delete': ['/account/delete'],
	'my:delete': ['/my/delete'],
	'role:add': ['/role/add'],
	'role:set': ['/role/set','/role/setDefault'],
	'role:query': ['/role/list', '/role/permTree', '/role/selectUse'],
	'role:delete': ['/role/delete'],
	'user:query': ['/user/list','/user/allAccount', '/role/selectUse'],
	'user:add': ['/user/add'],
	'user:reset-send': ['/user/resetSendCount'],
	'user:set-pwd': ['/user/setPwd'],
	'user:set-status': ['/user/setStatus', '/user/batchSetStatus'],
	'user:set-type': ['/user/setType'],
	'user:delete': ['/user/delete','/user/deleteAccount', '/user/restore', '/user/batchRestore'],
	'all-email:query': ['/allEmail/list','/allEmail/latest','/allEmail/senderStatistics','/allEmail/createMailbox'],
	'all-email:delete': ['/allEmail/delete','/allEmail/batchDelete'],
	'setting:query': ['/setting/query', '/setting/globalToken', '/sub-worker/list', '/translation/config'],
	'setting:set': ['/setting/set', '/setting/setBackground','/setting/deleteBackground', '/setting/senderDomain/block', '/setting/s3/test', '/setting/globalToken/enabled', '/setting/globalToken/generate', '/sub-worker/', '/translation/save', '/translation/generate', '/translation/catalog/refresh', '/translation/register'],
	'analysis:query': ['/analysis/echarts'],
	'reg-key:add': ['/regKey/add', '/regKey/update'],
	'reg-key:query': ['/regKey/list','/regKey/history', '/role/selectUse'],
	'reg-key:delete': ['/regKey/delete','/regKey/clearNotUse'],
};

app.use('*', async (c, next) => {

	const path = c.req.path;

	if (publicExact.includes(path) || publicTrees.some(root => path.startsWith(root))) {
		return await next();
	}

	if (path.startsWith('/public')) {

		const userPublicToken = await c.env.kv.get(KvConst.PUBLIC_KEY);
		const publicToken = c.req.header(constant.TOKEN_HEADER);
		if (publicToken !== userPublicToken) {
			throw new BizError(t('publicTokenFail'), 401);
		}
		return await next();
	}


	const jwt = c.req.header(constant.TOKEN_HEADER);

	const result = await jwtUtils.verifyToken(c, jwt);

	if (!result) {
		throw new BizError(t('authExpired'), 401);
	}

	const { userId, token } = result;
	const authInfo = await sessionService.get(c, userId, token);

	if (!authInfo) {
		throw new BizError(t('authExpired'), 401);
	}

	if (!authInfo.tokens.includes(token) || sessionService.isExpired(authInfo, token)) {
		throw new BizError(t('authExpired'), 401);
	}
	if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)
		&& !trustedStateChangeOrigin(c.req.raw, c.env.CORS_ALLOWED_ORIGINS)) {
		throw new BizError(t('requestOriginInvalid'), 403);
	}

	const permIndex = requirePerms.findIndex(item => {
		return path.startsWith(item);
	});

	if (permIndex > -1) {

		const permKeys = await permService.userPermKeys(c, authInfo.user.userId);

		const userPaths = permKeyToPaths(permKeys);

		const userPermIndex = userPaths.findIndex(item => {
			return item.endsWith('/') ? path.startsWith(item) : path === item;
		});

		if (userPermIndex === -1 && authInfo.user.email !== c.env.admin) {
			throw new BizError(t('unauthorized'), 403);
		}

	}
	if (await sessionService.isRevoked(c, userId, token, result.iatMs ?? result.iat * 1000)) {
		throw new BizError(t('authExpired'), 401);
	}

	const refreshTime = dayjs(authInfo.refreshTime).startOf('day');
	const nowTime = dayjs().startOf('day')
	let dirty = sessionService.touch(c, authInfo, token);

	if (!nowTime.isSame(refreshTime)) {
		authInfo.refreshTime = dayjs().toISOString();
		await userService.updateUserInfo(c, authInfo.user.userId);
		dirty = true;
	}

	if (dirty) {
		await sessionService.save(c, userId, authInfo);
	}

	c.set('user',authInfo.user)
	c.set('token', token)

	return await next();
});

function permKeyToPaths(permKeys) {

	const paths = [];

	for (const key of permKeys) {
		const routeList = premKey[key];
		if (routeList && Array.isArray(routeList)) {
			paths.push(...routeList);
		}
	}
	return paths;
}
