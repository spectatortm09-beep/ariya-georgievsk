from decimal import Decimal, InvalidOperation
from io import BytesIO

from django.db import transaction
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from core.models import Cafe, CafeStopList, Category, MenuItem, MenuOption, MenuOptionGroup

ITEMS_SHEET_NAME = 'Позиции'
OPTIONS_SHEET_NAME = 'Опции'

ITEMS_HEADERS = [
    'Категория',
    'Название',
    'Описание',
    'Выход (г/мл)',
    'Цена (₽)',
    'Активно (да/нет)',
    'В стопе (да/нет)',
]

OPTIONS_HEADERS = [
    'Позиция',
    'Группа опций',
    'Тип (один/несколько)',
    'Обязательно (да/нет)',
    'Вариант',
    'Доплата (₽)',
    'По умолчанию (да/нет)',
]


def _parse_bool(value, default: bool = False) -> bool:
    if value is None or str(value).strip() == '':
        return default
    if isinstance(value, bool):
        return value
    raw = str(value).strip().lower()
    if raw in ('да', 'yes', 'true', '1', '+', 'истина', 'вкл'):
        return True
    if raw in ('нет', 'no', 'false', '0', '-', 'ложь', 'выкл'):
        return False
    return default


def _parse_decimal(value, default: Decimal = Decimal('0.00')) -> Decimal:
    if value is None or str(value).strip() == '':
        return default
    raw = str(value).strip().replace('₽', '').replace(' ', '').replace(',', '.')
    try:
        dec = Decimal(raw)
        return max(Decimal('0.00'), dec.quantize(Decimal('0.01')))
    except (InvalidOperation, ValueError):
        return default


def _style_header(ws, headers: list[str], fill_hex: str, widths: list[int]) -> None:
    ws.append(headers)
    header_fill = PatternFill(start_color=fill_hex, end_color=fill_hex, fill_type='solid')
    header_font = Font(bold=True, color='FFFFFF', size=11)
    for col_idx, width in enumerate(widths, start=1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        ws.column_dimensions[get_column_letter(col_idx)].width = width
    ws.row_dimensions[1].height = 28
    ws.freeze_panes = 'A2'


def export_cafe_menu_to_xlsx(cafe: Cafe) -> BytesIO:
    wb = Workbook()

    accent_hex = '873523' if cafe.theme_slug == Cafe.ThemeSlug.LOFT else '1E633A'

    # Лист 1: Позиции меню
    ws_items = wb.active
    ws_items.title = ITEMS_SHEET_NAME
    _style_header(ws_items, ITEMS_HEADERS, accent_hex, [22, 28, 46, 16, 14, 18, 18])

    stopped_ids = set(
        CafeStopList.objects.filter(cafe=cafe, is_stopped=True).values_list('menu_item_id', flat=True)
    )
    items = (
        MenuItem.objects.filter(cafe=cafe)
        .select_related('category')
        .prefetch_related('option_groups__options')
        .order_by('category__order', 'id')
    )

    for item in items:
        ws_items.append(
            [
                item.category.name,
                item.name,
                item.description,
                item.weight_or_volume,
                float(item.price),
                'да' if item.is_active else 'нет',
                'да' if item.id in stopped_ids else 'нет',
            ]
        )

    # Лист 2: Опции (объём, сиропы, молоко и т.д.)
    ws_opts = wb.create_sheet(title=OPTIONS_SHEET_NAME)
    _style_header(ws_opts, OPTIONS_HEADERS, '3E2B45', [26, 20, 22, 22, 24, 15, 22])

    for item in items:
        for group in item.option_groups.all().order_by('order', 'id'):
            group_type_ru = (
                'несколько'
                if group.selection_type == MenuOptionGroup.SelectionType.MULTIPLE
                else 'один'
            )
            for option in group.options.all().order_by('order', 'id'):
                ws_opts.append(
                    [
                        item.name,
                        group.name,
                        group_type_ru,
                        'да' if group.is_required else 'нет',
                        option.name,
                        float(option.price_delta),
                        'да' if option.is_default else 'нет',
                    ]
                )

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer


@transaction.atomic
def import_cafe_menu_from_xlsx(cafe: Cafe, file_obj) -> dict:
    wb = load_workbook(file_obj, data_only=True)

    stats = {
        'created_categories': 0,
        'created_items': 0,
        'updated_items': 0,
        'created_options': 0,
        'updated_options': 0,
        'warnings': [],
    }

    # --- Лист 1: Позиции ---
    ws_items = wb[ITEMS_SHEET_NAME] if ITEMS_SHEET_NAME in wb.sheetnames else wb.worksheets[0]
    items_by_name: dict[str, MenuItem] = {
        item.name.strip().lower(): item for item in MenuItem.objects.filter(cafe=cafe)
    }

    for row_idx, row in enumerate(ws_items.iter_rows(min_row=2, values_only=True), start=2):
        if not row or all(v is None or str(v).strip() == '' for v in row):
            continue

        cat_name = str(row[0] or '').strip()
        item_name = str(row[1] or '').strip() if len(row) > 1 else ''
        if not cat_name or not item_name:
            stats['warnings'].append(f'Лист «{ws_items.title}», строка {row_idx}: пропущена (нет категории или названия).')
            continue

        description = str(row[2] or '').strip() if len(row) > 2 and row[2] is not None else ''
        weight = str(row[3] or '').strip() if len(row) > 3 and row[3] is not None else '100 г'
        price = _parse_decimal(row[4] if len(row) > 4 else 0)
        is_active = _parse_bool(row[5] if len(row) > 5 else None, default=True)
        is_stopped = _parse_bool(row[6] if len(row) > 6 else None, default=False)

        category = Category.objects.filter(name__iexact=cat_name).first()
        if not category:
            next_order = Category.objects.count() + 1
            category = Category.objects.create(name=cat_name, order=next_order)
            stats['created_categories'] += 1

        existing = MenuItem.objects.filter(cafe=cafe, name__iexact=item_name).order_by('id').first()
        if existing:
            existing.category = category
            existing.name = item_name
            existing.description = description
            existing.weight_or_volume = weight or existing.weight_or_volume
            existing.price = price
            existing.is_active = is_active
            existing.save()
            item = existing
            stats['updated_items'] += 1
        else:
            item = MenuItem.objects.create(
                cafe=cafe,
                category=category,
                name=item_name,
                description=description,
                weight_or_volume=weight or '100 г',
                price=price,
                is_active=is_active,
            )
            stats['created_items'] += 1

        items_by_name[item_name.lower()] = item

        CafeStopList.objects.update_or_create(
            cafe=cafe,
            menu_item=item,
            defaults={'is_stopped': is_stopped},
        )

    # --- Лист 2: Опции ---
    if OPTIONS_SHEET_NAME in wb.sheetnames:
        ws_opts = wb[OPTIONS_SHEET_NAME]
        for row_idx, row in enumerate(ws_opts.iter_rows(min_row=2, values_only=True), start=2):
            if not row or all(v is None or str(v).strip() == '' for v in row):
                continue

            item_name = str(row[0] or '').strip()
            group_name = str(row[1] or '').strip() if len(row) > 1 else ''
            opt_name = str(row[4] or '').strip() if len(row) > 4 else ''

            if not item_name or not group_name or not opt_name:
                stats['warnings'].append(
                    f'Лист «{OPTIONS_SHEET_NAME}», строка {row_idx}: пропущена (нужны позиция, группа и вариант).'
                )
                continue

            item = items_by_name.get(item_name.lower())
            if not item:
                stats['warnings'].append(
                    f'Лист «{OPTIONS_SHEET_NAME}», строка {row_idx}: позиция «{item_name}» не найдена.'
                )
                continue

            raw_type = str(row[2] or '').strip().lower() if len(row) > 2 else ''
            sel_type = (
                MenuOptionGroup.SelectionType.MULTIPLE
                if raw_type in ('несколько', 'multiple', 'multi')
                else MenuOptionGroup.SelectionType.SINGLE
            )
            is_required = _parse_bool(row[3] if len(row) > 3 else None, default=False)
            price_delta = _parse_decimal(row[5] if len(row) > 5 else 0)
            is_default = _parse_bool(row[6] if len(row) > 6 else None, default=False)

            group, _ = MenuOptionGroup.objects.update_or_create(
                menu_item=item,
                name=group_name,
                defaults={
                    'selection_type': sel_type,
                    'is_required': is_required,
                },
            )

            existing_opt = MenuOption.objects.filter(group=group, name__iexact=opt_name).first()
            if existing_opt:
                existing_opt.name = opt_name
                existing_opt.price_delta = price_delta
                existing_opt.is_default = is_default
                existing_opt.save()
                stats['updated_options'] += 1
            else:
                MenuOption.objects.create(
                    group=group,
                    name=opt_name,
                    price_delta=price_delta,
                    is_default=is_default,
                    order=group.options.count() + 1,
                )
                stats['created_options'] += 1

    return stats
