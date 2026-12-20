from django.db import models

class Ticket(models.Model):
    id = models.SlugField(primary_key=True, max_length=60)
    title = models.CharField(max_length=120)
    location = models.CharField(max_length=120)
    description = models.TextField()
    version = models.PositiveIntegerField(default=0)

class Event(models.Model):
    ticket = models.ForeignKey(Ticket, related_name="events", on_delete=models.CASCADE)
    event_id = models.UUIDField()
    actor = models.CharField(max_length=64)
    kind = models.CharField(max_length=12)
    status = models.CharField(max_length=20)
    note = models.CharField(max_length=500)
    base_version = models.PositiveIntegerField()
    version = models.PositiveIntegerField()

    class Meta:
        ordering = ["version"]
        constraints = [
            models.UniqueConstraint(fields=["ticket", "event_id"], name="unique_ticket_event_id"),
            models.UniqueConstraint(fields=["ticket", "version"], name="unique_ticket_version"),
        ]

class ContinuityCommit(models.Model):
    scenario_id = models.SlugField(primary_key=True, max_length=60)
    version = models.PositiveIntegerField(default=0)
    plan = models.JSONField(null=True, default=None)
