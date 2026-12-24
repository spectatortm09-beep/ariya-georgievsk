from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.html import format_html

from .models import (
    Cafe,
    CafeStopList,
    Category,
    MenuItem,
    MenuOption,
    MenuOptionGroup,
    Order,
    OrderPushSubscription,
    StaffProfile,
    WaiterCall,
)


class CafeStopListInline(admin.TabularInline):
    model = CafeStopList
    extra = 1
    autocomplete_fields = ('menu_item',)


@admin.register(Cafe)
class CafeAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'address', 'theme_slug', 'tables_count', 'working_hours', 'phone')
    list_filter = ('theme_slug',)
    search_fields = ('name', 'address', 'concept_subtitle')
    inlines = [CafeStopListInline]


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'order')
    list_editable = ('order',)
    search_fields = ('name',)


class MenuOptionInline(admin.TabularInline):
    model = MenuOption
    extra = 1


@admin.register(MenuOptionGroup)
class MenuOptionGroupAdmin(admin.ModelAdmin):
    list_display = ('name', 'menu_item', 'selection_type', 'is_required', 'order')
    list_filter = ('selection_type', 'is_required', 'menu_item__category')
    inlines = [MenuOptionInline]


class MenuOptionGroupInline(admin.TabularInline):
    model = MenuOptionGroup
    extra = 0


@admin.register(MenuItem)
class MenuItemAdmin(admin.ModelAdmin):
    list_display = ('preview', 'name', 'cafe', 'category', 'weight_or_volume', 'price', 'is_active')
    list_display_links = ('preview', 'name')
    list_filter = ('cafe', 'category', 'is_active')
    list_editable = ('price', 'is_active')
    search_fields = ('name', 'description')
    inlines = [MenuOptionGroupInline]

    @admin.display(description='Фото')
    def preview(self, obj: MenuItem) -> str:
        if obj.image:
            return format_html(
                '<img src="{}" style="width:44px;height:44px;object-fit:cover;border-radius:8px;" />',
                obj.image.url,
            )
        return '—'


@admin.register(CafeStopList)
class CafeStopListAdmin(admin.ModelAdmin):
    list_display = ('cafe', 'menu_item', 'is_stopped')
    list_filter = ('cafe', 'is_stopped', 'menu_item__category')
    list_editable = ('is_stopped',)
    autocomplete_fields = ('menu_item',)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        'display_number_col',
        'cafe',
        'order_type',
        'table_number',
        'customer_name',
        'total_price',
        'payment_method',
        'status',
        'created_at',
        'cook_time_display',
    )
    list_filter = ('cafe', 'status', 'order_type', 'payment_method', 'created_at')
    search_fields = ('id', 'cafe_order_number', 'customer_name', 'customer_phone', 'comment')
    readonly_fields = (
        'cafe_order_number',
        'created_at',
        'accepted_at',
        'completed_at',
        'canceled_at',
        'items',
        'total_price',
    )
    date_hierarchy = 'created_at'

    @admin.display(description='№ заказа', ordering='cafe_order_number')
    def display_number_col(self, obj: Order) -> str:
        return f'#{obj.display_number}'

    @admin.display(description='Готовился')
    def cook_time_display(self, obj: Order) -> str:
        seconds = obj.total_duration_seconds
        if seconds is None:
            return '—'
        mins, secs = divmod(seconds, 60)
        return f'{mins} мин {secs:02d} с' if mins else f'{secs} с'


@admin.register(WaiterCall)
class WaiterCallAdmin(admin.ModelAdmin):
    list_display = ('id', 'cafe', 'table_number', 'note', 'is_resolved', 'created_at', 'resolved_at', 'response_time_display')
    list_filter = ('cafe', 'is_resolved', 'created_at')
    list_editable = ('is_resolved',)
    readonly_fields = ('created_at', 'resolved_at')

    @admin.display(description='Реакция')
    def response_time_display(self, obj: WaiterCall) -> str:
        seconds = obj.response_seconds
        if seconds is None:
            return '—'
        mins, secs = divmod(seconds, 60)
        return f'{mins} мин {secs:02d} с' if mins else f'{secs} с'


@admin.register(OrderPushSubscription)
class OrderPushSubscriptionAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'created_at')
    readonly_fields = ('created_at', 'endpoint', 'p256dh', 'auth')


class StaffProfileInline(admin.StackedInline):
    model = StaffProfile
    can_delete = False
    extra = 0
    verbose_name = 'Привязка к кофейне'


User = get_user_model()
try:
    admin.site.unregister(User)
except admin.sites.NotRegistered:
    pass


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    inlines = [StaffProfileInline]
    list_display = BaseUserAdmin.list_display + ('assigned_cafe_display',)

    @admin.display(description='Кофейня')
    def assigned_cafe_display(self, obj) -> str:
        if obj.is_superuser:
            return 'Все точки (суперадмин)'
        profile = getattr(obj, 'staff_profile', None)
        return profile.cafe.name if (profile and profile.cafe) else 'Все точки'
