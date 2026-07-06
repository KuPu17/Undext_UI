# Dev scripts

## mic_tester.py

Streams live microphone PCM to an STT WebSocket (default `ws://localhost:8001/ws/stream`).

```bash
pip install websockets sounddevice
python mic_tester.py
```

## test_pipeline.py

Simulates audio chunks + PAUSE/END_OF_SPEECH against STT without a microphone.

```bash
pip install websockets
python test_pipeline.py
```
