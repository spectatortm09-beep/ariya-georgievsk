from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Cafe, CafeStopList, Category, MenuItem, Order


class AriyaApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.cafe_classic = Cafe.objects.create(
            name='Ария • Пушкина, 68',
            address='г. Георгиевск, ул. Пушкина, 68',
            concept_subtitle='Классическая кондитерская',
            theme_slug=Cafe.ThemeSlug.CLASSIC,
            tables_count=8,
        )
        self.cafe_loft = Cafe.objects.create(
            name='Ария • Калинина, 105/1',
            address='г. Георгиевск, ул. Калинина, 105/1',
            concept_subtitle='Кофе, ради которого приходят',
            theme_slug=Cafe.ThemeSlug.LOFT,
            tables_count=12,
        )
        self.category = Category.objects.create(name='Десерты', order=1)
        self.medovik = MenuItem.objects.create(
            cafe=self.cafe_classic,
            category=self.category,
            name='Медовик',
            description='Классический медовик',
            weight_or_volume='140 г',
            price=Decimal('290.00'),
        )
        self.prague = MenuItem.objects.create(
            cafe=self.cafe_classic,
            category=self.category,
            name='Прага',
            description='Шоколадный торт',
            weight_or_volume='145 г',
            price=Decimal('310.00'),
        )
        self.medovik_loft = MenuItem.objects.create(
            cafe=self.cafe_loft,
            category=self.category,
            name='Медовик',
            description='Классический медовик',
            weight_or_volume='140 г',
            price=Decimal('290.00'),
        )
        self.prague_loft = MenuItem.objects.create(
            cafe=self.cafe_loft,
            category=self.category,
            name='Прага',
            description='Шоколадный торт',
            weight_or_volume='145 г',
            price=Decimal('310.00'),
        )
        CafeStopList.objects.create(
            cafe=self.cafe_classic,
            menu_item=self.prague,
            is_stopped=True,
        )
        user_model = get_user_model()
        self.staff_user = user_model.objects.create_user(
            username='barista',
            password='secret-password',
            is_staff=True,
        )

    def test_cafes_and_menu_stop_list(self):
        cafes_res = self.client.get('/api/cafes/')
        self.assertEqual(cafes_res.status_code, 200)
        self.assertEqual(len(cafes_res.data), 2)

        menu_classic = self.client.get(f'/api/menu/?cafe={self.cafe_classic.id}')
        self.assertEqual(menu_classic.status_code, 200)
        items_c = menu_classic.data['items']
        self.assertFalse(items_c[0]['is_stopped'])
        self.assertEqual(items_c[0]['name'], 'Медовик')
        self.assertTrue(items_c[-1]['is_stopped'])
        self.assertEqual(items_c[-1]['name'], 'Прага')

        menu_loft = self.client.get(f'/api/menu/?cafe={self.cafe_loft.id}')
        self.assertEqual(menu_loft.status_code, 200)
        self.assertTrue(all(not item['is_stopped'] for item in menu_loft.data['items']))

    def test_order_validations_and_server_price_calculation(self):
        # Заказ со стола в стоп-листе должен отклоняться
        bad_stop = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_classic.id,
                'order_type': 'qr_table',
                'table_number': 4,
                'items': [{'menu_item_id': self.prague.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(bad_stop.status_code, 400)

        # Номер стола больше tables_count
        bad_table = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_classic.id,
                'order_type': 'guest_table',
                'table_number': 99,
                'items': [{'menu_item_id': self.medovik.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(bad_table.status_code, 400)

        # Заказ на вынос без имени и телефона
        bad_takeaway = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_loft.id,
                'order_type': 'takeaway',
                'items': [{'menu_item_id': self.medovik.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(bad_takeaway.status_code, 400)
        self.assertIn('customer_name', bad_takeaway.data)
        self.assertIn('customer_phone', bad_takeaway.data)

        # Валидный QR-заказ (проверяем пересчёт суммы сервером)
        good_qr = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_classic.id,
                'order_type': 'qr_table',
                'table_number': 4,
                'payment_method': 'cash',
                'comment': 'Без корицы',
                'items': [
                    {'menu_item_id': self.medovik.id, 'quantity': 2},
                    {'menu_item_id': self.medovik.id, 'quantity': 1},
                ],
            },
            format='json',
        )
        self.assertEqual(good_qr.status_code, 201)
        self.assertEqual(float(good_qr.data['total_price']), 870.0)
        self.assertEqual(good_qr.data['items'][0]['quantity'], 3)
        self.assertNotIn('customer_phone', good_qr.data)

        # Валидный заказ на вынос (позиция принадлежит cafe_loft)
        good_takeaway = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_loft.id,
                'order_type': 'takeaway',
                'customer_name': 'Анна',
                'customer_phone': '+79281112233',
                'payment_method': 'card_waiter',
                'items': [{'menu_item_id': self.prague_loft.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(good_takeaway.status_code, 201)
        self.assertIsNone(good_takeaway.data['table_number'])

    def test_staff_auth_and_order_status_flow(self):
        order = Order.objects.create(
            cafe=self.cafe_classic,
            order_type=Order.OrderType.TAKEAWAY,
            customer_name='Ольга',
            customer_phone='+79280001122',
            items=[{'menu_item_id': self.medovik.id, 'name': 'Медовик', 'quantity': 1, 'price': 290.0, 'line_total': 290.0}],
            total_price=Decimal('290.00'),
        )

        # Без авторизации доступ закрыт
        unauth = self.client.get('/api/staff/orders/')
        self.assertEqual(unauth.status_code, 401)

        login_res = self.client.post(
            '/api/staff/login/',
            {'username': 'barista', 'password': 'secret-password'},
            format='json',
        )
        self.assertEqual(login_res.status_code, 200)
        token = login_res.data['token']
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token}')

        list_res = self.client.get(f'/api/staff/orders/?cafe={self.cafe_classic.id}')
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(len(list_res.data), 1)
        self.assertEqual(list_res.data[0]['customer_phone'], '+79280001122')

        patch_res = self.client.patch(
            f'/api/staff/orders/{order.id}/status/',
            {'status': 'in_progress'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.data['status'], 'in_progress')

        logout_res = self.client.post('/api/staff/logout/')
        self.assertEqual(logout_res.status_code, 200)

        after_logout = self.client.get('/api/staff/orders/')
        self.assertEqual(after_logout.status_code, 401)

    def test_seed_data_is_idempotent(self):
        call_command('seed_data')
        cafes_count_first = Cafe.objects.count()
        items_count_first = MenuItem.objects.count()
        call_command('seed_data')
        self.assertEqual(Cafe.objects.count(), cafes_count_first)
        self.assertEqual(MenuItem.objects.count(), items_count_first)

    def test_staff_cafe_isolation(self):
        from .models import StaffProfile

        order_classic = Order.objects.create(
            cafe=self.cafe_classic,
            order_type=Order.OrderType.QR_TABLE,
            table_number=1,
            items=[],
            total_price=Decimal('100.00'),
        )
        order_loft = Order.objects.create(
            cafe=self.cafe_loft,
            order_type=Order.OrderType.QR_TABLE,
            table_number=2,
            items=[],
            total_price=Decimal('200.00'),
        )

        user_model = get_user_model()
        u1 = user_model.objects.create_user(username='u1', password='p1', is_staff=True)
        StaffProfile.objects.create(user=u1, cafe=self.cafe_classic)

        login_res = self.client.post('/api/staff/login/', {'username': 'u1', 'password': 'p1'}, format='json')
        self.assertEqual(login_res.status_code, 200)
        self.assertEqual(login_res.data['user']['assigned_cafe']['id'], self.cafe_classic.id)

        self.client.credentials(HTTP_AUTHORIZATION=f"Token {login_res.data['token']}")
        # Даже если передать ?cafe=<loft>, бэк вернёт только classic
        list_res = self.client.get(f'/api/staff/orders/?cafe={self.cafe_loft.id}')
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual([o['id'] for o in list_res.data], [order_classic.id])

        # Попытка сменить статус чужого заказа -> 403
        forbidden_patch = self.client.patch(
            f'/api/staff/orders/{order_loft.id}/status/',
            {'status': 'in_progress'},
            format='json',
        )
        self.assertEqual(forbidden_patch.status_code, 403)

        # Попытка изменить чужую позицию меню -> 403
        forbidden_item = self.client.patch(
            f'/api/manage/items/{self.prague_loft.id}/',
            {'price': 999},
            format='json',
        )
        self.assertEqual(forbidden_item.status_code, 403)

    def test_order_with_menu_options_price_calculation(self):
        from .models import MenuOption, MenuOptionGroup

        coffee_cat = Category.objects.create(name='Кофе', order=2)
        cappuccino = MenuItem.objects.create(
            cafe=self.cafe_classic,
            category=coffee_cat,
            name='Капучино',
            weight_or_volume='250 мл',
            price=Decimal('210.00'),
        )
        vol_group = MenuOptionGroup.objects.create(
            menu_item=cappuccino,
            name='Объём',
            selection_type=MenuOptionGroup.SelectionType.SINGLE,
            is_required=True,
        )
        MenuOption.objects.create(group=vol_group, name='250 мл', price_delta=Decimal('0.00'), is_default=True)
        opt_350 = MenuOption.objects.create(group=vol_group, name='350 мл', price_delta=Decimal('50.00'))

        syrup_group = MenuOptionGroup.objects.create(
            menu_item=cappuccino,
            name='Сироп',
            selection_type=MenuOptionGroup.SelectionType.SINGLE,
            is_required=False,
        )
        opt_caramel = MenuOption.objects.create(group=syrup_group, name='Карамель', price_delta=Decimal('40.00'))

        # Без обязательной опции объёма -> 400
        missing_req = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_classic.id,
                'order_type': 'qr_table',
                'table_number': 2,
                'items': [{'menu_item_id': cappuccino.id, 'quantity': 1, 'selected_option_ids': [opt_caramel.id]}],
            },
            format='json',
        )
        self.assertEqual(missing_req.status_code, 400)

        # С опциями: 210 + 50 + 40 = 300 * 2 = 600
        ok_res = self.client.post(
            '/api/orders/',
            {
                'cafe_id': self.cafe_classic.id,
                'order_type': 'qr_table',
                'table_number': 2,
                'items': [
                    {
                        'menu_item_id': cappuccino.id,
                        'quantity': 2,
                        'selected_option_ids': [opt_350.id, opt_caramel.id],
                    }
                ],
            },
            format='json',
        )
        self.assertEqual(ok_res.status_code, 201)
        self.assertEqual(float(ok_res.data['total_price']), 600.0)
        self.assertEqual(ok_res.data['items'][0]['options_summary'], '350 мл, Карамель')

    def test_excel_export_and_import_roundtrip(self):
        from .services.excel_menu import export_cafe_menu_to_xlsx, import_cafe_menu_from_xlsx

        stream = export_cafe_menu_to_xlsx(self.cafe_classic)
        stats = import_cafe_menu_from_xlsx(self.cafe_classic, stream)
        self.assertEqual(stats['created_items'], 0)
        self.assertEqual(stats['updated_items'], 2)
        self.assertEqual(stats['warnings'], [])

    def test_web_push_subscription_endpoint(self):
        order = Order.objects.create(
            cafe=self.cafe_classic,
            order_type=Order.OrderType.QR_TABLE,
            table_number=1,
            items=[],
            total_price=Decimal('210.00'),
        )
        key_res = self.client.get('/api/push/vapid-public-key/')
        self.assertIn(key_res.status_code, (200, 503))

        bad_res = self.client.post(f'/api/orders/{order.id}/subscribe-push/', {'endpoint': ''}, format='json')
        self.assertEqual(bad_res.status_code, 400)

        ok_res = self.client.post(
            f'/api/orders/{order.id}/subscribe-push/',
            {
                'endpoint': 'https://fcm.googleapis.com/fcm/send/test-sub-1',
                'keys': {'p256dh': 'test_p256dh', 'auth': 'test_auth'},
            },
            format='json',
        )
        self.assertEqual(ok_res.status_code, 201)
        self.assertEqual(order.push_subscriptions.count(), 1)

        # Повторная подписка с тем же endpoint обновляет, не плодит дубли
        ok_res_2 = self.client.post(
            f'/api/orders/{order.id}/subscribe-push/',
            {
                'endpoint': 'https://fcm.googleapis.com/fcm/send/test-sub-1',
                'keys': {'p256dh': 'updated_p256dh', 'auth': 'updated_auth'},
            },
            format='json',
        )
        self.assertEqual(ok_res_2.status_code, 200)
        self.assertEqual(order.push_subscriptions.count(), 1)
