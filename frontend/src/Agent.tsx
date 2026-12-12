import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { SlidersHorizontal } from "lucide-react";
import { request } from "./api";
import type { AgentConfig } from "./types";
import { Dialog, ErrorBox } from "./ui";

const AgentContext = createContext<{
  config: AgentConfig | null;
  failed: boolean;
  open: () => void;
  refresh: () => void;
} | null>(null);

export function useAgent() {
  return useContext(AgentContext)!;
}

export function dataNotice(config: AgentConfig) {
  if (!config.configured) return "模型配置不完整，请先检查服务端设置。";
  if (!config.model) return "使用本地规则整理，不调用模型。";
  const model = config.remote
    ? `文件文字和本课候选知识点名称会发送给${config.provider}。`
    : "模型在本机处理文件文字和本课候选知识点名称。";
  return config.embeddings
    ? model + "嵌入服务还会收到资料片段、知识点名称和摘要。"
    : model;
}

export function AgentProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [revision, setRevision] = useState(0);

  function refresh() {
    setConfig(null);
    setFailed(false);
    setRevision((n) => n + 1);
  }

  useEffect(() => {
    let current = true;
    request<AgentConfig>("/agent").then(
      (value) => current && setConfig(value),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [revision]);

  function open() {
    refresh();
    setVisible(true);
  }

  return (
    <AgentContext.Provider value={{ config, failed, open, refresh }}>
      {children}
      {visible && (
        <Dialog title="模型配置" onClose={() => setVisible(false)}>
          {failed ? (
            <ErrorBox message="无法读取服务端配置。" retry={refresh} />
          ) : !config ? (
            <p role="status">正在读取配置…</p>
          ) : (
            <div className="agent-info">
              <div className="agent-service">
                <strong>{config.provider}</strong>
                <small>{!config.configured ? "待配置" : config.model ? "已配置" : "已启用"}</small>
              </div>
              {config.model && (
                <>
                  <div className="agent-model">{config.model}</div>
                  <small>
                    每批最多调用模型 {config.maxCallsPerBatch} 次 · 嵌入检索
                    {config.embeddings ? "已启用" : "未启用"}
                  </small>
                </>
              )}
              <p>{dataNotice(config)}</p>
              <small>此配置对所有课程生效。修改后，已整理的文件不会自动重跑。</small>
            </div>
          )}
          <details className="agent-setup" open={!!config && (!config.model || !config.configured)}>
            <summary>如何配置硅基流动</summary>
            <p>在服务器项目根目录的 <code>.env</code> 中设置以下两项，密钥只保存在服务器上。</p>
            <code>STUDYLOOP_PROVIDER=siliconflow<br />SILICONFLOW_API_KEY=你的密钥</code>
            <p>运行 <code>docker compose up -d</code> 后刷新页面。</p>
          </details>
        </Dialog>
      )}
    </AgentContext.Provider>
  );
}

export function AgentButton() {
  const { open } = useAgent();
  return (
    <button className="text-action agent-link" onClick={open} aria-haspopup="dialog">
      <SlidersHorizontal size={16} />
      模型配置
    </button>
  );
}
