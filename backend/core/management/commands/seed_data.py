import re
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from core.models import (
    Cafe,
    CafeStopList,
    Category,
    MenuItem,
    MenuOption,
    MenuOptionGroup,
    StaffProfile,
)
from core.services.media_utils import generate_menu_placeholder


def _slugify_filename(name: str) -> str:
    cleaned = re.sub(r'[^a-zA-Z0-9а-яА-ЯёЁ]+', '_', name.lower()).strip('_')
    return cleaned or 'item'


class Command(BaseCommand):
    help = 'Идемпотентно наполняет БД тестовыми данными для кофеен «Ария — Мастерская сладостей».'

    def add_arguments(self, parser):
        parser.add_argument(
            '--reset-menu',
            action='store_true',
            help='Очистить текущие позиции/опции/стоп-листы и создать чистое меню заново (кофейни, боты, пользователи и заказы сохраняются).',
        )

    def handle(self, *args, **options):
        reset_menu = bool(options.get('reset_menu'))
        user_model = get_user_model()
        admin_user, created = user_model.objects.get_or_create(
            username='admin',
            defaults={
                'email': 'admin@ariya.local',
                'is_staff': True,
                'is_superuser': True,
            },
        )
        if created:
            admin_user.set_password('admin')
            admin_user.save()
            self.stdout.write(self.style.SUCCESS('Создан суперпользователь: admin / admin'))
        else:
            if not admin_user.is_staff or not admin_user.is_superuser:
                admin_user.is_staff = True
                admin_user.is_superuser = True
                admin_user.save(update_fields=['is_staff', 'is_superuser'])
            self.stdout.write('Суперпользователь admin уже существует.')

        cafes_data = [
            {
                'name': 'Ария • Пушкина, 68',
                'address': 'г. Георгиевск, ул. Пушкина, 68',
                'concept_subtitle': 'Классическая кондитерская',
                'theme_slug': Cafe.ThemeSlug.CLASSIC,
                'working_hours': '08:00 — 22:00',
                'phone': '+7 (928) 340-68-68',
                'map_link': 'https://yandex.ru/maps/?text=Георгиевск,+улица+Пушкина,+68',
                'review_link': 'https://yandex.ru/maps/?text=Георгиевск,+улица+Пушкина,+68',
                'wifi_name': 'Ariya_Pushkina',
                'wifi_password': 'ariya2026',
                'tables_count': 8,
            },
            {
                'name': 'Ария • Калинина, 105/1',
                'address': 'г. Георгиевск, ул. Калинина, 105/1',
                'concept_subtitle': 'Кофе, ради которого приходят',
                'theme_slug': Cafe.ThemeSlug.LOFT,
                'working_hours': '08:30 — 23:00',
                'phone': '+7 (928) 340-10-51',
                'map_link': 'https://yandex.ru/maps/?text=Георгиевск,+улица+Калинина,+105/1',
                'review_link': 'https://yandex.ru/maps/?text=Георгиевск,+улица+Калинина,+105/1',
                'wifi_name': 'Ariya_Kalinina',
                'wifi_password': 'ariya2026',
                'tables_count': 12,
            },
        ]

        cafes: list[Cafe] = []
        for data in cafes_data:
            cafe, _ = Cafe.objects.update_or_create(
                address=data['address'],
                defaults=data,
            )
            cafes.append(cafe)
        self.stdout.write(self.style.SUCCESS(f'Кофеен готово: {len(cafes)}'))

        # Аккаунты персонала с привязкой к конкретным точкам
        for idx, (username, password, cafe) in enumerate(
            [
                ('admin1', 'admin1', cafes[0]),
                ('admin2', 'admin2', cafes[1]),
            ],
            start=1,
        ):
            staff_user, staff_created = user_model.objects.get_or_create(
                username=username,
                defaults={
                    'email': f'{username}@ariya.local',
                    'is_staff': True,
                    'is_superuser': False,
                },
            )
            if staff_created:
                staff_user.set_password(password)
                staff_user.save()
            elif not staff_user.is_staff:
                staff_user.is_staff = True
                staff_user.save(update_fields=['is_staff'])

            StaffProfile.objects.update_or_create(
                user=staff_user,
                defaults={'cafe': cafe},
            )
            self.stdout.write(
                self.style.SUCCESS(f'Аккаунт персонала готов: {username} / {password} → {cafe.name}')
            )

        categories_data = [
            ('Кофе', 1),
            ('Авторские напитки', 2),
            ('Десерты', 3),
            ('Завтраки и бистро', 4),
        ]
        categories: dict[str, Category] = {}
        for name, order in categories_data:
            cat, _ = Category.objects.update_or_create(name=name, defaults={'order': order})
            categories[name] = cat

        menu_data = [
            # Кофе
            {
                'category': 'Кофе',
                'name': 'Эспрессо',
                'description': 'Плотный шот 100% арабики с яркой бархатной крема и нотами тёмного шоколада.',
                'weight_or_volume': '30 мл',
                'price': Decimal('140.00'),
                'file_key': 'espresso',
            },
            {
                'category': 'Кофе',
                'name': 'Американо',
                'description': 'Сбалансированный чёрный кофе на основе двойного эспрессо и горячей воды.',
                'weight_or_volume': '250 мл',
                'price': Decimal('170.00'),
                'file_key': 'americano',
            },
            {
                'category': 'Кофе',
                'name': 'Капучино',
                'description': 'Двойной эспрессо на 100% арабике и бархатная молочная пенка классической температуры.',
                'weight_or_volume': '250 мл',
                'price': Decimal('210.00'),
                'file_key': 'cappuccino',
            },
            {
                'category': 'Кофе',
                'name': 'Латте',
                'description': 'Мягкий кофейно-молочный напиток с нежной сливочной текстурой.',
                'weight_or_volume': '300 мл',
                'price': Decimal('230.00'),
                'file_key': 'latte',
            },
            {
                'category': 'Кофе',
                'name': 'Флэт уайт',
                'description': 'Насыщенный баланс двойного ристретто и тонкого слоя глянцевого микропеного молока.',
                'weight_or_volume': '200 мл',
                'price': Decimal('240.00'),
                'file_key': 'flat_white',
            },
            {
                'category': 'Кофе',
                'name': 'Раф классический',
                'description': 'Воздушный сливочный кофе, взбитый с ванильным сахаром и эспрессо.',
                'weight_or_volume': '300 мл',
                'price': Decimal('270.00'),
                'file_key': 'raf_classic',
            },
            # Авторские напитки
            {
                'category': 'Авторские напитки',
                'name': 'Раф солёная карамель',
                'description': 'Сливочный кофейный напиток с домашней солёной карамелью и натуральной ванилью.',
                'weight_or_volume': '300 мл',
                'price': Decimal('290.00'),
                'file_key': 'raf_caramel',
            },
            {
                'category': 'Авторские напитки',
                'name': 'Лимонад Манго-Маракуйя',
                'description': 'Освежающий авторский лимонад с пюре спелого манго, маракуйей, мятой и колотым льдом.',
                'weight_or_volume': '400 мл',
                'price': Decimal('260.00'),
                'file_key': 'lemonade_mango',
            },
            {
                'category': 'Авторские напитки',
                'name': 'Лимонад Цитрус-Базилик',
                'description': 'Яркий микс лайма, грейпфрута и свежего зелёного базилика на газированной воде.',
                'weight_or_volume': '400 мл',
                'price': Decimal('250.00'),
                'file_key': 'lemonade_citrus',
            },
            {
                'category': 'Авторские напитки',
                'name': 'Облепиховый чай',
                'description': 'Согревающий настой из протёртой облепихи, апельсина, пряного имбиря и цветочного мёда.',
                'weight_or_volume': '450 мл',
                'price': Decimal('260.00'),
                'file_key': 'sea_buckthorn_tea',
            },
            # Десерты
            {
                'category': 'Десерты',
                'name': 'Медовик',
                'description': 'Тонкие ароматные коржи на горном мёде с нежным сметанно-сливочным кремом.',
                'weight_or_volume': '140 г',
                'price': Decimal('290.00'),
                'file_key': 'medovik',
            },
            {
                'category': 'Десерты',
                'name': 'Красный бархат',
                'description': 'Влажный бархатистый бисквит с лёгким оттенком какао и воздушным крем-чизом.',
                'weight_or_volume': '150 г',
                'price': Decimal('320.00'),
                'file_key': 'red_velvet',
            },
            {
                'category': 'Десерты',
                'name': 'Прага',
                'description': 'Классический шоколадный торт с пражским кремом, абрикосовым конфитюром и зеркальной глазурью.',
                'weight_or_volume': '145 г',
                'price': Decimal('310.00'),
                'file_key': 'prague_cake',
            },
            {
                'category': 'Десерты',
                'name': 'Наполеон',
                'description': 'Хрустящее слоёное тесто и нежнейший классический заварной крем на сливках.',
                'weight_or_volume': '150 г',
                'price': Decimal('280.00'),
                'file_key': 'napoleon',
            },
            {
                'category': 'Десерты',
                'name': 'Чизкейк Сан-Себастьян',
                'description': 'Нежнейший обожжённый баскский чизкейк с карамелизированной корочкой и кремовой серединой.',
                'weight_or_volume': '160 г',
                'price': Decimal('360.00'),
                'file_key': 'cheesecake',
            },
            {
                'category': 'Десерты',
                'name': 'Эклеры ассорти (3 шт)',
                'description': 'Три заварных эклера с ванильным, шоколадным и фисташковым кремом.',
                'weight_or_volume': '180 г',
                'price': Decimal('340.00'),
                'file_key': 'eclairs',
            },
            # Завтраки и бистро
            {
                'category': 'Завтраки и бистро',
                'name': 'Круассан с лососем',
                'description': 'Свежевыпеченный слоёный круассан, слабосолёный лосось, творожный сыр, огурец и рукола.',
                'weight_or_volume': '210 г',
                'price': Decimal('420.00'),
                'file_key': 'croissant_salmon',
            },
            {
                'category': 'Завтраки и бистро',
                'name': 'Сырники со сметаной',
                'description': 'Румяные домашние сырники из фермерского творога с ванилью и фермерской сметаной.',
                'weight_or_volume': '220 г',
                'price': Decimal('350.00'),
                'file_key': 'syrniki',
            },
            {
                'category': 'Завтраки и бистро',
                'name': 'Паста Карбонара',
                'description': 'Спагетти al dente с хрустящим беконом, яичным желтком, пармезаном и свежемолотым перцем.',
                'weight_or_volume': '310 г',
                'price': Decimal('460.00'),
                'file_key': 'carbonara',
            },
            {
                'category': 'Завтраки и бистро',
                'name': 'Сэндвич с курицей и песто',
                'description': 'Хрустящая чиабатта, нежное куриное филе, соус песто, томаты и моцарелла.',
                'weight_or_volume': '240 г',
                'price': Decimal('380.00'),
                'file_key': 'sandwich_pesto',
            },
        ]

        if reset_menu:
            CafeStopList.objects.all().delete()
            MenuOption.objects.all().delete()
            MenuOptionGroup.objects.all().delete()
            MenuItem.objects.all().delete()
            self.stdout.write(self.style.WARNING('Старое меню, опции и стоп-листы очищены.'))

        media_menu_dir = Path(settings.MEDIA_ROOT) / 'menu'
        media_menu_dir.mkdir(parents=True, exist_ok=True)

        # Опции (объём, сироп, молоко, добавки, лёд)
        volume_std = [
            ('250 мл', Decimal('0.00'), True, 1),
            ('350 мл', Decimal('50.00'), False, 2),
            ('450 мл', Decimal('90.00'), False, 3),
        ]
        volume_large = [
            ('300 мл', Decimal('0.00'), True, 1),
            ('400 мл', Decimal('60.00'), False, 2),
        ]
        syrup_options = [
            ('Без сиропа', Decimal('0.00'), True, 1),
            ('Карамель', Decimal('40.00'), False, 2),
            ('Ваниль', Decimal('40.00'), False, 3),
            ('Лесной орех', Decimal('40.00'), False, 4),
            ('Солёная карамель', Decimal('50.00'), False, 5),
            ('Кокос', Decimal('40.00'), False, 6),
        ]
        milk_options = [
            ('Обычное молоко', Decimal('0.00'), True, 1),
            ('Овсяное молоко', Decimal('60.00'), False, 2),
            ('Кокосовое молоко', Decimal('70.00'), False, 3),
            ('Миндальное молоко', Decimal('70.00'), False, 4),
        ]
        coffee_toppings = [
            ('Маршмеллоу', Decimal('40.00'), False, 1),
            ('Взбитые сливки', Decimal('50.00'), False, 2),
            ('Корица', Decimal('0.00'), False, 3),
            ('Тёртый шоколад', Decimal('30.00'), False, 4),
        ]
        ice_options = [
            ('Со льдом', Decimal('0.00'), True, 1),
            ('Без льда', Decimal('0.00'), False, 2),
        ]
        tea_addons = [
            ('Мёд', Decimal('40.00'), False, 1),
            ('Имбирь', Decimal('30.00'), False, 2),
            ('Долька апельсина', Decimal('30.00'), False, 3),
        ]
        syrniki_toppings = [
            ('Сгущёнка', Decimal('40.00'), False, 1),
            ('Ягодный соус', Decimal('50.00'), False, 2),
            ('Нутелла', Decimal('60.00'), False, 3),
        ]

        option_map = {
            'Эспрессо': [
                ('Добавки', MenuOptionGroup.SelectionType.MULTIPLE, False, [('Двойной эспрессо', Decimal('70.00'), False, 1)]),
            ],
            'Американо': [
                ('Объём', MenuOptionGroup.SelectionType.SINGLE, True, [('250 мл', Decimal('0.00'), True, 1), ('350 мл', Decimal('50.00'), False, 2)]),
                ('Сироп', MenuOptionGroup.SelectionType.SINGLE, False, syrup_options),
                ('Молоко', MenuOptionGroup.SelectionType.SINGLE, False, milk_options),
            ],
            'Капучино': [
                ('Объём', MenuOptionGroup.SelectionType.SINGLE, True, volume_std),
                ('Сироп', MenuOptionGroup.SelectionType.SINGLE, False, syrup_options),
                ('Молоко', MenuOptionGroup.SelectionType.SINGLE, False, milk_options),
            ],
            'Латте': [
                ('Объём', MenuOptionGroup.SelectionType.SINGLE, True, volume_large),
                ('Сироп', MenuOptionGroup.SelectionType.SINGLE, False, syrup_options),
                ('Молоко', MenuOptionGroup.SelectionType.SINGLE, False, milk_options),
            ],
            'Флэт уайт': [
                ('Молоко', MenuOptionGroup.SelectionType.SINGLE, False, milk_options),
                ('Сироп', MenuOptionGroup.SelectionType.SINGLE, False, syrup_options),
            ],
            'Раф классический': [
                ('Объём', MenuOptionGroup.SelectionType.SINGLE, True, volume_large),
                ('Сироп', MenuOptionGroup.SelectionType.SINGLE, False, syrup_options),
                ('Топпинги', MenuOptionGroup.SelectionType.MULTIPLE, False, coffee_toppings),
            ],
            'Раф солёная карамель': [
                ('Объём', MenuOptionGroup.SelectionType.SINGLE, True, volume_large),
                ('Топпинги', MenuOptionGroup.SelectionType.MULTIPLE, False, coffee_toppings),
            ],
            'Лимонад Манго-Маракуйя': [
                ('Лёд', MenuOptionGroup.SelectionType.SINGLE, False, ice_options),
            ],
            'Лимонад Цитрус-Базилик': [
                ('Лёд', MenuOptionGroup.SelectionType.SINGLE, False, ice_options),
            ],
            'Облепиховый чай': [
                ('Добавки', MenuOptionGroup.SelectionType.MULTIPLE, False, tea_addons),
            ],
            'Сырники со сметаной': [
                ('Топпинги', MenuOptionGroup.SelectionType.MULTIPLE, False, syrniki_toppings),
            ],
        }

        total_items = 0
        first_cafe_items: dict[str, MenuItem] = {}

        for cafe in cafes:
            cafe_items: dict[str, MenuItem] = {}
            for entry in menu_data:
                category = categories[entry['category']]
                filename = f"{entry['file_key'] or _slugify_filename(entry['name'])}.png"
                rel_image_path = f'menu/{filename}'
                abs_image_path = Path(settings.MEDIA_ROOT) / rel_image_path

                if reset_menu or not abs_image_path.exists():
                    generate_menu_placeholder(
                        output_path=abs_image_path,
                        title=entry['name'],
                        category_name=entry['category'],
                        weight_or_volume=entry['weight_or_volume'],
                        price=float(entry['price']),
                        size=600,
                    )

                existing = MenuItem.objects.filter(
                    cafe=cafe,
                    name=entry['name'],
                    category=category,
                ).order_by('id').first()
                if existing:
                    item = existing
                else:
                    item = MenuItem.objects.create(
                        cafe=cafe,
                        name=entry['name'],
                        category=category,
                        description=entry['description'],
                        weight_or_volume=entry['weight_or_volume'],
                        price=entry['price'],
                        is_active=True,
                        image=rel_image_path,
                    )
                    total_items += 1
                cafe_items[item.name] = item

            if cafe.id == cafes[0].id:
                first_cafe_items = cafe_items

            for drink_name, groups in option_map.items():
                drink = cafe_items.get(drink_name)
                if not drink or drink.option_groups.exists():
                    continue
                for order_idx, (group_name, sel_type, is_required, options_list) in enumerate(groups, start=1):
                    group = MenuOptionGroup.objects.create(
                        menu_item=drink,
                        name=group_name,
                        selection_type=sel_type,
                        is_required=is_required,
                        order=order_idx,
                    )
                    for opt_name, delta, is_default, opt_order in options_list:
                        MenuOption.objects.create(
                            group=group,
                            name=opt_name,
                            price_delta=delta,
                            is_default=is_default,
                            order=opt_order,
                        )

        self.stdout.write(self.style.SUCCESS(f'Новых позиций создано: {total_items}'))
        self.stdout.write(self.style.SUCCESS('Независимые меню и опции готовы для обеих точек.'))

        # Стоп-лист для первой точки (Пушкина, 68)
        first_cafe = cafes[0]
        for stop_name in ('Прага', 'Паста Карбонара'):
            item = first_cafe_items.get(stop_name)
            if item:
                CafeStopList.objects.get_or_create(
                    cafe=first_cafe,
                    menu_item=item,
                    defaults={'is_stopped': True},
                )

        self.stdout.write(self.style.SUCCESS('Стоп-лист для первой точки настроен (Прага, Паста Карбонара).'))
        self.stdout.write(self.style.SUCCESS('Сидинг завершён!'))
