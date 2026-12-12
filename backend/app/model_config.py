"""Server-only model profiles. Expose an explicit allowlist to the browser."""
import os
from dataclasses import dataclass, field

FLASH_MODEL = "deepseek-ai/DeepSeek-V4-Flash"
SILICONFLOW = "https://api.siliconflow.cn/v1"
DEFAULT_ENDPOINT = "https://api.openai.com/v1"
# First answer, at most one catalogue lookup and one correction.
MAX_CALLS = 3


@dataclass(frozen=True)
class ModelConfig:
    provider: str
    model: str
    endpoint: str
    key: str = field(repr=False)
    format: str = "json_schema"
    temperature: str = ""
    remote: bool = True
    flash: bool = False

    def validate(self):
        if not self.model:
            return
        if not self.key:
            variable = "SILICONFLOW_API_KEY" if self.flash else "OPENAI_API_KEY"
            raise ValueError(f"请在服务端设置 {variable}，然后重启 API 和后台任务。")
        if self.format not in {"json_schema", "json_object"}:
            raise ValueError("模型输出格式必须是 json_schema 或 json_object。")
        if self.temperature:
            try:
                if not 0 <= float(self.temperature) <= 2:
                    raise ValueError
            except ValueError:
                raise ValueError("请将模型温度设为 0 到 2 之间的数值。") from None

    def public(self, embeddings):
        try:
            self.validate()
            configured = True
        except ValueError:
            configured = False
        return {"provider": self.provider, "model": self.model or None,
                "configured": configured, "remote": self.remote,
                "embeddings": bool(self.model and embeddings), "maxCallsPerBatch": MAX_CALLS}


def model_config():
    profile = os.getenv("STUDYLOOP_PROVIDER", "compatible").strip().lower()
    if profile == "siliconflow":
        # Never send this dedicated credential to a configurable base URL.
        return ModelConfig("硅基流动", FLASH_MODEL, SILICONFLOW,
                           os.getenv("SILICONFLOW_API_KEY", "").strip(), "json_object", "0.1", flash=True)
    if profile not in ("local", "compatible"):
        raise ValueError("未知的 STUDYLOOP_PROVIDER，请检查服务端配置。")
    model = os.getenv("STUDYLOOP_MODEL", "").strip()
    if not model:
        return ModelConfig("本地规则", "", "", "", remote=False)
    endpoint = (os.getenv("OPENAI_BASE_URL") or DEFAULT_ENDPOINT).strip().rstrip("/")
    local = profile == "local" and endpoint == "http://model:8081/v1"
    return ModelConfig("本机模型" if local else "兼容接口", model, endpoint,
                       os.getenv("OPENAI_API_KEY", "").strip(),
                       os.getenv("STUDYLOOP_MODEL_FORMAT", "json_schema"),
                       os.getenv("STUDYLOOP_MODEL_TEMPERATURE", ""), remote=not local)
