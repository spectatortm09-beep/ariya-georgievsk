from decimal import Decimal

from rest_framework import serializers

from .models import Cafe, Category, MenuItem, MenuOption, MenuOptionGroup, Order, WaiterCall


class CafeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Cafe
        fields = (
            'id',
            'name',
            'address',
            'concept_subtitle',
            'theme_slug',
            'working_days',
            'working_hours',
            'phone',
            'map_link',
            'review_link',
            'wifi_name',
            'wifi_password',
            'tables_count',
        )


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ('id', 'name', 'order')


class MenuOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MenuOption
        fields = ('id', 'name', 'price_delta', 'is_default', 'order')


class MenuOptionGroupSerializer(serializers.ModelSerializer):
    options = MenuOptionSerializer(many=True, read_only=True)

    class Meta:
        model = MenuOptionGroup
        fields = ('id', 'name', 'selection_type', 'is_required', 'order', 'options')


class MenuItemSerializer(serializers.ModelSerializer):
    cafe_id = serializers.IntegerField(read_only=True)
    category_id = serializers.IntegerField(read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    image_url = serializers.SerializerMethodField()
    is_stopped = serializers.SerializerMethodField()
    option_groups = MenuOptionGroupSerializer(many=True, read_only=True)

    class Meta:
        model = MenuItem
        fields = (
            'id',
            'cafe_id',
            'category_id',
            'category_name',
            'name',
            'description',
            'weight_or_volume',
            'price',
            'image_url',
            'is_active',
            'is_stopped',
            'option_groups',
        )

    def get_image_url(self, obj: MenuItem) -> str | None:
        if not obj.image:
            return None
        request = self.context.get('request')
        url = obj.image.url
        return request.build_absolute_uri(url) if request else url

    def get_is_stopped(self, obj: MenuItem) -> bool:
        stopped_ids: set[int] = self.context.get('stopped_item_ids', set())
        return obj.id in stopped_ids


class OrderItemInputSerializer(serializers.Serializer):
    menu_item_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=50)
    selected_option_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )


class OrderCreateSerializer(serializers.Serializer):
    cafe_id = serializers.PrimaryKeyRelatedField(
        queryset=Cafe.objects.all(),
        source='cafe',
    )
    order_type = serializers.ChoiceField(choices=Order.OrderType.choices)
    table_number = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    customer_name = serializers.CharField(required=False, allow_blank=True, max_length=120)
    customer_phone = serializers.CharField(required=False, allow_blank=True, max_length=40)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=600)
    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices,
        default=Order.PaymentMethod.CARD_WAITER,
    )
    items = OrderItemInputSerializer(many=True, allow_empty=False)

    def validate(self, attrs: dict) -> dict:
        cafe: Cafe = attrs['cafe']
        order_type = attrs['order_type']
        table_number = attrs.get('table_number')
        customer_name = (attrs.get('customer_name') or '').strip()
        customer_phone = (attrs.get('customer_phone') or '').strip()

        if order_type in (Order.OrderType.QR_TABLE, Order.OrderType.GUEST_TABLE):
            if table_number is None:
                raise serializers.ValidationError({'table_number': 'Укажите номер стола.'})
            if table_number < 1 or table_number > cafe.tables_count:
                raise serializers.ValidationError(
                    {'table_number': f'Номер стола должен быть от 1 до {cafe.tables_count}.'}
                )
        elif order_type == Order.OrderType.TAKEAWAY:
            attrs['table_number'] = None
            errors = {}
            if not customer_name:
                errors['customer_name'] = 'Укажите ваше имя для заказа на вынос.'
            if not customer_phone:
                errors['customer_phone'] = 'Укажите номер телефона для подтверждения заказа.'
            if errors:
                raise serializers.ValidationError(errors)

        attrs['customer_name'] = customer_name
        attrs['customer_phone'] = customer_phone
        attrs['comment'] = (attrs.get('comment') or '').strip()

        # Агрегируем позиции по (menu_item_id, отсортированные опции) и пересчитываем цены на сервере
        requested_item_ids = {entry['menu_item_id'] for entry in attrs['items']}
        menu_items = (
            MenuItem.objects.filter(id__in=requested_item_ids, is_active=True, cafe=cafe)
            .prefetch_related('option_groups__options')
        )
        items_by_id = {item.id: item for item in menu_items}

        missing = [item_id for item_id in requested_item_ids if item_id not in items_by_id]
        if missing:
            raise serializers.ValidationError(
                {'items': 'Некоторые позиции недоступны или были удалены из меню.'}
            )

        stopped_names = list(
            cafe.stop_list_entries.filter(
                menu_item_id__in=requested_item_ids,
                is_stopped=True,
            ).values_list('menu_item__name', flat=True)
        )
        if stopped_names:
            raise serializers.ValidationError(
                {'items': f'Эти позиции закончились в выбранной точке: {", ".join(stopped_names)}.'}
            )

        aggregated: dict[tuple[int, tuple[int, ...]], dict] = {}
        for entry in attrs['items']:
            item_id = entry['menu_item_id']
            qty = entry['quantity']
            menu_item = items_by_id[item_id]

            # Собираем допустимые опции именно этой позиции
            valid_options: dict[int, tuple[MenuOptionGroup, MenuOption]] = {}
            for group in menu_item.option_groups.all():
                for option in group.options.all():
                    valid_options[option.id] = (group, option)

            raw_opt_ids = sorted(set(entry.get('selected_option_ids') or []))
            chosen_by_group: dict[int, list[MenuOption]] = {}
            for opt_id in raw_opt_ids:
                if opt_id not in valid_options:
                    raise serializers.ValidationError(
                        {'items': f'Некорректная опция для позиции «{menu_item.name}».'}
                    )
                group, option = valid_options[opt_id]
                chosen_by_group.setdefault(group.id, []).append(option)

            for group in menu_item.option_groups.all():
                picked = chosen_by_group.get(group.id, [])
                if group.is_required and len(picked) == 0:
                    raise serializers.ValidationError(
                        {'items': f'Выберите «{group.name}» для «{menu_item.name}».'}
                    )
                if group.selection_type == MenuOptionGroup.SelectionType.SINGLE and len(picked) > 1:
                    raise serializers.ValidationError(
                        {'items': f'В группе «{group.name}» можно выбрать только один вариант.'}
                    )

            opt_key = tuple(raw_opt_ids)
            combo_key = (item_id, opt_key)
            if combo_key in aggregated:
                aggregated[combo_key]['quantity'] += qty
            else:
                selected_options_snapshot = []
                extra_price = Decimal('0.00')
                for group in menu_item.option_groups.all():
                    for option in chosen_by_group.get(group.id, []):
                        extra_price += option.price_delta
                        selected_options_snapshot.append(
                            {
                                'id': option.id,
                                'group_name': group.name,
                                'name': option.name,
                                'price_delta': float(option.price_delta),
                            }
                        )
                unit_price = menu_item.price + extra_price
                aggregated[combo_key] = {
                    'menu_item_id': menu_item.id,
                    'name': menu_item.name,
                    'quantity': qty,
                    'price': float(unit_price),
                    'unit_price_decimal': unit_price,
                    'options': selected_options_snapshot,
                    'options_summary': ', '.join(opt['name'] for opt in selected_options_snapshot),
                }

        snapshot_items = []
        total_price = Decimal('0.00')
        for data in aggregated.values():
            qty = data['quantity']
            unit_price_dec = data.pop('unit_price_decimal')
            line_total = unit_price_dec * qty
            total_price += line_total
            data['line_total'] = float(line_total)
            snapshot_items.append(data)

        attrs['resolved_items'] = snapshot_items
        attrs['total_price'] = total_price
        return attrs

    def create(self, validated_data: dict) -> Order:
        return Order.objects.create(
            cafe=validated_data['cafe'],
            order_type=validated_data['order_type'],
            table_number=validated_data.get('table_number'),
            customer_name=validated_data.get('customer_name', ''),
            customer_phone=validated_data.get('customer_phone', ''),
            items=validated_data['resolved_items'],
            total_price=validated_data['total_price'],
            comment=validated_data.get('comment', ''),
            payment_method=validated_data['payment_method'],
            status=Order.Status.NEW,
        )


class PublicOrderSerializer(serializers.ModelSerializer):
    cafe_id = serializers.IntegerField(source='cafe.id', read_only=True)
    cafe_name = serializers.CharField(source='cafe.name', read_only=True)
    cafe_address = serializers.CharField(source='cafe.address', read_only=True)
    cafe_theme = serializers.CharField(source='cafe.theme_slug', read_only=True)
    display_number = serializers.CharField(read_only=True)
    order_type_display = serializers.CharField(source='get_order_type_display', read_only=True)
    payment_method_display = serializers.CharField(source='get_payment_method_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = Order
        fields = (
            'id',
            'cafe_order_number',
            'display_number',
            'cafe_id',
            'cafe_name',
            'cafe_address',
            'cafe_theme',
            'order_type',
            'order_type_display',
            'table_number',
            'items',
            'total_price',
            'comment',
            'payment_method',
            'payment_method_display',
            'status',
            'status_display',
            'created_at',
        )


class StaffOrderSerializer(PublicOrderSerializer):
    wait_to_accept_seconds = serializers.IntegerField(read_only=True)
    cook_duration_seconds = serializers.IntegerField(read_only=True)
    total_duration_seconds = serializers.IntegerField(read_only=True)

    class Meta(PublicOrderSerializer.Meta):
        fields = PublicOrderSerializer.Meta.fields + (
            'customer_name',
            'customer_phone',
            'accepted_at',
            'completed_at',
            'canceled_at',
            'wait_to_accept_seconds',
            'cook_duration_seconds',
            'total_duration_seconds',
        )


class OrderStatusUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = ('status',)


class WaiterCallCreateSerializer(serializers.Serializer):
    cafe_id = serializers.PrimaryKeyRelatedField(
        queryset=Cafe.objects.all(),
        source='cafe',
    )
    table_number = serializers.IntegerField(min_value=1)
    note = serializers.CharField(required=False, allow_blank=True, max_length=200)

    def validate(self, attrs: dict) -> dict:
        cafe: Cafe = attrs['cafe']
        table_number = attrs['table_number']
        if table_number > cafe.tables_count:
            raise serializers.ValidationError(
                {'table_number': f'Номер стола должен быть от 1 до {cafe.tables_count}.'}
            )
        attrs['note'] = (attrs.get('note') or '').strip()
        return attrs

    def create(self, validated_data: dict) -> WaiterCall:
        return WaiterCall.objects.create(
            cafe=validated_data['cafe'],
            table_number=validated_data['table_number'],
            note=validated_data.get('note', ''),
        )


class ManageCafeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Cafe
        fields = (
            'id',
            'name',
            'address',
            'concept_subtitle',
            'theme_slug',
            'working_days',
            'working_hours',
            'phone',
            'map_link',
            'review_link',
            'wifi_name',
            'wifi_password',
            'tables_count',
            'telegram_bot_token',
            'telegram_chat_id',
        )


class ManageMenuItemSerializer(serializers.ModelSerializer):
    cafe_name = serializers.CharField(source='cafe.name', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    image_url = serializers.SerializerMethodField()
    stopped_cafe_ids = serializers.SerializerMethodField()
    option_groups = MenuOptionGroupSerializer(many=True, read_only=True)

    class Meta:
        model = MenuItem
        fields = (
            'id',
            'cafe',
            'cafe_name',
            'category',
            'category_name',
            'name',
            'description',
            'weight_or_volume',
            'price',
            'image',
            'image_url',
            'is_active',
            'stopped_cafe_ids',
            'option_groups',
        )
        extra_kwargs = {
            'image': {'required': False, 'allow_null': True, 'write_only': True},
        }

    def get_image_url(self, obj: MenuItem) -> str | None:
        if not obj.image:
            return None
        request = self.context.get('request')
        url = obj.image.url
        return request.build_absolute_uri(url) if request else url

    def get_stopped_cafe_ids(self, obj: MenuItem) -> list[int]:
        stopped_map: dict[int, list[int]] | None = self.context.get('stopped_map')
        if stopped_map is not None:
            return stopped_map.get(obj.id, [])
        return list(
            obj.stop_list_entries.filter(is_stopped=True).values_list('cafe_id', flat=True)
        )
