# 高亮输入检测与菜单

[main.ts](../../apps/obsidian-plugin/src/main.ts) 的 editor-change 对 MarkdownView 调用 [handleEditorChange](../../apps/obsidian-plugin/src/ui/highlight-popover.ts)。getValue 与 countHighlightMarkers 先于浮层开关、白名单和抑制判断。内置命令和手输共用标记检测，普通输入也有成本。计数只识别连续等号，不能证明输入意图。关闭时提前返回需在重新启用时恢复计数基线。

在 e932974 临时副本用 Linux Node 24.22.3 运行 node bench.mjs。复制项目计数函数，仅删除 TS 类型。合成中文每百字符含一处高亮，预热一轮，取五轮每次扫描平均耗时的中位数。1 万、10 万、100 万 UTF-16 单元分别为 0.019、0.453、3.702 ms。代码每轮遍历全文，长文成本上升。未含取文本、编辑器、DOM、移动端，不作为卡顿判定。

[官方帮助](https://help.obsidian.md/syntax)说明手输与格式菜单，未提供使用占比。[公开 API 类型](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts)有 editor-menu，未发现阅读普通选区等效事件。现行 [commands](../../apps/obsidian-plugin/src/commands/capture-commands.ts) 在阅读视图会拦截选区右键。因此仅让高亮浮层放行事件不足以恢复原菜单。

## 复现脚本

~~~js
function countHighlightMarkers(text) {
  let count = 0;
  let idx = 0;
  while (idx < text.length - 1) {
    if (text[idx] === '=' && text[idx + 1] === '=') {
      count++;
      idx += 2;
    } else {
      idx++;
    }
  }
  return count;
}
let sink=0
for(const n of [10000,100000,1000000]){
 const t=('阅读'.repeat(47)+'==文字==').repeat(n/100)
 const k=10000000/n, times=[]
 for(let r=-1;r<5;r++){
  const start=performance.now()
  for(let j=0;j<k;j++)sink+=countHighlightMarkers(t)
  if(r>=0)times.push((performance.now()-start)/k)
 }
 console.log(n,times.sort((a,b)=>a-b)[2],sink)
}
~~~

## 追加验证：右键分流与增量计数

[规格 C6、C7](../specs/capture.md) · [仅用于临时副本的实验补丁](highlight-input.patch)。在 e932974 临时克隆中 git apply 补丁绝对路径，再执行 python menu.py 和 node perf.mjs。Linux，Python Playwright，系统 Chromium 156.0.8078.79，Node 24.22.3。未安装或运行 Obsidian。

### 菜单

抽取项目两个 contextmenu 处理函数，模拟宿主、范围解析、容器与菜单展示。Playwright 发送右键，核对 shiftKey、defaultPrevented 与调用分支。阅读/编辑 × 高亮/普通 × 有/无选区 × 有/无 Shift 共 16 组。以普通右键高亮进入浮层、其他情况两个 DOM 入口均放行为判据。

|策略|符合预期|剩余问题|
|---|---:|---|
|原逻辑|10/16|Shift 仍被高亮捕获，阅读普通选区被接管|
|只在浮层检查 Shift|13/16|阅读有选区时另一个监听器仍可接管|
|浮层检查 Shift，停用阅读独立选区菜单|16/16|仅验证事件放行，未验证宿主菜单实际可见|

最后一组同时改变阅读普通选区行为。只需 Shift 放行时也可考虑让两个入口分别检查 Shift。没有测 editor-menu 注入、插件间抢占、操作系统快捷键或移动端。

### 计数

先以全文计数作参照。枚举长度 0–7 的等号与普通字符组合、每个替换区间和八种插入内容，59,384 个单次替换结果一致。局部计数合并连续等号边界。对照同一组预构造的新旧字符串，四种插入轮换，预热后五轮取中位数。

|UTF-16 单元|全文 ms/次|增量 ms/次|
|---|---:|---:|
|10,000|0.0321|0.000098|
|100,000|0.3142|0.000114|
|1,000,000|2.5224|0.000175|

只比较已有旧计数、已知单次变更时的字符串计算。与前次纯计数输入不同，不跨轮比较。未测真实编辑器取区间、事件分发和完整触发序列。超长连续等号或全篇替换仍可退化为全文开销。
