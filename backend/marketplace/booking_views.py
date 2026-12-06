from django.db.models import Q
from rest_framework import mixins, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from marketplace.booking_serializers import BookingSerializer
from marketplace.booking_services import transition_booking
from marketplace.models import Booking
from marketplace.views import ItemPagination

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError, PermissionDenied
from rest_framework.parsers import MultiPartParser, FormParser

from marketplace.models import BookingConditionPhoto
from marketplace.condition_serializers import BookingConditionPhotoSerializer


class BookingViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = BookingSerializer
    pagination_class = ItemPagination

    def get_queryset(self):
        return Booking.objects.filter(Q(renter=self.request.user) | Q(item__owner=self.request.user)).select_related('item__owner', 'renter', 'payment').order_by('-created_at', '-id')

    def transition(self, request, operation):
        booking = self.get_object()
        booking = transition_booking(booking_id=booking.pk, user=request.user, operation=operation)
        return Response(self.get_serializer(booking).data)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        return self.transition(request, 'cancel')

    @action(detail=True, methods=['post'])
    def complete(self, request, pk=None):
        return self.transition(request, 'complete')

    @action(detail=True, methods=['post'], url_path='open-dispute')
    def open_dispute(self, request, pk=None):
        from rest_framework.exceptions import ValidationError

        raise ValidationError({
            "detail": "Use the Report a Problem form to open a dispute."
        })

    @action(

        detail=True,
        methods=["get", "post"],
        url_path="condition-photos",
        parser_classes=[MultiPartParser, FormParser],
    )
    def condition_photos(self, request, pk=None):
        booking = self.get_object()

        if request.method == "GET":
            photos = booking.condition_photos.all()
            serializer = BookingConditionPhotoSerializer(
                photos,
                many=True,
                context={"request": request},
            )
            return Response(serializer.data)

        stage = request.data.get("stage")

        if stage not in ("before", "after"):
            raise ValidationError({
                "stage": "Choose before or after."
            })

        if booking.status not in (
            Booking.Status.PENDING,
            Booking.Status.CONFIRMED,
        ):
            raise ValidationError({
                "detail": "This booking is not active."
            })

        if booking.dispute_open:
            raise ValidationError({
                "detail": "Photos cannot be changed during a dispute."
            })

        today = timezone.localdate()

        if stage == "before":
            if request.user.pk != booking.item.owner_id:
                raise PermissionDenied(
                    "Only the owner can upload before photos."
                )
            if today > booking.start_date:
                raise ValidationError({
                    "detail": "Upload before the rental starts."
                })

        if stage == "after":
            if request.user.pk != booking.renter_id:
                raise PermissionDenied(
                    "Only the renter can upload after photos."
                )
            if today < booking.end_date:
                raise ValidationError({
                    "detail": "Upload on or after the rental end date."
                })

        serializer = BookingConditionPhotoSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        if serializer.validated_data["stage"] != stage:
            raise ValidationError({
                "stage": "Invalid stage."
            })

        if booking.condition_photos.filter(stage=stage).exists():
            raise ValidationError({
                "detail": "A photo for this stage already exists."
            })

        try:
            with transaction.atomic():
                photo = serializer.save(
                    booking=booking,
                    uploaded_by=request.user,
                )
        except IntegrityError:
            raise ValidationError({
                "detail": "A photo for this stage already exists."
            })

        return Response(
            BookingConditionPhotoSerializer(
                photo,
                context={"request": request},
            ).data,
            status=201,
        )
