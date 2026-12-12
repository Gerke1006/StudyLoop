# StudyLoop 界面规范

## 打开课程

右上角「新建课程」打开建课表单。首次使用显示建课提示，已有课程按创建顺序排成纯色泡泡，泡泡内显示课名、资料数和知识点数。点击进入该课的全图。窄屏错开排列，长课名最多显示三行，完整名称保留在按钮提示中。

工作台分为知识图谱、知识清单和资料库，图和清单共用详情栏。窄屏把侧栏放到画布下面。按 Escape 先关闭详情，再按一次收起放大的画布。

## 纯色泡泡

- 首页和知识图共用 `BubbleButton`。蓝、薄荷绿、淡黄和浅紫只区分相邻泡泡，熟悉度与重要性看清单中的实际数值。跨主题知识点有虚线外圈和「关联」文字。点击弧线或线上的按钮可阅读与纠正关系。
- 鼠标滑过时，泡泡往指针方向轻微拉伸，离开后回弹。外层按钮和连线锚点保持原位，避免在边缘反复触发。触屏按下有挤压反馈。
- 点有下级的泡泡，外皮收紧后破开，子泡泡从原处散开，停稳时显示文字与连线。点最小知识点直接看原文。返回恢复刚才的视角。键盘进入时聚焦首个子节点，返回时聚焦原节点。
- 开启系统的「减少动态效果」时直接切换，不播放破裂和回弹。验收时分别检查悬停、快速双击、键盘进退、手机布局与减弱动效。

## 维护位置

颜色、字体、间距和圆角集中在 `frontend/src/tokens.css`。品牌、对话框、空态和错误提示放在 `ui.tsx`。课程首页用 `library.css`，共用控件与工作台用 `style.css`。泡泡运动由 `bubbleMotion.ts` 和 `graph-motion.css` 管理，`bubbleLayout.ts` 计算泡泡间距，外围泡泡按内圈实际半径向外避让。`bubbleLinks.ts` 计算连线。静止后停止逐帧计算。

全站使用霞鹜文楷 Regular（400），中英文、数字和标点共用一套字体。`wenkai.css` 按字符范围分包，首页预载核心字形，其余按需请求。保留字形覆盖顺序，避免在首屏加载全部字体。未覆盖的字回退到系统字体。

## 参考和许可

参考 [ExamCrafts](https://examcrafts.com/subjects?tab=kaoyan) 的课程入口、[Osmos](https://www.osmos-game.com/) 的惯性反馈和 [Mini Metro](https://dinopoloclub.com/games/mini-metro/) 的简洁连线。标志和动效独立制作。

[React Flow](https://github.com/xyflow/xyflow/blob/main/LICENSE)、React 和 Vite 使用 MIT 许可。[Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) 的许可包含 ISC 及源自 Feather 的 MIT 条款。

字体取自 [霞鹜文楷 v1.530](https://github.com/lxgw/LxgwWenKai/releases/tag/v1.530)，使用 fontTools 分包并更名为 StudyLoop WenKai。随项目分发[原作者版权声明与 SIL OFL 1.1 许可](frontend/public/fonts/LICENSE-lxgw-wenkai.txt)。
