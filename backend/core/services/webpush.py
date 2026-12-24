import json
import logging
import threading

from django.conf import settings

from core.models import Order, OrderPushSubscription

logger = logging.getLogger(__name__)


class WebPushNotifier:
    """Отправка Web Push уведомлений гостям при смене статуса заказа."""

    STATUS_MESSAGES = {
        Order.Status.IN_PROGRESS: (
            'АРИЯ — Заказ №{num} принят',
            'Уже готовим ваш заказ!',
        ),
        Order.Status.COMPLETED: (
            'АРИЯ — Заказ №{num} готов!',
            'Можете забирать ваш заказ',
        ),
    }

    @classmethod
    def _send_to_subscriptions(cls, subscriptions: list[tuple[int, str, str, str]], payload: str) -> None:
        try:
            from pywebpush import WebPushException, webpush
        except ImportError:
            logger.warning('pywebpush is not installed; skipping Web Push notification.')
            return

        private_key = (getattr(settings, 'VAPID_PRIVATE_KEY', '') or '').strip()
        admin_email = (getattr(settings, 'VAPID_ADMIN_EMAIL', '') or 'mailto:admin@ariya-georgievsk.ru').strip()
        if not admin_email.startswith('mailto:'):
            admin_email = f'mailto:{admin_email}'

        if not private_key:
            logger.info('VAPID_PRIVATE_KEY not configured; skipping Web Push notification.')
            return

        expired_ids: list[int] = []
        for sub_id, endpoint, p256dh, auth in subscriptions:
            subscription_info = {
                'endpoint': endpoint,
                'keys': {
                    'p256dh': p256dh,
                    'auth': auth,
                },
            }
            try:
                webpush(
                    subscription_info=subscription_info,
                    data=payload,
                    vapid_private_key=private_key,
                    vapid_claims={'sub': admin_email},
                    ttl=3600,
                )
            except WebPushException as exc:
                status_code = getattr(getattr(exc, 'response', None), 'status_code', None)
                if status_code in (404, 410):
                    expired_ids.append(sub_id)
                else:
                    logger.warning(
                        'WebPush error for subscription #%s (status %s): %s',
                        sub_id,
                        status_code,
                        exc,
                    )
            except Exception as exc:
                logger.warning('Unexpected WebPush error for subscription #%s: %s', sub_id, exc)

        if expired_ids:
            OrderPushSubscription.objects.filter(id__in=expired_ids).delete()
            logger.info('Deleted %s expired push subscription(s).', len(expired_ids))

    @classmethod
    def notify_status_change(cls, order: Order) -> bool:
        template = cls.STATUS_MESSAGES.get(order.status)
        if not template:
            return False

        subs = list(
            order.push_subscriptions.values_list('id', 'endpoint', 'p256dh', 'auth')
        )
        if not subs:
            return False

        title_tpl, body = template
        payload = json.dumps(
            {
                'title': title_tpl.format(num=order.display_number),
                'body': body,
                'url': f'/order/{order.id}',
                'icon': '/icon-192.png',
                'tag': f'ariya-order-{order.id}-{order.status}',
            },
            ensure_ascii=False,
        )

        worker = threading.Thread(
            target=cls._send_to_subscriptions,
            args=(subs, payload),
            daemon=True,
        )
        worker.start()
        return True
