import os
import json
from pydantic import BaseModel
from typing import Optional

CONFIG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sandbox_config.json")

class ProviderSettings(BaseModel):
    provider: str = "mock"  # mock, ollama, gemini, openai, anthropic
    api_key: Optional[str] = ""
    base_url: Optional[str] = ""
    slm_model: str = "llama3.2"
    llm_model: str = "llama3"

def load_config() -> ProviderSettings:
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, "r") as f:
                data = json.load(f)
                return ProviderSettings(**data)
        except Exception:
            pass
    return ProviderSettings()

def save_config(settings: ProviderSettings):
    with open(CONFIG_FILE, "w") as f:
        json.dump(settings.model_dump(), f, indent=4)
