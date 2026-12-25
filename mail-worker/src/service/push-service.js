import KvConst from '../const/kv-const';
import settingService from './setting-service';
import barkService from './bark-service';

// PWA Web Push：VAPID 密钥对首次使用时生成并存 KV（私钥不出服务端），
// 订阅存 D1 push_subscription 表，收信时按 RFC 8291 (aes128gcm) 加密推送。
const encoder = new TextEncoder();

function b64urlEncode(bytes) {
	let str = '';
	const arr = new Uint8Array(bytes);
	for (let i = 0; i < arr.length; i += 0x8000) {
		str += String.fromCharCode(...arr.subarray(i, i + 0x8000));
	}
	return btoa(str).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlDecode(str) {
	str = str.replace(/-/g, '+').replace(/_/g, '/');
	while (str.length % 4) str += '=';
	return Uint8Array.from(atob(str), ch => ch.charCodeAt(0));
}

function concat(...parts) {
	const total = parts.reduce((n, p) => n + p.length, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const p of parts) {
		out.set(p, offset);
		offset += p.length;
	}
	return out;
}

async function hmac(keyBytes, data) {
	const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

const pushService = {

	async getVapidKeys(c) {
		const saved = await c.env.kv.get(KvConst.VAPID_KEYS, { type: 'json' });
		if (saved?.publicKey && saved?.privateJwk) return saved;

		const pair = await crypto.subtle.generateKey(
			{ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
		const publicRaw = await crypto.subtle.exportKey('raw', pair.publicKey);
		const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
		const keys = { publicKey: b64urlEncode(publicRaw), privateJwk };
		await c.env.kv.put(KvConst.VAPID_KEYS, JSON.stringify(keys));
		return keys;
	},

	async subscribe(c, userId, subscription) {
		const endpoint = subscription?.endpoint;
		const p256dh = subscription?.keys?.p256dh;
		const auth = subscription?.keys?.auth;
		if (!endpoint || !p256dh || !auth) {
			throw new Error('invalid subscription');
		}
		await c.env.db.prepare(`
			INSERT INTO push_subscription (user_id, endpoint, p256dh, auth)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id,
				p256dh = excluded.p256dh, auth = excluded.auth
		`).bind(userId, endpoint, p256dh, auth).run();
	},

	async unsubscribe(c, userId, endpoint) {
		if (!endpoint) return;
		await c.env.db.prepare(
			'DELETE FROM push_subscription WHERE endpoint = ? AND user_id = ?'
		).bind(endpoint, userId).run();
	},

	async vapidJwt(c, keys, endpoint, subject) {
		const aud = new URL(endpoint).origin;
		const header = b64urlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
		const payload = b64urlEncode(encoder.encode(JSON.stringify({
			aud,
			exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
			sub: subject,
		})));
		const data = `${header}.${payload}`;
		const privateKey = await crypto.subtle.importKey(
			'jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
		const signature = await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' }, privateKey, encoder.encode(data));
		return `${data}.${b64urlEncode(signature)}`;
	},

	// RFC 8291 aes128gcm 内容加密
	async encryptPayload(subscription, payloadText) {
		const uaPublic = b64urlDecode(subscription.p256dh);
		const authSecret = b64urlDecode(subscription.auth);

		const asPair = await crypto.subtle.generateKey(
			{ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asPair.publicKey));
		const uaKey = await crypto.subtle.importKey(
			'raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
		const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
			{ name: 'ECDH', public: uaKey }, asPair.privateKey, 256));

		const prkKey = await hmac(authSecret, ecdhSecret);
		const keyInfo = concat(encoder.encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic);
		const ikm = await hmac(prkKey, concat(keyInfo, new Uint8Array([1])));

		const salt = crypto.getRandomValues(new Uint8Array(16));
		const prk = await hmac(salt, ikm);
		const cek = (await hmac(prk, concat(
			encoder.encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])))).slice(0, 16);
		const nonce = (await hmac(prk, concat(
			encoder.encode('Content-Encoding: nonce'), new Uint8Array([0, 1])))).slice(0, 12);

		const plaintext = concat(encoder.encode(payloadText), new Uint8Array([2]));
		const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
		const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv: nonce }, cekKey, plaintext));

		const rs = new Uint8Array(4);
		new DataView(rs.buffer).setUint32(0, 4096);
		return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
	},

	async sendToSubscription(c, keys, subscription, payload, subject) {
		const body = await this.encryptPayload(subscription, JSON.stringify(payload));
		const jwt = await this.vapidJwt(c, keys, subscription.endpoint, subject);
		return fetch(subscription.endpoint, {
			method: 'POST',
			headers: {
				'Authorization': `vapid t=${jwt}, k=${keys.publicKey}`,
				'Content-Encoding': 'aes128gcm',
				'Content-Type': 'application/octet-stream',
				'TTL': '86400',
				'Urgency': 'normal',
			},
			body,
		});
	},

	// 收信时推送给收件用户的所有订阅；无人收件时推给管理员（user_id 最小订阅不做区分则不推）
	async sendEmail(c, emailRow) {
		try {
			if (!emailRow.userId) return;
			const { results } = await c.env.db.prepare(
				'SELECT endpoint, p256dh, auth FROM push_subscription WHERE user_id = ?'
			).bind(emailRow.userId).all();
			if (!results?.length) return;

			const setting = await settingService.query(c);
			const site = barkService.siteUrl(setting);
			const domain = (setting.domainList || [])[0]?.replace(/^@/, '');
			const subject = domain ? `mailto:admin@${domain}` : (site || 'mailto:admin@example.com');
			const from = emailRow.name
				? `${emailRow.name} <${emailRow.sendEmail}>`
				: emailRow.sendEmail;
			const summary = (emailRow.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
			const payload = {
				title: emailRow.subject || '(无主题)',
				body: `${emailRow.code ? `验证码：${emailRow.code}\n` : ''}${from}${summary ? `\n${summary}` : ''}`,
				url: site ? `${site}/inbox` : '/inbox',
				tag: `email-${emailRow.emailId}`,
			};

			const keys = await this.getVapidKeys(c);
			await Promise.all(results.map(async (sub) => {
				try {
					const res = await this.sendToSubscription(c, keys, sub, payload, subject);
					if (res.status === 404 || res.status === 410) {
						await c.env.db.prepare(
							'DELETE FROM push_subscription WHERE endpoint = ?'
						).bind(sub.endpoint).run();
					} else if (!res.ok) {
						console.error(`Web Push 失败: status ${res.status} ${await res.text()}`);
					}
				} catch (e) {
					console.error(`Web Push 失败: ${e.message}`);
				}
			}));
		} catch (e) {
			console.error(`Web Push 失败: ${e.message}`);
		}
	},
};

export default pushService;
