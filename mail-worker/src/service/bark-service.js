import settingService from './setting-service';
import domainUtils from '../utils/domain-uitls';

// Bark 推送通道：收信后按 Bark POST /push 格式推送到 iOS。
// device key 由管理员在系统设置中填写，默认服务器 https://api.day.app，可填自建服务器。
const barkService = {

	siteUrl(setting) {
		if (setting.customDomain) {
			return domainUtils.toOssDomain(setting.customDomain);
		}
		const domain = (setting.domainList || [])[0]?.replace(/^@/, '');
		return domain ? `https://mail.${domain}` : '';
	},

	async sendEmail(c, emailRow) {
		try {
			const setting = await settingService.query(c);
			const { barkKey, barkServer } = setting;
			if (!barkKey) return;

			const server = (barkServer || 'https://api.day.app').replace(/\/+$/, '');
			const from = emailRow.name
				? `${emailRow.name} <${emailRow.sendEmail}>`
				: emailRow.sendEmail;
			const summary = (emailRow.text || '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 200);
			const code = emailRow.code ? `验证码：${emailRow.code}\n` : '';

			const res = await fetch(`${server}/push`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					device_key: barkKey,
					title: emailRow.subject || '(无主题)',
					body: `${code}${from}${summary ? `\n${summary}` : ''}`,
					group: 'Cloud Mail',
					url: this.siteUrl(setting) || undefined,
				}),
			});

			if (!res.ok) {
				console.error(`Bark 推送失败: status ${res.status} ${await res.text()}`);
			}
		} catch (e) {
			console.error(`Bark 推送失败: ${e.message}`);
		}
	},
};

export default barkService;
