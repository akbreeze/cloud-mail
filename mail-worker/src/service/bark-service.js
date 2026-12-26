import settingService from './setting-service';
import domainUtils from '../utils/domain-uitls';

// Bark 推送通道：收信后按 Bark POST /push 格式推送到 iOS。
// device key 由管理员在系统设置中填写，默认服务器 https://api.day.app，可填自建服务器。
const barkService = {

	// 用户常从 Bark App 复制完整 URL（https://api.day.app/<key>/标题/内容）填进 key 框，
	// 这里提取纯 key；也处理前后空格、key 后带路径等情况。
	normalizeKey(raw) {
		if (!raw) return '';
		let key = String(raw).trim();
		if (!key) return '';
		try {
			if (/^https?:\/\//i.test(key)) {
				const url = new URL(key);
				key = url.pathname.split('/').filter(Boolean)[0] || '';
			}
		} catch {
			// 不是合法 URL 时按普通字符串继续处理
		}
		key = key.split(/[/?#\s]/).filter(Boolean)[0] || '';
		return key.trim();
	},

	// 服务器地址归一化：补协议、去尾斜杠；误填完整推送 URL 时只保留 origin。
	normalizeServer(raw) {
		let server = String(raw || '').trim();
		if (!server) return 'https://api.day.app';
		if (!/^https?:\/\//i.test(server)) {
			server = `https://${server}`;
		}
		try {
			return new URL(server).origin;
		} catch {
			return server.replace(/\/+$/, '');
		}
	},

	siteUrl(setting) {
		if (setting.customDomain) {
			return domainUtils.toOssDomain(setting.customDomain);
		}
		const domain = (setting.domainList || [])[0]?.replace(/^@/, '');
		return domain ? `https://mail.${domain}` : '';
	},

	// 实际发送，返回 { ok, status, message }，不抛出异常、不回传 key。
	async push({ barkKey, barkServer, title, body, url }) {
		const key = this.normalizeKey(barkKey);
		if (!key) {
			return { ok: false, status: 0, message: 'Bark device key 未配置' };
		}
		const server = this.normalizeServer(barkServer);
		try {
			const res = await fetch(`${server}/push`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					device_key: key,
					title,
					body,
					group: 'Cloud Mail',
					url: url || undefined,
				}),
			});
			const text = await res.text();
			let message = text;
			try {
				const json = JSON.parse(text);
				message = json.message || text;
				if (res.ok && json.code !== undefined && json.code !== 200) {
					return { ok: false, status: res.status, message };
				}
			} catch {
				// 非 JSON 响应直接用原文
			}
			return { ok: res.ok, status: res.status, message };
		} catch (e) {
			return { ok: false, status: 0, message: e.message };
		}
	},

	async sendEmail(c, emailRow) {
		const setting = await settingService.query(c);
		const { barkKey, barkServer } = setting;
		if (!barkKey) return;

		const from = emailRow.name
			? `${emailRow.name} <${emailRow.sendEmail}>`
			: emailRow.sendEmail;
		const summary = (emailRow.text || '')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 200);
		const code = emailRow.code ? `验证码：${emailRow.code}\n` : '';

		const result = await this.push({
			barkKey,
			barkServer,
			title: emailRow.subject || '(无主题)',
			body: `${code}${from}${summary ? `\n${summary}` : ''}`,
			url: this.siteUrl(setting) || undefined,
		});
		if (!result.ok) {
			console.error(`Bark 推送失败: status ${result.status} ${result.message}`);
		}
	},

	// 系统设置「发送测试推送」：优先用表单里新填的 key/server，未填则用已保存配置。
	async sendTest(c, params = {}) {
		const setting = await settingService.query(c);
		const barkKey = params.barkKey && !String(params.barkKey).includes('******')
			? params.barkKey
			: setting.barkKey;
		const barkServer = params.barkServer !== undefined && String(params.barkServer).trim()
			? params.barkServer
			: setting.barkServer;
		const result = await this.push({
			barkKey,
			barkServer,
			title: 'Cloud Mail 测试推送',
			body: '这是一条测试推送，收到说明 Bark 配置正常。',
			url: this.siteUrl(setting) || undefined,
		});
		if (!result.ok) {
			console.error(`Bark 测试推送失败: status ${result.status} ${result.message}`);
		}
		return result;
	},
};

export default barkService;
