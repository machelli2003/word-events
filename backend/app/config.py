from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    mongodb_uri: str
    db_name: str = "word_events"
    jwt_secret: str = Field(min_length=32)
    site_url: str = "http://localhost:5173"

    admin_name: str = "Administrator"
    admin_email: str = ""
    admin_password: str = ""

    paystack_secret_key: str = ""
    paystack_url: str = "https://api.paystack.co"
    cloudinary_url: str = ""
    brevo_api_key: str = ""
    email_from: str = ""

    @property
    def secure(self) -> bool:
        return self.site_url.startswith("https://")


config = Config()
