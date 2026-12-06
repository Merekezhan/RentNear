
from rest_framework import serializers
from marketplace.models import BookingConditionPhoto
from marketplace.serializers import PhotoField


class BookingConditionPhotoSerializer(serializers.ModelSerializer):
    image = PhotoField()
    uploaded_by = serializers.IntegerField(
        source="uploaded_by_id",
        read_only=True,
    )

    class Meta:
        model = BookingConditionPhoto
        fields = (
            "id",
            "stage",
            "image",
            "uploaded_by",
            "created_at",
        )
        read_only_fields = (
            "id",
            "uploaded_by",
            "created_at",
        )
