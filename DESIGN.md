# StudyLoop 界面规范

## 页面与操作

课程页把课名、新建入口和一门可探索的示例放在首屏。示例封面用原创处理器分层图呼应《操作系统》，知识点数和资料数读取实际数据。自己的课程使用等高卡片，整张卡片都能进入课程。工作台分为知识图谱、知识清单和资料库，图和清单共用详情栏。

课程入口参考了 [ExamCrafts 的科目选择页](https://examcrafts.com/subjects?tab=kaoyan) 的紧凑浮起导航、独立标题与卡片悬停反馈。鼠标悬停时卡片轻抬，获得键盘焦点时显示清晰外框；触屏无需悬停就能看到所有入口。

## 颜色、字体与素材

颜色、字体、圆角、阴影和共用间距放在 `frontend/src/tokens.css`。海军蓝是背景，较亮的蓝灰表面承载文字，冰蓝标记主操作。知识图用蓝、靛和青区分同层知识点，外围概念用淡紫虚线和文字同时标记。避免只用颜色解释状态。

课程大标题使用站酷庆科黄油体，品牌与英文标题使用 Chakra Petch。两个 WOFF2 文件自托管，总计约 87 KiB，只包含界面或示例需要的标题字形。自定义名称遇到未收录的字会使用系统中文字体。正文、文件名与原文保持系统无衬线字体，阅读段落使用宽松行高，页面不向外部字体服务发送请求。

## 组件与导航

品牌、对话框、空态和错误反馈集中在 `frontend/src/ui.tsx`；按钮、表单、面板和课程卡复用 `frontend/src/style.css`。切换工作台标签时，选中标记滑到新的位置。详情抽屉从右侧进入，可按 Escape 关闭。窄屏将图旁边的主题与来源移到画布下面。系统开启「减少动态效果」时保留选中、焦点和结构变化，省去过渡动作。

主泡泡碎开后，直接子节点在中间，关联知识点排在外围并标明主题。当前主题转入面包屑，点击连线或线上的图标能阅读与纠正关系。验收使用桌面、手机及减少动态效果三种设置，检查图层切换、回退、标签切换、资料阅读与评分保存。

## 使用许可

[React Flow](https://github.com/xyflow/xyflow/blob/main/LICENSE)、React 和 Vite 使用 MIT 许可。[Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) 的许可包含 ISC 及源自 Feather 的 MIT 条款。

两款字体按 SIL Open Font License 1.1 提供。仓库随带 [Chakra Petch 许可](frontend/public/fonts/LICENSE-chakrapetch.txt) 和 [站酷庆科黄油体许可](frontend/public/fonts/LICENSE-zcoolqingkehuangyou.txt)。字体文件取自 Google Fonts 的 [Chakra Petch SemiBold](https://github.com/google/fonts/tree/d09e8d5f6625799e52fd953a339dac3b3f18683b/ofl/chakrapetch) 与 [ZCOOL QingKe HuangYou Regular](https://github.com/google/fonts/tree/d09e8d5f6625799e52fd953a339dac3b3f18683b/ofl/zcoolqingkehuangyou)，通过 fontTools 裁剪字形并转为 WOFF2，保留原作者署名。
