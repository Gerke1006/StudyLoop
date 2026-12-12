# StudyLoop

把课件、笔记和历年试卷放进同一门课，用可以点开的知识泡泡整理它们。点进一个大概念，中心展开子知识点，外围保留其他章节中与它们有关的概念。点击连线能读到一句关系说明，打开知识点能按文件核对资料原文。

![数据结构知识图中的层序遍历与队列](docs/knowledge-map.webp)

[查看课程首页预览](docs/course-library.webp)

## 启动与建课

安装并启动 Docker，下载仓库后在项目根目录执行：

```sh
docker compose up --build -d
```

打开 [本地 StudyLoop](http://127.0.0.1:8080)，点击右上角「新建课程」，输入课名。进入课程后点「导入资料」。首页只显示你创建的课程，点击课程泡泡进入知识图。上方截图使用自编测试数据。

课程按浏览器隔离。访问凭据保存在 HttpOnly Cookie 中，清除站点数据或更换浏览器后将无法直接访问原来的课程。

## 导入自己的资料

1. 新建课程，在资料库上传 PDF、PPTX、Markdown 或 UTF-8 文本。每份文件最大 20 MiB。后台显示处理状态，失败的文件可以单独重试。
2. 在图或清单中打开知识点。按来源拆分误合并的概念，改写或删除错误关系，给每个概念打 1–5 分。补传资料会保留已有评分和人工更正。
3. 上传往年试卷时选「试卷」。知识清单优先按不同试卷的覆盖数排序，再按题数排序。点开计数即可核对原题和修改归属。分支内同一份卷子只计一次。

### 配置课程整理 Agent

首页右上角的「模型配置」显示服务商、模型、是否启用嵌入检索，以及哪些资料会发往外部。这里的「已配置」只表示服务端填好了必要参数。连通性要以一次真实整理为准。

**硅基流动 + DeepSeek V4 Flash**。首次使用时，把 `.env.example` 复制成项目根目录下的 `.env`。已有文件只改下面两项，保留原来的端口和数据库配置。

```dotenv
STUDYLOOP_PROVIDER=siliconflow
SILICONFLOW_API_KEY=填入自己的密钥
```

执行 `docker compose up --build -d`，刷新页面。之前若在 `COMPOSE_FILE` 里加了 `compose.local-model.yaml`，切换到云端时移除这项覆盖。预设固定使用[硅基流动的接口](https://docs.siliconflow.cn/docs/api/chat-completions-post)和 `deepseek-ai/DeepSeek-V4-Flash`，无需再填兼容接口配置。密钥只放服务端，勿提交 `.env`，也不要分享展开后的 Compose 配置。

**在资料库看结果**。上传讲义会生成知识点和关系，上传试卷会给原题匹配考点。展开「整理记录」可以查看实际模型、批次、调用次数、查找和纠错次数。服务返回完整用量时也显示 token 总数。切换服务不会批量处理旧文件。单独点「重新整理」并确认，成功后才替换结果，同名知识点保留评分。旧文件可能没有运行记录。

- 云端会收到当前文件的文本片段和本课候选知识点名称。重试、更改文件类型和重新整理也会触发调用，按服务商规则计费。请只处理有权发送的内容。
- 默认 `STUDYLOOP_PROVIDER=compatible`。不填 `STUDYLOOP_MODEL` 时只按本地规则整理。接其他 Chat Completions 服务时填写 `STUDYLOOP_MODEL`、`OPENAI_BASE_URL`（到 `/v1`）和 `OPENAI_API_KEY`。输出格式可选 `json_schema` 或 `json_object`。
- 在 PostgreSQL 中可选配 `STUDYLOOP_EMBEDDING_MODEL`，通过 pgvector 查相似知识点。嵌入服务会收到文本片段、概念名和摘要。若地址与整理模型不同，需要单独设置 `STUDYLOOP_EMBEDDING_BASE_URL` 和 `STUDYLOOP_EMBEDDING_API_KEY`。

### Agent 怎么做决定

[编排逻辑](backend/app/agent.py)借鉴了 [LangGraph 的生成与复核流程](https://docs.langchain.com/oss/python/langgraph/workflows-agents)和 [Open Deep Research 的工具调用限制](https://github.com/langchain-ai/open_deep_research/blob/main/src/open_deep_research/deep_researcher.py)。每批单独处理，只有通过检查的概念才会带到下一批。

1. 先挑出本课可能相关的知识点。候选列表放不下全部名称时，Flash 可以调用一次只读工具，在本课目录里按关键词补查最多 12 个名称。
2. 模型提交概念、联系或题目归属。程序将编号换回原文，丢弃没有有效出处的引用。试卷优先匹配已有知识点。新增考点须在该题原文里出现，试卷不生成概念连线。漏掉的题目仍可人工分配考点。
3. JSON 无法使用或整批知识点都没有有效引用时，带着具体原因再生成一次。单批最多调用整理模型 3 次，鉴权、网络和额度错误不自动重试。长文件可能包含多批。能找到原文仍不代表模型解释一定正确，请对照原文判断。

文字 PDF 使用 pypdf，PPTX 使用 python-pptx。扫描 PDF 可在 `.env` 设置 `STUDYLOOP_OCR=1`，重新运行 `docker compose up --build -d` 安装并启用中英文 OCR。纯图片幻灯片可先导出成 PDF。

### 让资料留在本机

也可以用 CPU 在自己的电脑上运行模型。从 [Qwen 官方模型页](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/main) 下载 `qwen2.5-1.5b-instruct-q4_k_m.gguf`，保存为项目下的 `.models/studyloop.gguf`，再执行：

```sh
docker compose -f compose.yaml -f compose.local-model.yaml up --build -d
```

上传文本会由同一 Docker 网络内的 [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/docs/docker.md) 处理。模型端口不对外开放，小模型适合尝试流程；请对照原文检查它给出的概括和关联。

## 运行与维护

| 部分 | 实现 |
|---|---|
| 前端 | React、TypeScript、Vite、React Flow。设计变量和组件规则见 [DESIGN.md](DESIGN.md)。 |
| 后端 | FastAPI 接收请求，PostgreSQL 保存课程、整理结果和人工修正。Redis 和 Celery 处理导入与重试。 |
| 存储 | 默认将原件放在私有 Docker 卷，可通过 `S3_BUCKET` 等变量切换到私有 S3 兼容存储。 |
| 发布 | Nginx 同源提供页面和 API，GitHub Actions 运行后端测试、前端构建和无窗口浏览器验收。 |

服务器部署时先在 `.env` 设置随机数据库密码，再初始化数据库。默认只监听本机 8080，可接入已有 HTTPS 反向代理，启用 HTTPS 后设 `COOKIE_SECURE=1`。公开启用付费模型前，应在接入层设置访问范围和用量限制。定期一起备份 PostgreSQL 和原件。执行 `docker compose down` 会保留数据卷。

### 本地开发

在 `backend/` 使用 Python 3.12 的虚拟环境。默认使用 SQLite 和后台线程：

```sh
python -m pip install -r requirements.txt pytest
python -m uvicorn app.main:app --port 8000
```

在 `frontend/` 使用 Node.js 22.13 或以上版本：

```sh
npm ci
npm run dev
```

单独诊断资料可在 `backend/` 执行 `python -m app.extractor 讲义.md`，也可用 `--kind exam --known 知识点` 检查试卷。后端局部测试用 `python -m pytest tests/test_course_api.py -q`，前端规则测试用 `npm test`。在项目根目录运行以下浏览器检查。页面使用临时课程，截图写入 `output/snapshots/`，不会读取或修改你的资料。

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/snapshot.py --url http://127.0.0.1:8080
```

需要检查真实导入和后台队列时，在基础整理实例上运行 `python scripts/check_import.py --url http://127.0.0.1:8080`。它使用独立会话上传自编笔记和试卷，验证导入、重复文件、跨卷计数、删除和隔离。已启用模型的实例可加 `--model`，用一份自编并发控制讲义和两道题核对层级、关系依据与考点，同时打印实际调用统计。此检查会产生模型用量。

产品范围与验收见[工程计划](StudyLoop-产品与工程实施方案.md)。参与修改前请阅读[开发约束](AGENT.md)。
