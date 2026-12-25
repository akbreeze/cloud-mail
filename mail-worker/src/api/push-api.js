import app from '../hono/hono';
import result from '../model/result';
import pushService from '../service/push-service';
import userContext from '../security/user-context';

// 以下接口都走现有 JWT 鉴权中间件（不在 exclude 列表中）
app.get('/push/vapidPublicKey', async (c) => {
	const keys = await pushService.getVapidKeys(c);
	return c.json(result.ok({ publicKey: keys.publicKey }));
});

app.post('/push/subscribe', async (c) => {
	const subscription = await c.req.json();
	await pushService.subscribe(c, userContext.getUserId(c), subscription);
	return c.json(result.ok());
});

app.post('/push/unsubscribe', async (c) => {
	const { endpoint } = await c.req.json();
	await pushService.unsubscribe(c, userContext.getUserId(c), endpoint);
	return c.json(result.ok());
});
