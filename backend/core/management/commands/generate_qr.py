from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from core.models import Cafe
from core.services.media_utils import generate_table_qr_card


class Command(BaseCommand):
    help = 'Генерирует PNG-карточки QR-кодов для всех столов каждой точки в media/qr_codes/.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--domain',
            type=str,
            default='https://aria.makreev.ru',
            help='Базовый домен приложения (например, https://aria.makreev.ru или http://localhost:5173).',
        )

    def handle(self, *args, **options):
        domain = options['domain'].rstrip('/')
        output_root = Path(settings.MEDIA_ROOT) / 'qr_codes'
        output_root.mkdir(parents=True, exist_ok=True)

        cafes = Cafe.objects.all().order_by('id')
        if not cafes.exists():
            self.stdout.write(self.style.WARNING('Кофеен в БД нет. Сначала запустите python manage.py seed_data.'))
            return

        total = 0
        for cafe in cafes:
            cafe_dir = output_root / f'cafe_{cafe.id}_{cafe.theme_slug}'
            cafe_dir.mkdir(parents=True, exist_ok=True)
            for table_num in range(1, cafe.tables_count + 1):
                url = f'{domain}/menu?cafe={cafe.id}&table={table_num}'
                file_path = cafe_dir / f'table_{table_num:02d}.png'
                generate_table_qr_card(
                    output_path=file_path,
                    url=url,
                    cafe_name=cafe.name,
                    address=cafe.address,
                    table_number=table_num,
                    theme_slug=cafe.theme_slug,
                )
                total += 1
            self.stdout.write(
                self.style.SUCCESS(
                    f'Сгенерировано {cafe.tables_count} QR-кодов для «{cafe.name}» → {cafe_dir}'
                )
            )

        self.stdout.write(self.style.SUCCESS(f'Всего создано QR-карточек: {total}'))
