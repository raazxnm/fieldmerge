from django.urls import path, re_path
from . import views
from . import continuity

urlpatterns = [
    path("", views.index),
    path("index.html", views.index),
    path("healthz", views.health),
    path("api/continuity/", continuity.continuity),
    path("api/continuity/confirm/", continuity.confirm),
    path("api/tickets/", views.tickets),
    path("api/tickets/<slug:ticket_id>/events/", views.add_event),
    path("assets/<str:name>", views.assets),
    re_path(r"^(?P<name>sw\.js|manifest\.webmanifest|fieldmark\.svg)$", views.pwa),
]
