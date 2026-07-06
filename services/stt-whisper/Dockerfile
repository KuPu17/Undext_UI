# Start with the official NVIDIA CUDA runtime image
FROM nvidia/cuda:12.1.1-cudnn8-runtime-ubuntu22.04

# Prevent interactive prompts during apt installations
ENV DEBIAN_FRONTEND=noninteractive

# 1. Install Python, pip, and core build tools
RUN apt-get update && apt-get install -y \
    python3.10 \
    python3-pip \
    python3-dev \
    build-essential \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Set the working directory
WORKDIR /app

# 2. Upgrade pip to the latest version (fixes wheel resolution issues)
RUN pip3 install --no-cache-dir --upgrade pip

# 3. Install Python dependencies with --no-cache-dir to prevent RAM exhaustion
RUN pip3 install --no-cache-dir fastapi uvicorn websockets faster-whisper

# Copy your FastAPI script into the container
COPY app.py /app/app.py

# 4. PRE-BAKE THE MODEL
RUN python3 -c "from faster_whisper import WhisperModel; WhisperModel('large-v3-turbo', device='cpu')"

EXPOSE 8000

CMD ["python3", "app.py"]