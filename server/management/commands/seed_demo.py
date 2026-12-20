from django.core.management.base import BaseCommand
from django.db import transaction
from server.models import Ticket

class Command(BaseCommand):
    help = "Create synthetic demo tickets if absent; never overwrite existing tickets or events."

    @transaction.atomic
    def handle(self, *args, **options):
        data = (
            ("fm-av-201", "Shared AV rack offline", "Central Teaching Wing",
             "Fictional tabletop outage affecting the Design workshop and Systems lecture. See the Continuity Desk for a mock schedule recovery plan."),
            ("fm-101", "Projector cuts out during class", "North Annex / Lecture Room 204",
             "The picture briefly returns after reseating the input, then drops again. Verify on a second source before closing."),
            ("fm-102", "Drinking-water tap not flowing", "Library Courtyard / Refill Point",
             "The refill point has intermittent flow. Verify that water runs for thirty seconds."),
            ("fm-103", "Loose stair handrail", "Innovation Hall / West Stairs",
             "The handrail shifts at its lower bracket. Keep the stair flagged until checked."),
        )
        for ident, title, location, description in data:
            Ticket.objects.get_or_create(id=ident, defaults=dict(
                title=title, location=location, description=description))
        self.stdout.write(self.style.SUCCESS("Four fictional demo tickets are ready. Existing data preserved."))
