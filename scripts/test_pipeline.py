import asyncio
import websockets
import json

async def simulate_dictation():
    url = "ws://localhost:8001/ws/stream"
    print(f"Connecting to GPU worker at {url}...")
    
    async with websockets.connect(url) as ws:
        print("Connected successfully! Starting simulation...")
        
        # 1. Simulate user speaking sentence 1 (sending dummy audio bytes)
        print("\n[Client] Speaking sentence 1... (sending audio chunks)")
        for _ in range(10):
            await ws.send(b'\x00' * 3200) # Sending 100ms blocks of blank sound
            await asyncio.sleep(0.1)
            
        # 2. Simulate the user taking a breath (VAD triggers PAUSE)
        print("[Client] User paused to think. Sending b'PAUSE' flag...")
        await ws.send(b"PAUSE")
        
        # Catch the server's commit response and thoughts unblocker suggestions
        response = await ws.recv()
        print(f"[Server Response]: {json.loads(response)}")
        
        # 3. Simulate user speaking sentence 2
        print("\n[Client] Speaking sentence 2... (sending audio chunks)")
        for _ in range(15):
            await ws.send(b'\x00' * 3200)
            await asyncio.sleep(0.1)
            
        # 4. Simulate user hitting 'Enter' (Master Switch closes session)
        print("[Client] User pressed Enter! Sending b'END_OF_SPEECH'...")
        await ws.send(b"END_OF_SPEECH")
        
        # Catch the final finalized sentence string
        final_response = await ws.recv()
        print(f"[Server Final Response]: {json.loads(final_response)}")

if __name__ == "__main__":
    asyncio.run(simulate_dictation())