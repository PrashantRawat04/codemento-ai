from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "CodeMento API"
    environment: str = "development"
    api_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./codemento.db"
    frontend_origin: str = "http://localhost:5173"
    judge0_base_url: str = ""
    judge0_api_key: str = ""
    judge0_rapidapi_host: str = ""
    judge0_auth_header: str = "X-Auth-Token"
    judge0_wait: bool = True
    judge0_timeout_seconds: int = 25
    gemini_api_key: str = ""
    gemini_fallback_model: str = "gemini-3.5-flash-lite"
    session_secret: str = "local-development-secret-change-before-deploying"
    session_cookie_secure: bool = False
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    auth_rate_limit_enabled: bool = True
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_api_url: str = "https://generativelanguage.googleapis.com/v1beta/models"
    max_code_chars: int = 20000
    rag_enabled: bool = True
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    rag_index_path: str = ".cache/rag/faiss"
    embedding_query_prefix: str = "Represent this sentence for searching relevant passages:"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def email_configured(self) -> bool:
        return bool(
            self.smtp_host
            and self.smtp_username
            and self.smtp_password
            and self.smtp_from_email
            and not (self.smtp_use_ssl and self.smtp_use_tls)
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
