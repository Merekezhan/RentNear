
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from marketplace.models import (
    Item,
    Booking,
    MockPayment,
    Dispute,
)


class DisputeTests(APITestCase):

    def setUp(self):
        User = get_user_model()

        self.owner = User.objects.create(
            email="dispute-owner@example.com",
            name="Owner",
        )
        self.renter = User.objects.create(
            email="dispute-renter@example.com",
            name="Renter",
        )
        self.stranger = User.objects.create(
            email="dispute-stranger@example.com",
            name="Stranger",
        )
        self.admin = User.objects.create(
            email="dispute-admin@example.com",
            name="Admin",
            is_staff=True,
        )

        self.item = Item.objects.create(
            owner=self.owner,
            title="Test Laptop",
            description="Laptop for rental",
            category="Electronics",
            price_per_day=12000,
            location="Almaty",
        )

        yesterday = timezone.localdate() - timedelta(days=1)

        self.booking = Booking.objects.create(
            item=self.item,
            renter=self.renter,
            start_date=yesterday,
            end_date=yesterday,
            total_price=12000,
            status="confirmed",
        )

        self.payment = MockPayment.objects.create(
            booking=self.booking,
            amount=12000,
            state="held",
        )

        self.url = f"/api/bookings/{self.booking.id}/dispute/"
        self.resolve_url = (
            f"/api/bookings/{self.booking.id}/resolve-dispute/"
        )

        self.payload = {
            "reason": "damaged",
            "description": "The laptop screen was damaged.",
        }

    def open_dispute(self):
        self.client.force_authenticate(self.renter)
        return self.client.post(
            self.url,
            self.payload,
            format="multipart",
        )

    def test_renter_creates_dispute(self):
        response = self.open_dispute()

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(Dispute.objects.count(), 1)

        self.booking.refresh_from_db()
        self.payment.refresh_from_db()

        self.assertTrue(self.booking.dispute_open)
        self.assertEqual(self.payment.state, "held")

    def test_duplicate_dispute_rejected(self):
        self.assertEqual(self.open_dispute().status_code, 201)

        second = self.open_dispute()

        self.assertEqual(second.status_code, 400)
        self.assertEqual(Dispute.objects.count(), 1)

    def test_stranger_cannot_open_dispute(self):
        self.client.force_authenticate(self.stranger)

        response = self.client.post(
            self.url,
            self.payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, 404)

    def test_owner_can_view_dispute(self):
        self.assertEqual(self.open_dispute().status_code, 201)

        self.client.force_authenticate(self.owner)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["reason"], "damaged")

    def test_admin_resolves_dispute(self):
        self.assertEqual(self.open_dispute().status_code, 201)

        self.client.force_authenticate(self.admin)

        response = self.client.post(
            self.resolve_url,
            {
                "resolution": "release",
                "resolution_note": "Evidence reviewed. Rental completed.",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)

        self.booking.refresh_from_db()
        self.payment.refresh_from_db()

        self.assertEqual(self.booking.status, "completed")
        self.assertFalse(self.booking.dispute_open)
        self.assertEqual(self.payment.state, "released")

        dispute = Dispute.objects.get(booking=self.booking)
        self.assertEqual(dispute.status, "resolved")

    def test_non_admin_cannot_resolve(self):
        self.assertEqual(self.open_dispute().status_code, 201)

        response = self.client.post(
            self.resolve_url,
            {
                "resolution": "refund",
                "resolution_note": "Requesting demo refund.",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_dispute_before_start_rejected(self):
        future_date = timezone.localdate() + timedelta(days=3)

        with patch(
            "marketplace.dispute_views.timezone.localdate",
            return_value=future_date - timedelta(days=1),
        ):
            self.booking.start_date = future_date
            self.booking.end_date = future_date
            self.booking.save(
                update_fields=["start_date", "end_date"]
            )
            response = self.open_dispute()

        self.assertEqual(response.status_code, 400)
