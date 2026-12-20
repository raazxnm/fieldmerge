# Deploy FieldMerge on Render

FieldMerge ships as a Docker web service with Django, the production frontend build and PostgreSQL. Deploy only the fictional demo. The in-app roles do not protect data or privileged actions.

1. Push the unzipped project's contents to a Git repository you own. Keep the Dockerfile at the repository root, and exclude `.venv`, database files, `node_modules` and local secrets.
2. In Render, create a **PostgreSQL** database and a **Web Service** in the same region. Connect the repository to the web service, choose **Docker**, and point it at the root Dockerfile. Leave Docker Command unset so the image uses its normal entrypoint.
3. Add these web-service environment variables (not to Git):
   - `DEBUG=0`
   - `DJANGO_SECRET_KEY`: a new private random secret. Generate one locally with `python3 -c 'import secrets; print(secrets.token_urlsafe(50))'`.
   - `DATABASE_URL`: the database's **Internal Database URL**.
   - `SEED_DEMO=1`: enable fictional demo seeding when the container starts. Do not use this flag for real data.
   - `DJANGO_ALLOWED_HOSTS`: optional comma-separated host names, without schemes; the Render service hostname is added automatically. Include your custom host if using one.
   - `DJANGO_CSRF_TRUSTED_ORIGINS`: optional comma-separated origins, including `https://`, if requests come from a different trusted origin. The normal frontend and API use the same origin.
4. Set **Health Check Path** to `/healthz`. The container reads Render's `PORT` and runs database migrations at startup. Check the deploy logs for startup and migration errors.
5. Open the HTTPS service URL and run the two-device walkthrough in the README. Verify `/healthz` returns success. For 1.1, also run the [Class continuity walkthrough](CONTINUITY.md) against a new demo database. A confirmed demo plan should survive reload; it does not reserve rooms or send notifications. If you use an external domain, check it separately. A healthy endpoint does not by itself prove offline sync works. The browser must use the deployed HTTPS URL for service-worker support.

## Hosting trade-offs

A SQLite file on Render's ephemeral filesystem is not durable across restarts or redeploys; configure PostgreSQL, even for a demo where audit history matters. Free web services can spin down while idle, so open the site before a presentation. Render's free PostgreSQL databases expire after 30 days; pick a durable paid plan if the project needs to stay online past the demo period. Pricing and limits may change. Consult Render's [Docker deployment](https://render.com/docs/docker), [PostgreSQL connection](https://render.com/docs/postgresql-creating-connecting), [health checks](https://render.com/docs/health-checks), and [free plan limits](https://render.com/docs/free).
