FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Build-only values: collectstatic imports config/settings.py, which (since
# DJANGO_DEBUG is unset, i.e. false, at build time) now refuses to start
# without a real DJANGO_SECRET_KEY/DJANGO_ALLOWED_HOSTS (see settings.py).
# Neither value is used at runtime -- the real ones come from the
# container's actual environment -- so they're passed inline on this one
# RUN line rather than as an ENV/ARG, which would bake a key into the
# image and defeat that check for every later `docker run`.
RUN DJANGO_SECRET_KEY=build-only-unused-at-runtime DJANGO_ALLOWED_HOSTS=localhost \
    python manage.py collectstatic --noinput

EXPOSE 8000

CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3"]
