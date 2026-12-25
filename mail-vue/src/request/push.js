import http from '@/axios/index.js';

export function pushVapidPublicKey() {
    return http.get('/push/vapidPublicKey')
}

export function pushSubscribe(subscription) {
    return http.post('/push/subscribe', subscription)
}

export function pushUnsubscribe(endpoint) {
    return http.post('/push/unsubscribe', {endpoint})
}
