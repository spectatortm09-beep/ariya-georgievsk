import html
import logging
import threading

import requests
from django.conf import settings

from core.models import Order

logger = logging.getLogger(__name__)


class TelegramNotifier:
    """Отправка уведомлений о новых заказах в Telegram Bot API."""

    API_URL = 'https://api.telegram.org/bot{token}/sendMessage'

    @classmethod
    def format_order_message(cls, order: Order) -> str:
        cafe_name = html.escape(order.cafe.name)

        if order.order_type == Order.OrderType.TAKEAWAY:
            header_badge = '🛍 <b>НА ВЫНОС</b>'
        else:
            header_badge = f'🍽 <b>СТОЛ №{order.table_number}</b>'

        lines = [
            f'🔔 <b>Новый заказ #{order.display_number}</b>',
            f'📍 {cafe_name}',
            header_badge,
            '',
            '<b>Состав:</b>',
        ]

        for item in order.items:
            name = html.escape(str(item.get('name', '')))
            qty = item.get('quantity', 1)
            price = float(item.get('price', 0))
            line_total = float(item.get('line_total', qty * price))
            lines.append(f'• {name} × {qty} — {line_total:.0f} ₽')
            options_summary = str(item.get('options_summary') or '').strip()
            if options_summary:
                lines.append(f'   <i>{html.escape(options_summary)}</i>')

        lines.append('')
        lines.append(f'💰 <b>Итого: {float(order.total_price):.0f} ₽</b>')
        lines.append(f'💳 Оплата: {html.escape(order.get_payment_method_display())}')

        if order.order_type == Order.OrderType.TAKEAWAY:
            if order.customer_name:
                lines.append(f'👤 Гость: {html.escape(order.customer_name)}')
            if order.customer_phone:
                lines.append(f'📞 Телефон: {html.escape(order.customer_phone)}')

        if order.comment:
            raw_lines = [line.strip() for line in order.comment.splitlines() if line.strip()]
            pickup_line = None
            other_lines = []
            for line in raw_lines:
                if line.lower().startswith('время получения:'):
                    pickup_line = line.split(':', 1)[1].strip()
                else:
                    other_lines.append(line)

            if pickup_line:
                lines.append(f'🕐 Получение: <b>{html.escape(pickup_line)}</b>')
            if other_lines:
                lines.append(f'💬 Комментарий: {html.escape(" ".join(other_lines))}')

        return '\n'.join(lines)

    @classmethod
    def _send_sync(cls, token: str, chat_id: str, text: str, order_id: int) -> None:
        try:
            response = requests.post(
                cls.API_URL.format(token=token),
                json={
                    'chat_id': chat_id,
                    'text': text,
                    'parse_mode': 'HTML',
                    'disable_web_page_preview': True,
                },
                timeout=5,
            )
            if not response.ok:
                logger.warning(
                    'Telegram API error for order #%s: %s %s',
                    order_id,
                    response.status_code,
                    response.text[:300],
                )
        except requests.RequestException as exc:
            logger.warning('Failed to send Telegram message for order #%s: %s', order_id, exc)

    @classmethod
    def _get_credentials(cls, cafe) -> tuple[str, str]:
        token = (getattr(cafe, 'telegram_bot_token', '') or getattr(settings, 'TELEGRAM_BOT_TOKEN', '')).strip()
        chat_id = (getattr(cafe, 'telegram_chat_id', '') or getattr(settings, 'TELEGRAM_DEFAULT_CHAT_ID', '')).strip()
        return token, chat_id

    @classmethod
    def notify_new_order(cls, order: Order) -> bool:
        token, chat_id = cls._get_credentials(order.cafe)

        if not token or not chat_id:
            logger.info(
                'Telegram notification skipped for order #%s (token or chat_id not configured).',
                order.id,
            )
            return False

        message = cls.format_order_message(order)
        worker = threading.Thread(
            target=cls._send_sync,
            args=(token, chat_id, message, order.id),
            daemon=True,
        )
        worker.start()
        return True

    @classmethod
    def notify_waiter_call(cls, waiter_call) -> bool:
        token, chat_id = cls._get_credentials(waiter_call.cafe)

        if not token or not chat_id:
            logger.info(
                'Telegram waiter call skipped for #%s (token or chat_id not configured).',
                waiter_call.id,
            )
            return False

        cafe_name = html.escape(waiter_call.cafe.name)
        lines = [
            f'🛎 <b>Вызов официанта</b>',
            f'📍 {cafe_name}',
            f'🍽 <b>СТОЛ №{waiter_call.table_number}</b>',
        ]
        if waiter_call.note:
            lines.append(f'💬 {html.escape(waiter_call.note)}')

        worker = threading.Thread(
            target=cls._send_sync,
            args=(token, chat_id, '\n'.join(lines), waiter_call.id),
            daemon=True,
        )
        worker.start()
        return True
