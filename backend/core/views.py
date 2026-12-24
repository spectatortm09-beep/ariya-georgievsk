from django.conf import settings
from django.contrib.auth import authenticate
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Cafe, CafeStopList, Category, MenuItem, MenuOption, MenuOptionGroup, Order, OrderPushSubscription, WaiterCall
from .serializers import (
    CafeSerializer,
    CategorySerializer,
    ManageCafeSerializer,
    ManageMenuItemSerializer,
    MenuItemSerializer,
    MenuOptionGroupSerializer,
    MenuOptionSerializer,
    OrderCreateSerializer,
    OrderStatusUpdateSerializer,
    PublicOrderSerializer,
    StaffOrderSerializer,
    WaiterCallCreateSerializer,
)
from .services.excel_menu import export_cafe_menu_to_xlsx, import_cafe_menu_from_xlsx
from .services.telegram import TelegramNotifier
from .services.webpush import WebPushNotifier


class IsStaffMember(permissions.BasePermission):
    message = 'Доступ разрешён только сотрудникам кофейни.'

    def has_permission(self, request, view) -> bool:
        return bool(request.user and request.user.is_authenticated and request.user.is_staff)


class IsSuperUser(permissions.BasePermission):
    message = 'Доступ разрешён только владельцу (администратору).'

    def has_permission(self, request, view) -> bool:
        return bool(request.user and request.user.is_authenticated and request.user.is_superuser)


class CafeListView(APIView):
    def get(self, request):
        cafes = Cafe.objects.all().order_by('id')
        serializer = CafeSerializer(cafes, many=True)
        return Response(serializer.data)


class CafeDetailView(APIView):
    def get(self, request, cafe_id: int):
        cafe = get_object_or_404(Cafe, id=cafe_id)
        serializer = CafeSerializer(cafe)
        return Response(serializer.data)


class MenuView(APIView):
    def get(self, request):
        cafe_param = request.query_params.get('cafe')
        cafe = None
        if cafe_param:
            cafe = get_object_or_404(Cafe, id=cafe_param)
        else:
            cafe = Cafe.objects.order_by('id').first()

        stopped_item_ids: set[int] = set()
        if cafe is not None:
            stopped_item_ids = set(
                CafeStopList.objects.filter(cafe=cafe, is_stopped=True).values_list(
                    'menu_item_id',
                    flat=True,
                )
            )

        categories = Category.objects.all().order_by('order', 'id')
        items_qs = (
            MenuItem.objects.filter(is_active=True)
            .select_related('category')
            .prefetch_related('option_groups__options')
            .order_by('category__order', 'id')
        )
        if cafe is not None:
            items_qs = items_qs.filter(cafe=cafe)

        # Позиции в стоп-листе отправляем в конец списка
        sorted_items = sorted(items_qs, key=lambda item: (item.id in stopped_item_ids, item.category.order, item.id))

        context = {
            'request': request,
            'stopped_item_ids': stopped_item_ids,
        }
        return Response(
            {
                'cafe': CafeSerializer(cafe).data if cafe else None,
                'categories': CategorySerializer(categories, many=True).data,
                'items': MenuItemSerializer(sorted_items, many=True, context=context).data,
            }
        )


class OrderCreateView(APIView):
    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.save()

        TelegramNotifier.notify_new_order(order)

        return Response(
            PublicOrderSerializer(order).data,
            status=status.HTTP_201_CREATED,
        )


class PublicOrderDetailView(APIView):
    def get(self, request, order_id: int):
        order = get_object_or_404(Order.objects.select_related('cafe'), id=order_id)
        return Response(PublicOrderSerializer(order).data)


class VapidPublicKeyView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        public_key = (getattr(settings, 'VAPID_PUBLIC_KEY', '') or '').strip()
        if not public_key:
            return Response(
                {'detail': 'Web Push не настроен на сервере.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({'public_key': public_key})


class OrderPushSubscribeView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request, order_id: int):
        order = get_object_or_404(Order, id=order_id)
        endpoint = (request.data.get('endpoint') or '').strip()
        keys = request.data.get('keys') or {}
        p256dh = (keys.get('p256dh') or '').strip()
        auth = (keys.get('auth') or '').strip()

        if not endpoint or not p256dh or not auth:
            return Response(
                {'detail': 'Некорректные данные подписки (нужны endpoint, keys.p256dh, keys.auth).'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sub, created = OrderPushSubscription.objects.update_or_create(
            order=order,
            endpoint=endpoint,
            defaults={
                'p256dh': p256dh,
                'auth': auth,
            },
        )
        return Response(
            {
                'id': sub.id,
                'order_id': order.id,
                'subscribed': True,
                'created': created,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class WaiterCallCreateView(APIView):
    def post(self, request):
        serializer = WaiterCallCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        call: WaiterCall = serializer.save()

        TelegramNotifier.notify_waiter_call(call)

        return Response(
            {
                'id': call.id,
                'cafe_id': call.cafe_id,
                'table_number': call.table_number,
                'note': call.note,
                'created_at': call.created_at,
            },
            status=status.HTTP_201_CREATED,
        )


class StaffWaiterCallListView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        calls = WaiterCall.objects.select_related('cafe').order_by('-created_at')
        include_resolved = request.query_params.get('include_resolved', 'false').lower() in ('1', 'true', 'yes')
        if not include_resolved:
            calls = calls.filter(is_resolved=False)

        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            calls = calls.filter(cafe=scoped_cafe)
        else:
            cafe_id = request.query_params.get('cafe')
            if cafe_id and cafe_id != 'all':
                calls = calls.filter(cafe_id=cafe_id)

        data = [
            {
                'id': call.id,
                'cafe_id': call.cafe_id,
                'cafe_name': call.cafe.name,
                'cafe_theme': call.cafe.theme_slug,
                'table_number': call.table_number,
                'note': call.note,
                'is_resolved': call.is_resolved,
                'created_at': call.created_at,
                'resolved_at': call.resolved_at,
                'response_seconds': call.response_seconds,
            }
            for call in calls[:150]
        ]
        return Response(data)


class StaffWaiterCallResolveView(APIView):
    permission_classes = [IsStaffMember]

    def patch(self, request, call_id: int):
        call = get_object_or_404(WaiterCall, id=call_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and call.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Нет доступа к вызовам другой кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not call.is_resolved:
            call.is_resolved = True
            call.resolved_at = timezone.now()
            call.save(update_fields=['is_resolved', 'resolved_at'])
        return Response(
            {
                'id': call.id,
                'is_resolved': True,
                'resolved_at': call.resolved_at,
                'response_seconds': call.response_seconds,
            }
        )


# ============================================================
# Management API (только для суперпользователя / владельца)
# ============================================================


class ManageCategoryListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'GET':
            return [IsStaffMember()]
        return [IsSuperUser()]

    def get(self, request):
        categories = Category.objects.all().order_by('order', 'id')
        return Response(CategorySerializer(categories, many=True).data)

    def post(self, request):
        serializer = CategorySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = serializer.save()
        return Response(CategorySerializer(category).data, status=status.HTTP_201_CREATED)


class ManageCategoryDetailView(APIView):
    permission_classes = [IsSuperUser]

    def patch(self, request, category_id: int):
        category = get_object_or_404(Category, id=category_id)
        serializer = CategorySerializer(category, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, category_id: int):
        category = get_object_or_404(Category, id=category_id)
        if category.items.exists():
            return Response(
                {'detail': 'Сначала перенесите или удалите позиции из этой категории.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        category.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageMenuItemListCreateView(APIView):
    permission_classes = [IsStaffMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        items = (
            MenuItem.objects.select_related('category', 'cafe')
            .prefetch_related('option_groups__options')
            .order_by('category__order', 'id')
        )
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            items = items.filter(cafe=scoped_cafe)
        else:
            cafe_id = request.query_params.get('cafe')
            if cafe_id and cafe_id != 'all':
                items = items.filter(cafe_id=cafe_id)

        stopped_map: dict[int, list[int]] = {}
        for entry in CafeStopList.objects.filter(is_stopped=True).values('menu_item_id', 'cafe_id'):
            stopped_map.setdefault(entry['menu_item_id'], []).append(entry['cafe_id'])
        serializer = ManageMenuItemSerializer(
            items,
            many=True,
            context={'request': request, 'stopped_map': stopped_map},
        )
        return Response(serializer.data)

    def post(self, request):
        data = request.data.copy()
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            data['cafe'] = scoped_cafe.id
        elif not data.get('cafe'):
            first_cafe = Cafe.objects.order_by('id').first()
            if first_cafe:
                data['cafe'] = first_cafe.id

        serializer = ManageMenuItemSerializer(data=data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        item = serializer.save()
        return Response(
            ManageMenuItemSerializer(item, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class ManageMenuItemDetailView(APIView):
    permission_classes = [IsStaffMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, item_id: int):
        item = get_object_or_404(MenuItem, id=item_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно изменять позиции только своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        data = request.data.copy()
        if scoped_cafe is not None:
            data['cafe'] = scoped_cafe.id

        serializer = ManageMenuItemSerializer(
            item,
            data=data,
            partial=True,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, item_id: int):
        item = get_object_or_404(MenuItem, id=item_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно удалять позиции только своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageStopListToggleView(APIView):
    permission_classes = [IsStaffMember]

    def post(self, request):
        cafe_id = request.data.get('cafe_id')
        menu_item_id = request.data.get('menu_item_id')
        is_stopped = bool(request.data.get('is_stopped', True))

        cafe = get_object_or_404(Cafe, id=cafe_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and cafe.id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно менять стоп-лист только своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        menu_item = get_object_or_404(MenuItem, id=menu_item_id)
        if menu_item.cafe_id and menu_item.cafe_id != cafe.id:
            return Response(
                {'detail': 'Эта позиция принадлежит другой кофейне.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        entry, _ = CafeStopList.objects.update_or_create(
            cafe=cafe,
            menu_item=menu_item,
            defaults={'is_stopped': is_stopped},
        )
        stopped_cafe_ids = list(
            menu_item.stop_list_entries.filter(is_stopped=True).values_list('cafe_id', flat=True)
        )
        return Response(
            {
                'cafe_id': cafe.id,
                'menu_item_id': menu_item.id,
                'is_stopped': entry.is_stopped,
                'stopped_cafe_ids': stopped_cafe_ids,
            }
        )


class ManageCafeListView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            return Response(CafeSerializer([scoped_cafe], many=True).data)
        cafes = Cafe.objects.all().order_by('id')
        return Response(ManageCafeSerializer(cafes, many=True).data)


class ManageCafeDetailView(APIView):
    permission_classes = [IsSuperUser]

    def patch(self, request, cafe_id: int):
        cafe = get_object_or_404(Cafe, id=cafe_id)
        serializer = ManageCafeSerializer(cafe, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ManageOptionGroupCreateView(APIView):
    permission_classes = [IsStaffMember]

    def post(self, request, item_id: int):
        item = get_object_or_404(MenuItem, id=item_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно менять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'detail': 'Укажите название группы.'}, status=status.HTTP_400_BAD_REQUEST)

        selection_type = request.data.get('selection_type', MenuOptionGroup.SelectionType.SINGLE)
        if selection_type not in (MenuOptionGroup.SelectionType.SINGLE, MenuOptionGroup.SelectionType.MULTIPLE):
            selection_type = MenuOptionGroup.SelectionType.SINGLE

        group = MenuOptionGroup.objects.create(
            menu_item=item,
            name=name,
            selection_type=selection_type,
            is_required=bool(request.data.get('is_required', False)),
            order=int(request.data.get('order') or (item.option_groups.count() + 1)),
        )
        return Response(MenuOptionGroupSerializer(group).data, status=status.HTTP_201_CREATED)


class ManageOptionGroupDetailView(APIView):
    permission_classes = [IsStaffMember]

    def patch(self, request, group_id: int):
        group = get_object_or_404(MenuOptionGroup.objects.select_related('menu_item'), id=group_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and group.menu_item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно менять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if 'name' in request.data:
            name = (request.data.get('name') or '').strip()
            if not name:
                return Response({'detail': 'Название не может быть пустым.'}, status=status.HTTP_400_BAD_REQUEST)
            group.name = name
        if 'selection_type' in request.data:
            st = request.data.get('selection_type')
            if st in (MenuOptionGroup.SelectionType.SINGLE, MenuOptionGroup.SelectionType.MULTIPLE):
                group.selection_type = st
        if 'is_required' in request.data:
            group.is_required = bool(request.data.get('is_required'))
        if 'order' in request.data:
            group.order = int(request.data.get('order') or 0)
        group.save()
        return Response(MenuOptionGroupSerializer(group).data)

    def delete(self, request, group_id: int):
        group = get_object_or_404(MenuOptionGroup.objects.select_related('menu_item'), id=group_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and group.menu_item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно удалять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        group.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageOptionCreateView(APIView):
    permission_classes = [IsStaffMember]

    def post(self, request, group_id: int):
        group = get_object_or_404(MenuOptionGroup.objects.select_related('menu_item'), id=group_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and group.menu_item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно менять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'detail': 'Укажите название опции.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            price_delta = max(0, float(str(request.data.get('price_delta', 0)).replace(',', '.')))
        except ValueError:
            price_delta = 0

        is_default = bool(request.data.get('is_default', False))
        if is_default and group.selection_type == MenuOptionGroup.SelectionType.SINGLE:
            group.options.update(is_default=False)

        option = MenuOption.objects.create(
            group=group,
            name=name,
            price_delta=price_delta,
            is_default=is_default,
            order=int(request.data.get('order') or (group.options.count() + 1)),
        )
        return Response(MenuOptionSerializer(option).data, status=status.HTTP_201_CREATED)


class ManageOptionDetailView(APIView):
    permission_classes = [IsStaffMember]

    def patch(self, request, option_id: int):
        option = get_object_or_404(MenuOption.objects.select_related('group__menu_item'), id=option_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and option.group.menu_item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно менять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if 'name' in request.data:
            name = (request.data.get('name') or '').strip()
            if not name:
                return Response({'detail': 'Название не может быть пустым.'}, status=status.HTTP_400_BAD_REQUEST)
            option.name = name
        if 'price_delta' in request.data:
            try:
                option.price_delta = max(0, float(str(request.data.get('price_delta', 0)).replace(',', '.')))
            except ValueError:
                pass
        if 'is_default' in request.data:
            is_def = bool(request.data.get('is_default'))
            if is_def and option.group.selection_type == MenuOptionGroup.SelectionType.SINGLE:
                option.group.options.exclude(id=option.id).update(is_default=False)
            option.is_default = is_def
        if 'order' in request.data:
            option.order = int(request.data.get('order') or 0)
        option.save()
        return Response(MenuOptionSerializer(option).data)

    def delete(self, request, option_id: int):
        option = get_object_or_404(MenuOption.objects.select_related('group__menu_item'), id=option_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and option.group.menu_item.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Можно удалять опции только позиций своей кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        option.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageMenuExportExcelView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            cafe = scoped_cafe
        else:
            cafe_id = request.query_params.get('cafe')
            cafe = get_object_or_404(Cafe, id=cafe_id) if cafe_id else Cafe.objects.order_by('id').first()
            if cafe is None:
                return Response({'detail': 'Кофейни не найдены.'}, status=status.HTTP_404_NOT_FOUND)

        xlsx_stream = export_cafe_menu_to_xlsx(cafe)
        filename = f'ariya_menu_cafe_{cafe.id}_{cafe.theme_slug}.xlsx'
        response = HttpResponse(
            xlsx_stream.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class ManageMenuImportExcelView(APIView):
    permission_classes = [IsStaffMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get('file')
        if not upload:
            return Response({'detail': 'Прикрепите Excel-файл (.xlsx).'}, status=status.HTTP_400_BAD_REQUEST)
        if not upload.name.lower().endswith('.xlsx'):
            return Response({'detail': 'Поддерживаются только файлы .xlsx.'}, status=status.HTTP_400_BAD_REQUEST)

        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            cafe = scoped_cafe
        else:
            cafe_id = request.data.get('cafe')
            cafe = get_object_or_404(Cafe, id=cafe_id) if cafe_id else Cafe.objects.order_by('id').first()
            if cafe is None:
                return Response({'detail': 'Кофейня не найдена.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            stats = import_cafe_menu_from_xlsx(cafe, upload)
        except Exception as exc:
            return Response(
                {'detail': f'Не удалось прочитать файл Excel: {exc}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response({'cafe_id': cafe.id, **stats})


def _get_staff_cafe(user) -> Cafe | None:
    """Возвращает закреплённую кофейню сотрудника или None (доступ ко всем точкам)."""
    if user.is_superuser:
        return None
    profile = getattr(user, 'staff_profile', None)
    return profile.cafe if profile else None


def _serialize_staff_user(user) -> dict:
    assigned_cafe = _get_staff_cafe(user)
    return {
        'id': user.id,
        'username': user.username,
        'is_superuser': user.is_superuser,
        'assigned_cafe': (
            {
                'id': assigned_cafe.id,
                'name': assigned_cafe.name,
                'address': assigned_cafe.address,
                'theme_slug': assigned_cafe.theme_slug,
            }
            if assigned_cafe
            else None
        ),
    }


class StaffLoginView(APIView):
    def post(self, request):
        username = (request.data.get('username') or '').strip()
        password = request.data.get('password') or ''

        if not username or not password:
            return Response(
                {'detail': 'Введите логин и пароль.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(request, username=username, password=password)
        if user is None or not user.is_active or not user.is_staff:
            return Response(
                {'detail': 'Неверный логин или пароль, либо нет доступа сотрудника.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {
                'token': token.key,
                'user': _serialize_staff_user(user),
            }
        )


class StaffLogoutView(APIView):
    permission_classes = [IsStaffMember]

    def post(self, request):
        if request.auth and hasattr(request.auth, 'delete'):
            request.auth.delete()
        return Response({'detail': 'Вы вышли из системы.'})


class StaffMeView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        return Response(_serialize_staff_user(request.user))


class StaffOrderListView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        orders = Order.objects.select_related('cafe').order_by('-created_at')

        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None:
            orders = orders.filter(cafe=scoped_cafe)
        else:
            cafe_id = request.query_params.get('cafe')
            if cafe_id and cafe_id != 'all':
                orders = orders.filter(cafe_id=cafe_id)

        status_filter = request.query_params.get('status')
        if status_filter and status_filter != 'all':
            orders = orders.filter(status=status_filter)

        include_closed = request.query_params.get('include_closed', 'true').lower() in ('1', 'true', 'yes')
        if not include_closed and not status_filter:
            orders = orders.filter(status__in=[Order.Status.NEW, Order.Status.IN_PROGRESS])

        orders = orders[:150]
        return Response(StaffOrderSerializer(orders, many=True).data)


class StaffOrderStatusUpdateView(APIView):
    permission_classes = [IsStaffMember]

    def patch(self, request, order_id: int):
        order = get_object_or_404(Order.objects.select_related('cafe'), id=order_id)
        scoped_cafe = _get_staff_cafe(request.user)
        if scoped_cafe is not None and order.cafe_id != scoped_cafe.id:
            return Response(
                {'detail': 'Нет доступа к заказам другой кофейни.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = OrderStatusUpdateSerializer(order, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data.get('status')
        now = timezone.now()

        update_fields = ['status']
        order.status = new_status

        if new_status == Order.Status.IN_PROGRESS and order.accepted_at is None:
            order.accepted_at = now
            update_fields.append('accepted_at')
        elif new_status == Order.Status.COMPLETED and order.completed_at is None:
            order.completed_at = now
            update_fields.append('completed_at')
        elif new_status == Order.Status.CANCELED and order.canceled_at is None:
            order.canceled_at = now
            update_fields.append('canceled_at')

        order.save(update_fields=update_fields)
        WebPushNotifier.notify_status_change(order)
        return Response(StaffOrderSerializer(order).data)
