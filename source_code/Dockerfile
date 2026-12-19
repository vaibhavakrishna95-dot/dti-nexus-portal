FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends openjdk-21-jdk-headless \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN javac java_engine/DtiAnalyticsServer.java

ENV PORT=8080
EXPOSE 8080

CMD ["sh", "-c", "java -cp java_engine DtiAnalyticsServer & exec gunicorn --bind 0.0.0.0:$PORT --workers 2 --threads 4 app:app"]
