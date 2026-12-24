from pathlib import Path
from typing import Sequence

import qrcode
from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES_BOLD = (
    r'C:\Windows\Fonts\arialbd.ttf',
    r'C:\Windows\Fonts\segoeuib.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
)

FONT_CANDIDATES_REGULAR = (
    r'C:\Windows\Fonts\arial.ttf',
    r'C:\Windows\Fonts\segoeui.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
)

CATEGORY_PALETTES = {
    'Кофе': {
        'bg_top': (46, 33, 27),
        'bg_bottom': (92, 62, 46),
        'accent': (236, 166, 68),
        'badge': (194, 130, 75),
        'circle': (112, 78, 56),
        'text': (250, 246, 240),
    },
    'Авторские напитки': {
        'bg_top': (24, 68, 54),
        'bg_bottom': (52, 112, 82),
        'accent': (236, 194, 108),
        'badge': (30, 99, 58),
        'circle': (68, 134, 98),
        'text': (250, 246, 240),
    },
    'Десерты': {
        'bg_top': (62, 43, 69),
        'bg_bottom': (122, 66, 78),
        'accent': (232, 198, 140),
        'badge': (135, 53, 35),
        'circle': (146, 86, 98),
        'text': (252, 247, 242),
    },
    'Завтраки и бистро': {
        'bg_top': (112, 46, 34),
        'bg_bottom': (168, 86, 52),
        'accent': (244, 210, 148),
        'badge': (31, 31, 30),
        'circle': (190, 108, 68),
        'text': (252, 248, 243),
    },
}

DEFAULT_PALETTE = {
    'bg_top': (30, 99, 58),
    'bg_bottom': (62, 43, 69),
    'accent': (226, 195, 132),
    'badge': (124, 99, 62),
    'circle': (78, 120, 94),
    'text': (250, 246, 240),
}


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates: Sequence[str] = FONT_CANDIDATES_BOLD if bold else FONT_CANDIDATES_REGULAR
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def _wrap_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ''
    for word in words:
        candidate = f'{current} {word}'.strip()
        bbox = draw.textbbox((0, 0), candidate, font=font)
        if bbox[2] - bbox[0] <= max_width or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def _draw_vertical_gradient(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    image = Image.new('RGB', (size, size))
    draw = ImageDraw.Draw(image)
    for y in range(size):
        ratio = y / max(1, size - 1)
        color = tuple(int(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        draw.line([(0, y), (size, y)], fill=color)
    return image


def generate_menu_placeholder(
    output_path: Path,
    title: str,
    category_name: str,
    weight_or_volume: str,
    price: float,
    size: int = 600,
) -> Path:
    """Генерирует аккуратную квадратную заглушку 600x600 px с кириллическим текстом."""
    palette = CATEGORY_PALETTES.get(category_name, DEFAULT_PALETTE)
    image = _draw_vertical_gradient(size, palette['bg_top'], palette['bg_bottom'])
    draw = ImageDraw.Draw(image)

    # Декоративные круги и тонкая рамка в стиле кондитерской карты
    draw.ellipse((-110, -110, 260, 260), fill=palette['circle'])
    draw.ellipse((390, 390, 720, 720), fill=palette['circle'])
    draw.rounded_rectangle(
        (26, 26, size - 26, size - 26),
        radius=34,
        outline=palette['accent'],
        width=3,
    )

    brand_font = load_font(22, bold=True)
    category_font = load_font(20, bold=False)
    title_font = load_font(46, bold=True)
    meta_font = load_font(24, bold=True)

    # Верхний бренд и категория
    draw.text((size // 2, 74), 'АРИЯ • МАСТЕРСКАЯ СЛАДОСТЕЙ', fill=palette['accent'], font=brand_font, anchor='mm')

    cat_text = category_name.upper()
    cat_bbox = draw.textbbox((0, 0), cat_text, font=category_font)
    cat_w = cat_bbox[2] - cat_bbox[0] + 44
    draw.rounded_rectangle(
        ((size - cat_w) // 2, 114, (size + cat_w) // 2, 158),
        radius=22,
        fill=palette['badge'],
        outline=palette['accent'],
        width=2,
    )
    draw.text((size // 2, 136), cat_text, fill=palette['text'], font=category_font, anchor='mm')

    # Название блюда по центру с переносом строк
    lines = _wrap_text(draw, title, title_font, max_width=size - 110)
    line_height = 58
    total_h = len(lines) * line_height
    start_y = (size // 2) - (total_h // 2) + 20
    for idx, line in enumerate(lines[:3]):
        y = start_y + idx * line_height
        draw.text((size // 2, y), line, fill=palette['text'], font=title_font, anchor='mm')

    # Декоративная линия
    draw.line([(size // 2 - 70, 456), (size // 2 + 70, 456)], fill=palette['accent'], width=3)

    # Выход и цена внизу
    meta_text = f'{weight_or_volume}   •   {price:.0f} ₽'
    draw.text((size // 2, 502), meta_text, fill=palette['accent'], font=meta_font, anchor='mm')

    output_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(output_path, format='PNG', optimize=True)
    return output_path


def generate_table_qr_card(
    output_path: Path,
    url: str,
    cafe_name: str,
    address: str,
    table_number: int,
    theme_slug: str = 'classic',
) -> Path:
    """Генерирует PNG-карточку с QR-кодом, адресом точки и номером стола."""
    if theme_slug == 'loft':
        accent = (135, 53, 35)
        secondary = (194, 130, 75)
        bg = (244, 242, 239)
        dark = (31, 31, 30)
    else:
        accent = (30, 99, 58)
        secondary = (124, 99, 62)
        bg = (250, 246, 240)
        dark = (62, 43, 69)

    width, height = 720, 940
    card = Image.new('RGB', (width, height), bg)
    draw = ImageDraw.Draw(card)

    # Внешняя рамка и шапка
    draw.rounded_rectangle((28, 28, width - 28, height - 28), radius=42, fill=(255, 255, 255), outline=secondary, width=4)
    draw.rounded_rectangle((28, 28, width - 28, 152), radius=42, fill=accent)
    draw.rectangle((28, 108, width - 28, 152), fill=accent)

    brand_font = load_font(34, bold=True)
    sub_font = load_font(22, bold=False)
    table_font = load_font(54, bold=True)
    addr_font = load_font(24, bold=False)
    hint_font = load_font(22, bold=False)

    draw.text((width // 2, 78), 'АРИЯ • МАСТЕРСКАЯ СЛАДОСТЕЙ', fill=(255, 255, 255), font=brand_font, anchor='mm')
    draw.text((width // 2, 122), cafe_name, fill=(245, 238, 224), font=sub_font, anchor='mm')

    # QR-код
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=12,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color=dark, back_color='white').convert('RGB')
    qr_size = 460
    qr_img = qr_img.resize((qr_size, qr_size), Image.Resampling.NEAREST)

    qr_x = (width - qr_size) // 2
    qr_y = 200
    draw.rounded_rectangle((qr_x - 18, qr_y - 18, qr_x + qr_size + 18, qr_y + qr_size + 18), radius=24, outline=accent, width=4)
    card.paste(qr_img, (qr_x, qr_y))

    # Подписи под QR-кодом
    draw.text((width // 2, 738), f'СТОЛ №{table_number}', fill=accent, font=table_font, anchor='mm')
    draw.text((width // 2, 804), address, fill=dark, font=addr_font, anchor='mm')
    draw.text((width // 2, 852), 'Наведите камеру, чтобы открыть меню и заказать', fill=secondary, font=hint_font, anchor='mm')

    output_path.parent.mkdir(parents=True, exist_ok=True)
    card.save(output_path, format='PNG', optimize=True)
    return output_path
