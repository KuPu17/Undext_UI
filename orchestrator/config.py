from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "0.0.0.0"
    port: int = 8000

    # Remote STT (local Whisper default on 8001, or AWS WSS URL)
    stt_url: str = "ws://127.0.0.1:8001/ws/stream"
    stt_api_key: str | None = None

    # Bedrock (optional — stub used when llm_stub=true)
    llm_stub: bool = True
    aws_region: str = "us-east-1"
    bedrock_model_id: str = "anthropic.claude-3-5-sonnet-20241022-v2:0"

    output_dir: str = "output"
    sample_rate: int = 16000


settings = Settings()
