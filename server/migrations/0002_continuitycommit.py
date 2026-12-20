from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("server", "0001_initial")]
    operations = [
        migrations.CreateModel(
            name="ContinuityCommit",
            fields=[
                ("scenario_id", models.SlugField(max_length=60, primary_key=True, serialize=False)),
                ("version", models.PositiveIntegerField(default=0)),
                ("plan", models.JSONField(default=None, null=True)),
            ],
        ),
    ]
