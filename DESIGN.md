# StudyLoop 界面规范

## 打开课程

右上角「新建课程」打开建课表单。自己的课排在示例前，整张卡片都能点。示例用原创天文台插画作封面，「探索知识图」打开全图。下面的主题泡泡直达对应分支，右侧「知识清单」打开列表。手机上主题排成两列，封面省去数量，给标题和操作留出空间。

工作台分为知识图谱、知识清单和资料库，图和清单共用详情栏。窄屏把侧栏放到画布下面。按 Escape 先关闭详情，再按一次收起放大的画布。

## 纯色泡泡

- 同一个 `BubbleButton` 用在首页和知识图。蓝、薄荷绿、淡黄和浅紫只区分相邻泡泡，熟悉度与重要性看清单中的实际数值。跨主题知识点有虚线外圈和「关联」文字。点击弧线或线上的按钮可阅读与纠正关系。
- 鼠标滑过时，泡泡往指针方向轻微拉伸，离开后回弹。外层按钮和连线锚点保持原位，避免在边缘反复触发。触屏按下有挤压反馈。
- 点有下级的泡泡，外皮收紧后破开，子泡泡从原处散开，停稳时显示文字与连线。点最小知识点直接看原文。返回恢复刚才的视角。键盘进入时聚焦首个子节点，返回时聚焦原节点。
- 开启系统的「减少动态效果」时直接切换，不播放破裂和回弹。验收时分别检查悬停、快速双击、键盘进退、手机布局与减弱动效。

## 维护位置

颜色、字体、间距和圆角集中在 `frontend/src/tokens.css`。品牌、对话框、空态和错误提示放在 `ui.tsx`。课程首页用 `library.css`，共用控件与工作台用 `style.css`。泡泡运动由 `bubbleMotion.ts` 和 `graph-motion.css` 管理，连线避让计算在 `bubbleLinks.ts`。静止后停止逐帧计算。

中文标题用细体 Noto Sans SC，品牌和英文标题用窄体 Barlow Condensed。两款字体自托管，按标题所需的字形裁剪。未收录的字使用系统字体。正文、文件名和原文使用常规字重，保证长段落易读。

## 参考和许可

参考 [ExamCrafts](https://examcrafts.com/subjects?tab=kaoyan) 的课程入口、[Osmos](https://www.osmos-game.com/) 的惯性反馈和 [Mini Metro](https://dinopoloclub.com/games/mini-metro/) 的简洁连线。插画、标志和动效独立制作。

[React Flow](https://github.com/xyflow/xyflow/blob/main/LICENSE)、React 和 Vite 使用 MIT 许可。[Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) 的许可包含 ISC 及源自 Feather 的 MIT 条款。

字体取自 Google Fonts 的 [Noto Sans SC](https://github.com/google/fonts/tree/d09e8d5f6625799e52fd953a339dac3b3f18683b/ofl/notosanssc) 与 [Barlow Condensed](https://github.com/google/fonts/tree/d09e8d5f6625799e52fd953a339dac3b3f18683b/ofl/barlowcondensed)，用 fontTools 裁剪并转为 WOFF2。仓库附带 [Noto Sans SC 许可](frontend/public/fonts/LICENSE-notosanssc.txt) 和 [Barlow Condensed 许可](frontend/public/fonts/LICENSE-barlowcondensed.txt)，均为 SIL Open Font License 1.1。
