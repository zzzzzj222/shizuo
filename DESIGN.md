---
name: 拾作
description: 以浅海绿导航和层叠封面呈现本地作品的 跨平台桌面资料库。
colors:
  green: "#007762"
  sea: "#006854"
  tint: "#d3ebe4"
  like: "#be374e"
  caution: "#82420b"
  caution-bg: "#fff4e5"
  dark-paper: "#132021"
  dark-wash: "#1b2c2d"
  dark-soft: "#243637"
  dark-line: "#375051"
  dark-ink: "#ecf6f3"
  dark-dim: "#b6cbca"
  dark-quiet: "#a9c0be"
  dark-sea: "#81e4cb"
  dark-green: "#5acbad"
  dark-tint: "#244c44"
  dark-like: "#ff96a4"
  dark-caution: "#ffcd92"
  dark-caution-bg: "#42301e"
  dark-action-ink: "#0c2723"
  dark-edge: "#60817d"
  ink: "#172e30"
  dim: "#52696b"
  quiet: "#596f71"
  paper: "#fff"
  wash: "#edf5f2"
  soft: "#f3f7f6"
  line: "#e1e9e6"
  badge: "#091e1eda"
  brand-ink: "#113d39"
  navigation-ink: "#364e50"
  navigation-current: "#035f50"
  primary-hover: "#006150"
  focus: "#208878"
  text-field-border: "#d6e3df"
  secondary-border: "#cddbd7"
  secondary-border-hover: "#a2c5bb"
  keycap-border: "#d6e1df"
  segment-active: "#174c45"
  segment-shade: "#17171722"
  image-edge: "#07372a0e"
  stack-middle: "#b6dcd4"
  meta-divider: "#829493"
  marked: "#e0fff5"
  file-generic: "#27716d"
  file-document-ground: "#e2ebfa"
  file-document: "#43669c"
  file-web: "#28625e"
  file-design-ground: "#eee7fc"
  file-design: "#6d56a5"
  file-code-ground: "#e4e6f0"
  file-code: "#444d6d"
  file-archive-ground: "#f4e7d3"
  file-archive: "#845d32"
  folder-ground: "#f7eddd"
  folder-tab: "#dca351"
  folder-front: "#ffc66f"
  folder-insert: "#fffbf5"
  modal-scrim: "#0929274a"
  secondary-scrim: "#11292830"
  nav-shadow: "#17171720"
  toggle-off: "#849894"
  compare-line-shade: "#171717a8"
  compare-control-shade: "#17171744"
  toast-ground: "#173936"
  browser-dots: "#9bb4ab"
  browser-mark: "#248775"
  browser-title: "#143f3a"
  excerpt: "#213c38"
typography:
  windows-body:
    fontFamily: '"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  windows-code:
    fontFamily: 'Consolas, monospace'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.7
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "27px"
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: "-.025em"
  dialog-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "17px"
    fontWeight: 610
    lineHeight: 1.5
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "15px"
    fontWeight: 590
    lineHeight: 1.47
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
  meta:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.6
  brand:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "23px"
    fontWeight: 680
    lineHeight: 1.25
  brand-compact:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "21px"
    fontWeight: 680
    lineHeight: 1.25
  empty-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "18px"
    fontWeight: 610
    lineHeight: 1.5
  file-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "16px"
    fontWeight: 630
    lineHeight: 1.45
  auxiliary:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.5
  keycap:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  underline: "2px"
  folder-inner: "4px"
  keycap: "5px"
  scan-button: "6px"
  tile-hit: "13px"
  web-miniature: "3cqw"
  thumbnail: "7px"
  plain: "8px"
  control: "9px"
  field: "10px"
  tray: "11px"
  cover: "12px"
  dialog: "18px"
spacing:
  caption: "4px"
  icon: "8px"
  adjacent: "10px"
  inset: "12px"
  control: "16px"
  gutter: "23px"
  row: "32px"
  margin: "34px"
components:
  button-primary:
    backgroundColor: "{colors.green}"
    textColor: "{colors.paper}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 16px"
  button-secondary-checked:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.sea}"
    rounded: "{rounded.control}"
  button-plain:
    textColor: "{colors.dim}"
    rounded: "{rounded.plain}"
    padding: "6px 8px"
  button-icon:
    textColor: "{colors.dim}"
    rounded: "{rounded.control}"
    size: "34px"
  search:
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    height: "37px"
    padding: "0 12px"
  note:
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "11px 12px"
  navigation:
    height: "40px"
    typography: "{typography.action}"
    rounded: "{rounded.field}"
    padding: "0 14px"
  navigation-active:
    backgroundColor: "{colors.tint}"
    rounded: "{rounded.field}"
  tray:
    textColor: "{colors.sea}"
    height: "44px"
    rounded: "{rounded.tray}"
    padding: "0 13px"
  tray-ready:
    backgroundColor: "{colors.green}"
    textColor: "{colors.paper}"
  badge:
    backgroundColor: "{colors.badge}"
    textColor: "{colors.paper}"
    rounded: "{rounded.thumbnail}"
    padding: "4px 8px"
  cover:
    rounded: "{rounded.cover}"
  caption:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    padding: "12px 2px 0"
  dialog:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
---

# Design System: 拾作

## Overview

**Creative North Star: "海港的叠帆"**

拾作用浅海绿分出导航，白色工作区留给作品。标志里交叠的帆面在多文件封面上变成两层微微错开的衬底，让人一眼看出哪件作品还有其他文件。

中文标题和日期贴近封面。切到列表后，缩略图、名称和操作排成一行，方便逐项查找。

**Key Characteristics:**
- 浅色侧栏承载分类，白色区域展示作品。
- 层叠封面和数量标记共同说明文件分组。
- 线性图标配合中文动作名称，计数使用等宽数字。

## Colors

玉绿用于主要操作和选择框，深海绿用于链接和当前视图，浅薄荷绿铺在选中的分类下。收藏的心形单独使用玫瑰红。需要处理的缺件、顺序冲突和保存错误用深褐色文字与浅杏色底，并附上可执行的操作。

墨绿黑承载标题和正文，蓝灰色承载日期及计数，较浅的灰绿用于分组名和输入提示。白底和浅海绿侧栏之间保留细分界，悬停行用雾白底色。封面上的白色数量压在半透明深色底上。

深色外观随操作系统切换。画布用深海绿，工具区略亮，主要操作换为浅玉绿配深色文字。两种外观都保持作品图片原有颜色。

**The Selection Rule.** 用绿色配合轮廓、下划线或勾选图标标出当前状态，保留红心表示收藏。

## Typography

Mac 跟随系统字体，中文回退到苹方。Windows 优先使用 Segoe UI 和微软雅黑，代码预览使用 Consolas。主标题（27px，650）最醒目，对话框标题（17px，610）和作品名（15px，590）各降一级。正文与操作共用字号（14px），用字重区分。日期与类型（12.5px）使用较宽的行距。代码预览采用等宽字体。

**The Filename Rule.** 列表与网格将长名称截为一行，详情中的文件名允许换行和选取。

## Layout

默认侧栏宽 216px，工作区左右各留 34px。网格列宽至少 267px，列间隔 23px，行间隔 32px。标题距封面 12px，日期行再下移 4px。

窗口宽度达到 1440px 时，侧栏增至 232px，网格按最小列宽 265px 自动排布。宽度不超过 1140px 时固定三列，不超过 953px 时改为两列并隐藏搜索快捷键提示。窗口高度不超过 735px 和 630px 时分两次压缩侧栏行高和上下留白。

## Elevation & Depth

封面平放，悬停时增加柔和阴影。文件组的两张绿底衬片在悬停时稍稍展开。弹窗使用两层阴影和深色半透明遮罩，打开前收起上一条临时提示。系统选择减少动态效果时，关闭过渡和动画。

## Shapes

缩略图和数量标记使用小圆角（7px），常规按钮和输入框采用中等圆角（9–10px），封面和弹窗依次放大（12px、18px）。封面上的快捷操作为圆形。图标采用圆端、圆角的细线条。

## Components

- **导航与视图**　分类行右侧对齐数量。分组方式以下划线标出，网格与列表用分段按钮切换。
- **搜索与备注**　聚焦时显示绿色外框。输入搜索词后，清除按钮替换快捷键与文字搜索设置。
- **操作与续作台**　主按钮为绿底白字，次按钮为浅边白底。加入文件后，详情操作改用勾选状态，侧栏续作台变绿并显示数量。
- **作品封面**　横向封面按 1.63 的宽高比裁切。详情和对比按比例显示全图。网格快捷操作在悬停或键盘聚焦时显现，已选和已收藏的状态持续可见。触摸或无悬停设备常显 44 × 44 的操作按钮。隐藏的按钮不接收指针事件。
- **对比**　分割线的圆形手柄指示拖动位置。键盘聚焦时，手柄外出现深海绿描边和白色外圈。
- **组内浏览与多选**　点封面左下角的数量可进入组内浏览。多选时右上角显示勾选圆点，已选项加绿框。底栏单独占一行，显示选择总数和被搜索条件隐藏的数量。
- **续作方案**　引用顺序与文件前的编号保持一致。上下箭头调整顺序，清空和切换方案后显示撤销入口。对比视图可切换滑动和并排，交换画面时编号和来源跟随文件，指令顺序保持不变。
- **方案换机**　沿用续作台的编号和列表间距。显示建议的本库路径，重名或缺件由用户逐项选择。导入前核对修改要求，备注始终主动选择，确认按钮固定在面板底部。
- **范围与进度**　遇到未读目录、收藏缺件或部分结果时，在相应列表上方说明影响和下一步操作。正文和识别进度用已处理数量和总数表示，暂停、继续与取消操作使用同一位置。
- **继续上次工作**　在工具条下方用一行显示上次方案、变化数量和恢复入口。搜索、多选和组内浏览时让出空间。
- **核对与找回**　缺少的原件保留编号。调整顺序时列出新旧位置，操作区固定在滚动区域外。未保存提示随当前面板显示，写入成功后才消失。
- **搜索结果**　匹配内容来自其他字段时，用原日期行展示来源与短摘录。高亮只覆盖匹配的文字，卡片高度保持一致。

## Do's and Don'ts

- **Do** 保持日期和数量的数字等宽。
- **Do** 在缩略图上区分当前浏览的描边和已加入续作台的圆点。
- **Don't** 给单个文件加上成组封面的衬片。
- **Don't** 把悬停当作显示操作的唯一途径。

## 平台习惯

Windows 保留系统标题栏、窗口贴靠、资源管理器和 Ctrl 快捷键。Mac 保留接近标题栏的留白、访达、快速查看与 Command 快捷键。两端的原件编号、资料库设置和保存提示遵循同一套规则。
