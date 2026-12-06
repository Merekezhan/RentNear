from rest_framework.routers import DefaultRouter
from marketplace.views import ItemViewSet
from marketplace.booking_views import BookingViewSet
from marketplace.dispute_views import (
    BookingDisputeView,
    ResolveDisputeView,
)
from django.urls import path

from marketplace.dispute_views import (
    BookingDisputeView,
    ResolveDisputeView,
    AdminDisputeListView,
)

router = DefaultRouter()
router.register('items', ItemViewSet, basename='item')
router.register('bookings', BookingViewSet, basename='booking')
urlpatterns = router.urls

urlpatterns += [
    path(
        "bookings/<int:booking_id>/dispute/",
        BookingDisputeView.as_view(),
        name="booking-dispute",
    ),
    path(
    "bookings/<int:booking_id>/resolve-dispute/",
    ResolveDisputeView.as_view(),
    name="resolve-dispute",
    ),
    path(
    "admin/disputes/",
    AdminDisputeListView.as_view(),
    name="admin-disputes",
),
]
