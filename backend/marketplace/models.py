from django.conf import settings
from django.db import models


class Item(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="items",
    )
    title = models.CharField(max_length=200)
    description = models.TextField()
    category = models.CharField(max_length=100)
    price_per_day = models.DecimalField(max_digits=10, decimal_places=2)
    location = models.CharField(max_length=200)
    availability = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=models.Q(price_per_day__gte=0),
                name="item_price_non_negative",
            )
        ]

    def __str__(self):
        return self.title


class Booking(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CONFIRMED = "confirmed", "Confirmed"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    renter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="bookings",
    )
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name="bookings")
    start_date = models.DateField()
    end_date = models.DateField()
    dispute_open = models.BooleanField(default=False)
    total_price = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=models.Q(end_date__gte=models.F("start_date")),
                name="booking_end_on_or_after_start",
            )
        ]

    def __str__(self):
        return f"{self.item} ({self.start_date} to {self.end_date})"



class ItemImage(models.Model):
    item = models.ForeignKey(
        Item,
        on_delete=models.CASCADE,
        related_name="images",
    )

    image = models.ImageField(
        upload_to="items/%Y/%m/",
        max_length=500,
    )

    class Meta:
        ordering = ["id"]


class MockPayment(models.Model):
    class State(models.TextChoices):
        HELD = 'held', 'Held'
        RELEASED = 'released', 'Released'
        CANCELLED = 'cancelled', 'Cancelled'

    booking = models.OneToOneField(Booking, on_delete=models.PROTECT, related_name='payment')
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    state = models.CharField(max_length=20, choices=State.choices, default=State.HELD)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.CheckConstraint(check=models.Q(amount__gte=0), name='mock_payment_amount_non_negative')]


class BookingConditionPhoto(models.Model):
    class Stage(models.TextChoices):
        BEFORE = "before", "Before rental"
        AFTER = "after", "After rental"

    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="condition_photos",
    )

    stage = models.CharField(
        max_length=10,
        choices=Stage.choices,
    )

    image = models.ImageField(
        upload_to="booking_conditions/%Y/%m/",
        max_length=500,
    )

    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["booking", "stage"],
                name="unique_booking_condition_stage",
            )
        ]
        ordering = ["created_at"]


class Dispute(models.Model):

    class Reason(models.TextChoices):
        DAMAGED = "damaged", "Item damaged"
        NOT_AS_DESCRIBED = "not_as_described", "Not as described"
        NOT_RETURNED = "not_returned", "Item not returned"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        RESOLVED = "resolved", "Resolved"

    class Resolution(models.TextChoices):
        RELEASE = "release", "Release mock payment"
        REFUND = "refund", "Cancel mock payment"

    booking = models.OneToOneField(
        Booking,
        on_delete=models.PROTECT,
        related_name="dispute",
    )

    reported_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="reported_disputes",
    )

    reason = models.CharField(
        max_length=30,
        choices=Reason.choices,
    )

    description = models.TextField()

    evidence = models.ImageField(
        upload_to="disputes/%Y/%m/",
        max_length=500,
        blank=True,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
    )

    resolution = models.CharField(
        max_length=20,
        choices=Resolution.choices,
        blank=True,
    )

    resolution_note = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    resolved_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    def __str__(self):
        return f"Dispute #{self.id} — Booking #{self.booking_id}"
