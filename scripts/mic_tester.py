import asyncio
import websockets
import sounddevice as sd
import sys

# Audio format configurations for Whisper
SAMPLING_RATE = 16000
CHANNELS = 1


async def main():
    url = "ws://localhost:8001/ws/stream"

    try:
        async with websockets.connect(url) as ws:
            print("\n🎙️ Connected to Whisper Container!")
            print("🔊 Speak naturally. The mic is streaming live audio chunks...")
            print("-" * 60)
            print("⌨️ CONTROLS:")
            print("   -> Press [ENTER] to fake a pause")
            print("   -> Type 'q' and press [ENTER] to stop dictation")
            print("-" * 60)

            loop = asyncio.get_running_loop()
            audio_queue = asyncio.Queue()

            # Audio callback runs in a background thread
            def audio_callback(indata, frames, time, status):
                if status:
                    print(status, file=sys.stderr)

                # RawInputStream provides a cffi buffer
                audio_bytes = bytes(indata)

                loop.call_soon_threadsafe(
                    audio_queue.put_nowait,
                    audio_bytes
                )

            # Open microphone stream
            audio_stream = sd.RawInputStream(
                samplerate=SAMPLING_RATE,
                channels=CHANNELS,
                dtype="int16",
                callback=audio_callback,
            )

            async def send_audio_task():
                with audio_stream:
                    while True:
                        chunk = await audio_queue.get()
                        await ws.send(chunk)

            async def receive_responses_task():
                try:
                    async for message in ws:
                        print(f"\n✨ [Server Output]: {message}")

                except websockets.exceptions.ConnectionClosed:
                    print("\n🔌 Connection closed by server.")

            async def keyboard_control_task():
                while True:
                    user_input = await loop.run_in_executor(
                        None,
                        input
                    )

                    if user_input.strip().lower() == "q":
                        print(
                            "\nStopping dictation... Getting final clean text..."
                        )
                        await ws.send(b"END_OF_SPEECH")
                        break

                    print(
                        "\n[VAD Trigger] Simulated a pause. "
                        "Processing current sentence..."
                    )
                    await ws.send(b"PAUSE")

            await asyncio.gather(
                send_audio_task(),
                receive_responses_task(),
                keyboard_control_task(),
                return_exceptions=True,
            )

    except ConnectionRefusedError:
        print(
            "❌ Could not connect to ws://localhost:8000\n"
            "Make sure your FastAPI/Whisper server is running."
        )

    except Exception as e:
        print(f"❌ Error: {e}")


if __name__ == "__main__":
    asyncio.run(main())