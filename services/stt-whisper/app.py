import io
import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from faster_whisper import WhisperModel
import uvicorn
import re
import numpy as np

app = FastAPI()

print("Loading Whisper Turbo on CPU...")
# Configured for CPU testing with int8
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
print("Model loaded successfully.")

def clean_raw_text(text: str) -> str:
    text = re.sub(r'\b(uh|um|hmm)\b', '', text, flags=re.IGNORECASE)
    text = re.sub(r'\b(\w+)(?:\s+\1\b)+', r'\1', text, flags=re.IGNORECASE)
    return text.strip()

async def fetch_llm_suggestions(context_text: str):
    return ["Tell me more about", "What happens next?", "For example,"]

@app.websocket("/ws/stream")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    cumulative_text = ""
    active_audio_chunk = bytearray()

    try:
        while True:
            data = await websocket.receive_bytes()
            
            if data == b"PAUSE":
                if len(active_audio_chunk) > 0:
                    # 1. Convert raw 16-bit PCM bytes into a NumPy array
                    # Mics capture int16 samples; we normalize them to float32 between -1.0 and 1.0
                    audio_np = np.frombuffer(active_audio_chunk, dtype=np.int16).astype(np.float32) / 32768.0
                    
                    # 2. Feed the raw array straight into Whisper (Bypasses 'av' container parsing)
                    segments, _ = model.transcribe(audio_np, language="en", initial_prompt="...")
                    sentence = "".join([segment.text for segment in segments])
                    
                    clean_sentence = clean_raw_text(sentence)
                    if clean_sentence:
                        cumulative_text += " " + clean_sentence
                    
                    active_audio_chunk.clear()
                    
                    suggestions = await fetch_llm_suggestions(cumulative_text.strip())
                    await websocket.send_json({
                        "type": "commit", 
                        "text": cumulative_text.strip(),
                        "suggestions": suggestions
                    })
                    
            elif data == b"END_OF_SPEECH":
                if len(active_audio_chunk) > 0:
                    audio_np = np.frombuffer(active_audio_chunk, dtype=np.int16).astype(np.float32) / 32768.0
                    segments, _ = model.transcribe(audio_np, language="en", initial_prompt="...")
                    final_words = clean_raw_text("".join([segment.text for segment in segments]))
                    if final_words:
                        cumulative_text += " " + final_words
                
                await websocket.send_json({
                    "type": "final", 
                    "text": cumulative_text.strip()
                })
                break
                
            else:
                # Append raw incoming audio PCM bytes
                active_audio_chunk.extend(data)
                
    except WebSocketDisconnect:
        print("Client disconnected cleanly.")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)