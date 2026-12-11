# StudyLoop

把课件、笔记和历年试卷放进同一门课，用可以点开的知识泡泡整理它们。点进一个大概念，中心展开子知识点，外围保留其他章节中与它们有关的概念。点击连线能读到一句关系说明，打开知识点能按文件核对资料原文。

![操作系统示例课程中的知识泡泡和跨主题联系](docs/knowledge-map.webp)

[查看课程首页预览](docs/course-library.webp)

## 先体验示例

安装并启动 Docker，下载仓库后在项目根目录执行：

```sh
docker compose up --build -d
```

打开 [本地 StudyLoop](http://127.0.0.1:8080)，选择「探索知识图」，依次点开「锁 → 死锁」。外围的「一次性申请全部资源」来自资源分配章节。点开「死锁预防」可以看到两份自编资料的原文。设为 2 分，再到知识清单按熟悉度筛选。

每个浏览器拥有独立课程空间，示例也按浏览器复制，可以放心修改。身份保存在 HttpOnly Cookie 中，请保留该站点的浏览器数据。清除 Cookie 或更换设备会失去原空间的访问凭据。

## 导入自己的资料

1. 新建课程，在资料库上传 PDF、PPTX、Markdown 或 UTF-8 文本。每份文件最大 20 MiB。后台显示处理状态，失败的文件可以单独重试。
2. 在图或清单中打开知识点。按来源拆分误合并的概念，改写或删除错误关系，给每个概念打 1–5 分。补传资料会保留已有评分和人工更正。
3. 上传往年试卷时选「试卷」。知识清单优先按不同试卷的覆盖数排序，再按题数排序。点开计数即可核对原题和修改归属。分支内同一份卷子只计一次。

### 配置 AI 整理

将 `.env.example` 复制为 `.env`，填写模型服务的 `STUDYLOOP_MODEL`、`OPENAI_BASE_URL` 和 `OPENAI_API_KEY`，再执行 `docker compose up -d`。服务需支持 OpenAI 兼容的 Chat Completions，地址填到 `/v1` 这一层。默认使用 JSON Schema 约束输出；只支持 JSON 对象格式的提供商可设 `STUDYLOOP_MODEL_FORMAT=json_object`。启用模型后，上传资料的文本片段会交给所配置的服务。密钥留在服务端。

未配置模型时，示例可完整使用，新资料使用本地基础整理，依据标题、定义和文中出现的知识点生成结果。需要跨文件语义判断、自动撰写关系句时启用模型。在 PostgreSQL 模式中可另设 `STUDYLOOP_EMBEDDING_MODEL`，使用 pgvector 为模型找出相关候选概念。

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

单独诊断资料可在 `backend/` 执行 `python -m app.extractor 讲义.md`，也可用 `--kind exam --known 知识点` 检查试卷。后端局部测试用 `python -m pytest tests/test_course_api.py -q`，前端规则测试用 `npm test`。整体验收在项目根目录执行以下命令，截图写入 `output/snapshots/`：

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/snapshot.py --url http://127.0.0.1:8080
```

需要单独检查队列时，在基础整理实例上运行 `python scripts/check_import.py --url http://127.0.0.1:8080`。它使用独立会话上传自编笔记和试卷，验证导入、重复文件、跨卷计数、删除和隔离。已启用模型的实例可加 `--model`，改用一份并发控制讲义和两道题核对层级、关系依据与考点。

产品范围与验收见[工程计划](StudyLoop-产品与工程实施方案.md)。参与修改前请阅读[开发约束](AGENT.md)。
