
from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from marketplace.models import (
    Booking,
    BookingConditionPhoto,
    Item,
)


class ConditionPhotoTests(APITestCase):

    def setUp(self):
        User = get_user_model()

        self.owner = User.objects.create(
            email="photo-owner@example.com",
            name="Owner",
        )

        self.renter = User.objects.create(
            email="photo-renter@example.com",
            name="Renter",
        )

        self.stranger = User.objects.create(
            email="photo-stranger@example.com",
            name="Stranger",
        )

        self.start = timezone.localdate() + timedelta(days=2)
        self.end = self.start + timedelta(days=1)

        self.item = Item.objects.create(
            owner=self.owner,
            title="Test MacBook",
            description="Laptop for rent",
            category="Electronics",
            price_per_day=12000,
            location="Almaty",
        )

        self.booking = Booking.objects.create(
            item=self.item,
            renter=self.renter,
            start_date=self.start,
            end_date=self.end,
            total_price=24000,
            status="confirmed",
        )

        self.url = (
            f"/api/bookings/{self.booking.id}/condition-photos/"
        )

        self.temp_media = TemporaryDirectory()
        self.storage_settings = override_settings(
            MEDIA_ROOT=self.temp_media.name,
            STORAGES={
                "default": {
                    "BACKEND": "django.core.files.storage.FileSystemStorage"
                },
                "staticfiles": {
                    "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
                },
            },
        )
        self.storage_settings.enable()
        self.addCleanup(self.storage_settings.disable)
        self.addCleanup(self.temp_media.cleanup)

    def make_image(self):
        buffer = BytesIO()
        Image.new("RGB", (20, 20), "blue").save(
            buffer,
            format="PNG",
        )

        return SimpleUploadedFile(
            "condition.png",
            buffer.getvalue(),
            content_type="image/png",
        )

    def upload(self, stage):
        return self.client.post(
            self.url,
            {
                "stage": stage,
                "image": self.make_image(),
            },
            format="multipart",
        )

    def test_owner_uploads_before_photo(self):
        self.client.force_authenticate(self.owner)

        response = self.upload("before")

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(
            BookingConditionPhoto.objects.count(), 1
        )

    def test_renter_uploads_after_rental(self):
        self.client.force_authenticate(self.renter)

        with patch(
            "marketplace.booking_views.timezone.localdate",
            return_value=self.end,
        ):
            response = self.upload("after")

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["stage"], "after")

    def test_after_photo_cannot_be_uploaded_early(self):
        self.client.force_authenticate(self.renter)

        response = self.upload("after")

        self.assertEqual(response.status_code, 400)

    def test_stranger_cannot_access_photos(self):
        self.client.force_authenticate(self.stranger)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 404)

    def test_duplicate_before_photo_rejected(self):
        self.client.force_authenticate(self.owner)

        first = self.upload("before")
        second = self.upload("before")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)

    def test_renter_can_view_owner_photo(self):
        self.client.force_authenticate(self.owner)

        uploaded = self.upload("before")
        self.assertEqual(uploaded.status_code, 201)

        self.client.force_authenticate(self.renter)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["stage"], "before")
