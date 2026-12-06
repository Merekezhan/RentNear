
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import permissions, status, views
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from marketplace.models import Booking, Dispute
from marketplace.dispute_serializers import DisputeSerializer
from django.db.models import Q
from rest_framework.parsers import JSONParser
from marketplace.models import Item, MockPayment

class BookingDisputeView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get_booking(self, request, booking_id):
        return get_object_or_404(
            Booking.objects.select_related("item").filter(
                Q(renter=request.user) |
                Q(item__owner=request.user)
            ),
            pk=booking_id,
        )

    def get(self, request, booking_id):
        booking = self.get_booking(request, booking_id)

        if request.user.pk not in (
            booking.renter_id,
            booking.item.owner_id,
        ):
            from django.http import Http404
            raise Http404

        dispute = Dispute.objects.filter(
            booking=booking
        ).first()

        if not dispute:
            return Response(
                {"detail": "No dispute for this booking."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            DisputeSerializer(
                dispute,
                context={"request": request},
            ).data
        )

    @transaction.atomic
    def post(self, request, booking_id):
        reference = self.get_booking(request, booking_id)

        if request.user.pk not in (
            reference.renter_id,
            reference.item.owner_id,
        ):
            from django.http import Http404
            raise Http404

        # Lock the item first, then the booking.
        from marketplace.models import Item

        Item.objects.select_for_update().get(
            pk=reference.item_id
        )

        booking = Booking.objects.select_for_update().get(
            pk=booking_id
        )

        if booking.status not in (
            Booking.Status.PENDING,
            Booking.Status.CONFIRMED,
        ):
            raise ValidationError({
                "detail": "Only active bookings can be disputed."
            })

        if timezone.localdate() < booking.start_date:
            raise ValidationError({
                "detail": "A dispute can be opened when the rental starts."
            })

        if booking.dispute_open or Dispute.objects.filter(
            booking=booking
        ).exists():
            raise ValidationError({
                "detail": "A dispute already exists."
            })

        serializer = DisputeSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        dispute = serializer.save(
            booking=booking,
            reported_by=request.user,
        )

        booking.dispute_open = True
        booking.save(update_fields=["dispute_open"])

        return Response(
            DisputeSerializer(
                dispute,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ResolveDisputeView(views.APIView):
    permission_classes = [permissions.IsAdminUser]
    parser_classes = [JSONParser]

    @transaction.atomic
    def post(self, request, booking_id):
        resolution = request.data.get("resolution")
        note = request.data.get("resolution_note", "")

        if resolution not in ("release", "refund"):
            raise ValidationError({
                "resolution": "Choose release or refund."
            })

        if not isinstance(note, str) or not 10 <= len(note.strip()) <= 2000:
            raise ValidationError({
                "resolution_note": "Enter a note of 10–2000 characters."
            })

        # Lock item first, matching existing booking operations.
        reference = get_object_or_404(
            Booking,
            pk=booking_id,
        )

        Item.objects.select_for_update().get(
            pk=reference.item_id
        )

        booking = Booking.objects.select_for_update().get(
            pk=booking_id,
        )

        dispute = get_object_or_404(
            Dispute.objects.select_for_update(),
            booking=booking,
        )

        if dispute.status != Dispute.Status.OPEN:
            raise ValidationError({
                "detail": "This dispute is already resolved."
            })

        if not booking.dispute_open or booking.status not in (
            Booking.Status.PENDING,
            Booking.Status.CONFIRMED,
        ):
            raise ValidationError({
                "detail": "Booking is not in a disputable state."
            })

        payment = MockPayment.objects.select_for_update().get(
            booking=booking,
        )

        if payment.state != MockPayment.State.HELD:
            raise ValidationError({
                "detail": "The demo payment is not held."
            })

        if resolution == "release":
            if timezone.localdate() <= booking.end_date:
                raise ValidationError({
                    "detail": "Release is available after the rental ends."
                })

            booking.status = Booking.Status.COMPLETED
            payment.state = MockPayment.State.RELEASED

        else:
            booking.status = Booking.Status.CANCELLED
            payment.state = MockPayment.State.CANCELLED

        booking.dispute_open = False
        booking.save(update_fields=[
            "status",
            "dispute_open",
        ])

        payment.save(update_fields=[
            "state",
            "updated_at",
        ])

        dispute.status = Dispute.Status.RESOLVED
        dispute.resolution = resolution
        dispute.resolution_note = note.strip()
        dispute.resolved_at = timezone.now()

        dispute.save(update_fields=[
            "status",
            "resolution",
            "resolution_note",
            "resolved_at",
        ])

        return Response(
            DisputeSerializer(
                dispute,
                context={"request": request},
            ).data
        )

class AdminDisputeListView(views.APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        disputes = (
            Dispute.objects
            .select_related(
                "booking",
                "booking__item",
                "reported_by",
            )
            .order_by("-created_at")
        )

        serializer = DisputeSerializer(
            disputes,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)