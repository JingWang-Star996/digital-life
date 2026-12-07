# Digital Life | 数字生命
面向迭代开发的本地实验：版本大会、滚动需求池、离线接班、限次补跑和证据封版。

## 快速开始
Node.js 22+，无第三方依赖。
- `node demo.cjs`：运行离线接班实验，展示源故障停派与符合条件的接班候选。
- `node serve.cjs`：本地网页控制台，打开 http://127.0.0.1:8787 。
- `node --test version-cycle.test.cjs version-priority.test.cjs version-conference.test.cjs v060-first-night-contract.test.cjs`：核心规则回归。
- `node verify-local.cjs`：本机网页接口验收。

## 内容与发布边界
公开版包含来自原型的规则逻辑、测试预设、离线实验项目、可复用的规则接口和独立便携控制工具（如随包提供）。`evidence.json` 是真实实验的字段级脱敏摘录，不是完整验收记录。样例不使用生产配置，控制面只绑定本机，且不启用实际派工。未包含公司内网接入、真实工单、密钥、历史产物或未核实版权的游戏素材，不代表生产环境可一键复刻。

## 部署与扩展
- Windows: PowerShell 中运行脚本 setup-local.ps1 做预检与测试；加 -Start 即启动本机控制台。Linux/macOS 可直接使用相同 Node 命令。无需安装服务、修改防火墙或登记节点。
- 便携控制台打开 portable/console.html，使用内置样例或导入自有 JSON 快照；只读、离线，独立于数字生命进程。
- version-cycle.cjs 从快照生成下一步决策，不执行命令。registry-cycle.cjs 提供外部台账适配边界；接自己的存储和部署系统前先实现权限、事务和租约。生产证据应由可信适配器验证，不能把样例的 verified 字段当作签名。
- 实验与现场数据分开：demo.cjs 是可重复的接班模拟；evidence.json 是真实隔离跑测的有限脱敏摘录。下载版不含任何商业游戏的源代码及素材。