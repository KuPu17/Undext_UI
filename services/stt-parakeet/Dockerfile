FROM nvidia/cuda:12.1.1-runtime-ubuntu22.04

RUN apt-get update && apt-get install -y python3 python3-pip ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY app.py .

RUN pip3 install --no-cache-dir \
    fastapi uvicorn[standard] numpy \
    faster-whisper

ENV USE_WHISPER_FALLBACK=1
ENV WHISPER_DEVICE=cuda
ENV PORT=8000

EXPOSE 8000
CMD ["python3", "app.py"]
