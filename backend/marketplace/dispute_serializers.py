
from rest_framework import serializers

from marketplace.models import Dispute
from marketplace.serializers import PhotoField


class DisputeSerializer(serializers.ModelSerializer):
    evidence = PhotoField(required=False, allow_null=True)
    reported_by = serializers.IntegerField(
        source="reported_by_id",
        read_only=True,
    )

    class Meta:
        model = Dispute
        fields = (
            "id",
            "booking",
            "reported_by",
            "reason",
            "description",
            "evidence",
            "status",
            "resolution",
            "resolution_note",
            "created_at",
            "resolved_at",
        )
        read_only_fields = (
            "id",
            "booking",
            "reported_by",
            "status",
            "resolution",
            "resolution_note",
            "created_at",
            "resolved_at",
        )

    def validate_description(self, value):
        value = value.strip()

        if len(value) < 10:
            raise serializers.ValidationError(
                "Please describe the issue in at least 10 characters."
            )

        if len(value) > 2000:
            raise serializers.ValidationError(
                "Description must not exceed 2000 characters."
            )

        return value
