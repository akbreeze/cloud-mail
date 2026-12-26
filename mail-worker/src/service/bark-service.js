import settingService from './setting-service';
import domainUtils from '../utils/domain-uitls';
import emailUtils from '../utils/email-utils';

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
	async push({ barkKey, barkServer, title, subtitle, body, group, copy, url }) {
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
					subtitle: subtitle || undefined,
					body,
					group: group || 'Cloud Mail',
					copy: copy || undefined,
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

	// 通知格式对齐 Telegram 转发：title=主题，subtitle=发件人，
	// body 首行收件邮箱 + 正文摘要，group 按收件邮箱分组，验证码走 copy 长按复制。
	formatEmail(emailRow, setting = {}) {
		const fromMode = setting.barkMsgFrom || 'show';
		const toMode = setting.barkMsgTo || 'show';
		const textMode = setting.barkMsgText || 'show';

		let subtitle;
		if (fromMode === 'show') {
			subtitle = emailRow.name
				? `${emailRow.name} <${emailRow.sendEmail || ''}>`
				: (emailRow.sendEmail || '');
		} else if (fromMode === 'only-name') {
			subtitle = emailRow.name || emailRow.sendEmail || '';
		}

		const lines = [];
		if (toMode === 'show' && emailRow.toEmail) {
			lines.push(`收件邮箱：${emailRow.toEmail}`);
		}
		if (emailRow.code) {
			lines.push(`验证码：${emailRow.code}（长按通知可复制）`);
		}
		if (textMode === 'show') {
			const text = emailUtils.formatText(emailRow.text)
				|| emailUtils.htmlToText(emailRow.content);
			const summary = text.replace(/\s+/g, ' ').trim().slice(0, 200);
			if (summary) lines.push(summary);
		}

		const site = this.siteUrl(setting);
		return {
			title: emailRow.subject || '(无主题)',
			subtitle: subtitle || undefined,
			body: lines.join('\n') || '(无正文)',
			group: emailRow.toEmail || 'Cloud Mail',
			copy: emailRow.code || undefined,
			url: site
				? `${site}/inbox${emailRow.emailId ? `?emailId=${emailRow.emailId}` : ''}`
				: undefined,
		};
	},

	async sendEmail(c, emailRow) {
		const setting = await settingService.query(c);
		const { barkKey, barkServer } = setting;
		if (!barkKey) return;

		const result = await this.push({
			barkKey,
			barkServer,
			...this.formatEmail(emailRow, setting),
		});
		if (!result.ok) {
			console.error(`Bark 推送失败: status ${result.status} ${result.message}`);
		}
	},

	// 系统设置「发送测试推送」：优先用表单里新填的 key/server，未填则用已保存配置。
	// 按新格式发一条示例，方便看清发件人/收件邮箱的呈现效果。
	async sendTest(c, params = {}) {
		const setting = await settingService.query(c);
		const barkKey = params.barkKey && !String(params.barkKey).includes('******')
			? params.barkKey
			: setting.barkKey;
		const barkServer = params.barkServer !== undefined && String(params.barkServer).trim()
			? params.barkServer
			: setting.barkServer;
		const domain = (setting.domainList || [])[0]?.replace(/^@/, '') || 'example.com';
		const example = {
			subject: '[测试] Cloud Mail 测试推送',
			name: '示例发件人',
			sendEmail: 'sender@example.com',
			toEmail: `admin@${domain}`,
			text: '这是一条测试推送：标题是邮件主题，副标题是发件人，这里是正文摘要。收到说明 Bark 配置正常。',
			code: '123456',
		};
		const result = await this.push({
			barkKey,
			barkServer,
			...this.formatEmail(example, setting),
		});
		if (!result.ok) {
			console.error(`Bark 测试推送失败: status ${result.status} ${result.message}`);
		}
		return result;
	},
};

export default barkService;
