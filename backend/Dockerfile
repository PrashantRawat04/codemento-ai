FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt ./requirements.txt
COPY requirements-rag.txt ./requirements-rag.txt
COPY requirements-base.txt ./requirements-base.txt
ARG INSTALL_RAG=true
RUN if [ "$INSTALL_RAG" = "true" ]; then pip install --no-cache-dir -r requirements-rag.txt; else pip install --no-cache-dir -r requirements-base.txt; fi
COPY app ./app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
