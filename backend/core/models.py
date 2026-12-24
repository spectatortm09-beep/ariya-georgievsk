from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models


class Cafe(models.Model):
    class ThemeSlug(models.TextChoices):
        CLASSIC = 'classic', 'Классическая кондитерская (Изумруд / Золото)'
        LOFT = 'loft', 'Кофе, ради которого приходят (Терракота / Чёрный)'

    name = models.CharField('Название', max_length=120)
    address = models.CharField('Адрес', max_length=255)
    concept_subtitle = models.CharField('Подзаголовок концепции', max_length=120)
    theme_slug = models.CharField(
        'Тема оформления',
        max_length=20,
        choices=ThemeSlug.choices,
        default=ThemeSlug.CLASSIC,
    )
    working_hours = models.CharField('График работы', max_length=120, default='08:00 — 22:00')
    phone = models.CharField('Телефон', max_length=40, blank=True)
    map_link = models.URLField('Ссылка на карты', blank=True)
    review_link = models.URLField('Ссылка на отзывы', blank=True)
    wifi_name = models.CharField('Название сети Wi-Fi', max_length=100, blank=True)
    wifi_password = models.CharField('Пароль от Wi-Fi', max_length=100, blank=True)
    tables_count = models.PositiveIntegerField(
        'Количество столов',
        default=8,
        validators=[MinValueValidator(1)],
    )
    telegram_bot_token = models.CharField(
        'Telegram Bot Token',
        max_length=128,
        blank=True,
        help_text='Индивидуальный токен бота для этой точки. Если пусто, используется TELEGRAM_BOT_TOKEN из .env.',
    )
    telegram_chat_id = models.CharField(
        'Telegram Chat ID',
        max_length=64,
        blank=True,
        help_text='ID рабочего чата этой точки. Если пусто, используется TELEGRAM_DEFAULT_CHAT_ID из .env.',
    )

    class Meta:
        verbose_name = 'Кофейня'
        verbose_name_plural = 'Кофейни'
        ordering = ['id']

    def __str__(self) -> str:
        return f'{self.name} ({self.address})'


class Category(models.Model):
    name = models.CharField('Название категории', max_length=100, unique=True)
    order = models.PositiveIntegerField('Порядок сортировки', default=0)

    class Meta:
        verbose_name = 'Категория меню'
        verbose_name_plural = 'Категории меню'
        ordering = ['order', 'id']

    def __str__(self) -> str:
        return self.name


class MenuItem(models.Model):
    cafe = models.ForeignKey(
        Cafe,
        on_delete=models.CASCADE,
        related_name='menu_items',
        null=True,
        blank=True,
        verbose_name='Кофейня',
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name='items',
        verbose_name='Категория',
    )
    name = models.CharField('Название', max_length=140)
    description = models.TextField('Состав / описание', blank=True)
    weight_or_volume = models.CharField('Выход (г/мл)', max_length=50)
    price = models.DecimalField(
        'Цена (₽)',
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    image = models.ImageField('Фото', upload_to='menu/', blank=True, null=True)
    is_active = models.BooleanField('Активно глобально', default=True)

    class Meta:
        verbose_name = 'Позиция меню'
        verbose_name_plural = 'Позиции меню'
        ordering = ['cafe_id', 'category__order', 'id']

    def __str__(self) -> str:
        return f'{self.name} — {self.price:.0f} ₽'


class MenuOptionGroup(models.Model):
    class SelectionType(models.TextChoices):
        SINGLE = 'single', 'Один вариант'
        MULTIPLE = 'multiple', 'Несколько вариантов'

    menu_item = models.ForeignKey(
        MenuItem,
        on_delete=models.CASCADE,
        related_name='option_groups',
        verbose_name='Позиция меню',
    )
    name = models.CharField('Название группы', max_length=80)
    selection_type = models.CharField(
        'Тип выбора',
        max_length=16,
        choices=SelectionType.choices,
        default=SelectionType.SINGLE,
    )
    is_required = models.BooleanField('Обязательный выбор', default=False)
    order = models.PositiveIntegerField('Порядок', default=0)

    class Meta:
        verbose_name = 'Группа опций'
        verbose_name_plural = 'Группы опций'
        ordering = ['order', 'id']

    def __str__(self) -> str:
        return f'{self.menu_item.name} • {self.name}'


class MenuOption(models.Model):
    group = models.ForeignKey(
        MenuOptionGroup,
        on_delete=models.CASCADE,
        related_name='options',
        verbose_name='Группа опций',
    )
    name = models.CharField('Название опции', max_length=80)
    price_delta = models.DecimalField(
        'Доплата (₽)',
        max_digits=10,
        decimal_places=2,
        default=0,
        validators=[MinValueValidator(0)],
    )
    is_default = models.BooleanField('Выбрано по умолчанию', default=False)
    order = models.PositiveIntegerField('Порядок', default=0)

    class Meta:
        verbose_name = 'Опция'
        verbose_name_plural = 'Опции'
        ordering = ['order', 'id']

    def __str__(self) -> str:
        delta = f' (+{self.price_delta:.0f} ₽)' if self.price_delta else ''
        return f'{self.group.name}: {self.name}{delta}'


class CafeStopList(models.Model):
    cafe = models.ForeignKey(
        Cafe,
        on_delete=models.CASCADE,
        related_name='stop_list_entries',
        verbose_name='Кофейня',
    )
    menu_item = models.ForeignKey(
        MenuItem,
        on_delete=models.CASCADE,
        related_name='stop_list_entries',
        verbose_name='Позиция меню',
    )
    is_stopped = models.BooleanField('В стоп-листе (закончилось)', default=True)

    class Meta:
        verbose_name = 'Позиция стоп-листа'
        verbose_name_plural = 'Стоп-лист по точкам'
        constraints = [
            models.UniqueConstraint(
                fields=['cafe', 'menu_item'],
                name='unique_cafe_menu_item_stop_list',
            )
        ]

    def __str__(self) -> str:
        state = 'Закончилось' if self.is_stopped else 'В наличии'
        return f'{self.cafe.name}: {self.menu_item.name} ({state})'


class Order(models.Model):
    class OrderType(models.TextChoices):
        QR_TABLE = 'qr_table', 'Со стола (QR)'
        GUEST_TABLE = 'guest_table', 'За столом (гостевой)'
        TAKEAWAY = 'takeaway', 'На вынос'

    class PaymentMethod(models.TextChoices):
        CARD_WAITER = 'card_waiter', 'Картой при получении'
        CASH = 'cash', 'Наличными'

    class Status(models.TextChoices):
        NEW = 'new', 'Новый'
        IN_PROGRESS = 'in_progress', 'Готовится'
        COMPLETED = 'completed', 'Выполнен'
        CANCELED = 'canceled', 'Отменён'

    cafe = models.ForeignKey(
        Cafe,
        on_delete=models.PROTECT,
        related_name='orders',
        verbose_name='Кофейня',
    )
    cafe_order_number = models.PositiveIntegerField(
        'Номер заказа в точке',
        default=0,
        db_index=True,
    )
    order_type = models.CharField(
        'Тип заказа',
        max_length=20,
        choices=OrderType.choices,
        default=OrderType.QR_TABLE,
    )
    table_number = models.PositiveIntegerField(
        'Номер стола',
        null=True,
        blank=True,
    )
    customer_name = models.CharField('Имя гостя', max_length=120, blank=True)
    customer_phone = models.CharField('Телефон гостя', max_length=40, blank=True)
    items = models.JSONField(
        'Позиции заказа',
        default=list,
        help_text='Список словарей: menu_item_id, name, quantity, price, line_total.',
    )
    total_price = models.DecimalField(
        'Итоговая сумма (₽)',
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    comment = models.TextField('Комментарий гостя', blank=True)
    payment_method = models.CharField(
        'Способ оплаты',
        max_length=20,
        choices=PaymentMethod.choices,
        default=PaymentMethod.CARD_WAITER,
    )
    status = models.CharField(
        'Статус заказа',
        max_length=20,
        choices=Status.choices,
        default=Status.NEW,
    )
    created_at = models.DateTimeField('Создан', auto_now_add=True)
    accepted_at = models.DateTimeField('Принят в работу', null=True, blank=True)
    completed_at = models.DateTimeField('Выполнен в', null=True, blank=True)
    canceled_at = models.DateTimeField('Отменён в', null=True, blank=True)

    @property
    def wait_to_accept_seconds(self) -> int | None:
        if not self.accepted_at:
            return None
        return max(0, int((self.accepted_at - self.created_at).total_seconds()))

    @property
    def cook_duration_seconds(self) -> int | None:
        if not self.completed_at:
            return None
        start = self.accepted_at or self.created_at
        return max(0, int((self.completed_at - start).total_seconds()))

    @property
    def total_duration_seconds(self) -> int | None:
        if not self.completed_at:
            return None
        return max(0, int((self.completed_at - self.created_at).total_seconds()))

    class Meta:
        verbose_name = 'Заказ'
        verbose_name_plural = 'Заказы'
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['cafe', 'cafe_order_number'],
                name='unique_order_number_per_cafe',
            )
        ]

    @property
    def display_number(self) -> str:
        num = self.cafe_order_number or self.id
        return f'{self.cafe_id}/{num}'

    def save(self, *args, **kwargs):
        if self._state.adding and not self.cafe_order_number and self.cafe_id:
            from django.db.models import Max
            last = (
                Order.objects.filter(cafe_id=self.cafe_id).aggregate(m=Max('cafe_order_number'))['m']
                or 0
            )
            self.cafe_order_number = last + 1
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        target = f'Стол №{self.table_number}' if self.table_number else 'На вынос'
        return f'Заказ #{self.display_number} • {self.cafe.name} • {target}'


class OrderPushSubscription(models.Model):
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='push_subscriptions',
        verbose_name='Заказ',
    )
    endpoint = models.TextField('Endpoint')
    p256dh = models.CharField('Ключ p256dh', max_length=255)
    auth = models.CharField('Ключ auth', max_length=255)
    created_at = models.DateTimeField('Создана', auto_now_add=True)

    class Meta:
        verbose_name = 'Push-подписка на заказ'
        verbose_name_plural = 'Push-подписки на заказы'
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['order', 'endpoint'],
                name='unique_order_push_endpoint',
            )
        ]

    def __str__(self) -> str:
        return f'Push для заказа #{self.order.display_number}'


class WaiterCall(models.Model):
    cafe = models.ForeignKey(
        Cafe,
        on_delete=models.CASCADE,
        related_name='waiter_calls',
        verbose_name='Кофейня',
    )
    table_number = models.PositiveIntegerField('Номер стола')
    note = models.CharField('Комментарий', max_length=200, blank=True)
    is_resolved = models.BooleanField('Выполнен', default=False)
    created_at = models.DateTimeField('Время вызова', auto_now_add=True)
    resolved_at = models.DateTimeField('Закрыт в', null=True, blank=True)

    @property
    def response_seconds(self) -> int | None:
        if not self.resolved_at:
            return None
        return max(0, int((self.resolved_at - self.created_at).total_seconds()))

    class Meta:
        verbose_name = 'Вызов официанта'
        verbose_name_plural = 'Вызовы официанта'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.cafe.name} • Стол №{self.table_number}'


class StaffProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='staff_profile',
        verbose_name='Пользователь',
    )
    cafe = models.ForeignKey(
        Cafe,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='staff_profiles',
        verbose_name='Закреплённая кофейня',
        help_text='Если не выбрано — доступ ко всем точкам (для владельца/администратора).',
    )

    class Meta:
        verbose_name = 'Профиль сотрудника'
        verbose_name_plural = 'Профили сотрудников'

    def __str__(self) -> str:
        target = self.cafe.name if self.cafe else 'Все точки'
        return f'{self.user.username} → {target}'
