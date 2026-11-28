# Token Radar 01 — 建造方案（PLAN）

> 比赛：`token-radar-01`，奖金 $1,325（第 1 名 $1,000，第 2–5 名 $50，第 6–10 名 $25），截止 **2026-12-14 10:00 UTC**。
> 评委：AI 两两对比，按 5 条标准从重到轻打分；先找第一条有差异的标准定胜负，除非后面某条差异大得多。
> 本文件只做分析与方案，**不写代码、不运行、不提交**。Kit 位置：`~/workspace/makefun/token-radar-01-kit/token-radar-01-kit/`。

## 0. 快照实测数据（写方案前已核对，全部来自 `input/snapshot.json`）

| 项目 | 数值 |
|---|---|
| `as_of` | 2026-11-14；`floor_usd` = $50,000,000 |
| 协议总数 | 758（TVL ≥ $5,000,000），按 slug 排序 |
| watchlist | 40 个（见 §1.4 完整名单） |
| 严格无代币（`mcap_usd`、`gecko_id`、`symbol` 三者全 null） | 342 个；其中低于 floor 的 210 个 |
| 有市值记录（`mcap_usd` 非 null） | 144 个 |
| **有代币记录但无市值**（`mcap_usd` null 但 `gecko_id`/`symbol` 非 null） | **272 个**——这是最容易踩的坑，见 §2.3 |
| `change_7d` 为 null | 全快照 4 个；无代币协议中 2 个 |
| `listed_at` 为 null | 全快照 113 个；无代币协议中 24 个；watchlist 中 2 个 |
| `category` 为 null | 0 个（每个协议都有类别） |
| `change_7d` 极值 | −72.7% ～ **+4,448.5%**（必须限幅，否则一个异常值毁掉排名） |
| TVL 范围 | $5,007,171 ～ $116,083,653,379 |
| 链数量分布 | 1 条链 407 个；≥3 条链的 watchlist 协议 20/40 |
| watchlist 年龄（`as_of − listed_at`） | 最小 45 天，中位 535 天，最大 1,563 天 |
| 已发币协议 mcap/TVL 中位数（全局） | **0.169**（p25 = 0.032，p75 = 1.001）——新模型类别倍数的锚 |

watchlist 类别分布：Risk Curators 12、RWA 7、Onchain Capital Allocator 3、Basis Trading 2、Lending 2、Chain 2、Yield 2，其余 Restaking / Dexs / CeDeFi / Insurance / Payments / Governance Incentives / Staking Pool / Stablecoin Wrapper / Collateral Markets / CDP 各 1。
**结论：watchlist 里没有纯 DEX 大户，主力是金库/资管类（Risk Curators + RWA + Allocator = 22/40）。farm 模板必须优先写好这三类，而不是只写 DEX/Lending。**

全快照类别 Top：Dexs 99、Liquid Staking 78、Lending 75、CEX 56、Bridge 55、Risk Curators 39、Yield 39、RWA 33。

---

## 1. Gate 清单：7 项检查 + 具体数字 + starter 如何满足

评分器只看 `/output` 里的文件，7 项全过才算 Valid（Valid=1 才能见评委；不过则 0 分、无排名、无奖金）。**程序在无网络沙箱里跑两次，两次输出必须字节相同**（Node 22、标准库 only、1 CPU、1024 MB、120 秒上限）。

| # | Gate 项 | 具体限制 | starter 的满足方式 | 我方必须守住的点 |
|---|---|---|---|---|
| 1 | `dashboard_files` | `dashboard/` 含 `index.html` + 至少 1 个 `.css` + 至少 1 个 `.js`；≤400 个文件、总计 ≤4 MiB；文件名只允许字母数字 `._-`、1–128 字符、不以 `.` 或 `-` 开头；无以 `.` 开头的目录；**任何 HTML 属性值、`<style>` 体、内联 `<script>` 导入、CSS 文件、JS 的 import / export-from / require / 动态 import 里不得出现 `http://` 或 `https://`**（可见文本和注释里可以有 URL） | 3 个文件：`index.html`（448 B）、`app.css`（8,007 B）、`app.js`（21,088 B），合计 **29,543 B**；无任何外部引用，数据靠 `../data.js`（`window.RADAR`）注入 | 新增文件也要过文件名正则；**不要引入任何 CDN/字体/框架**；连 `fetch(` 都不要写；所有数据必须由 main.ts 写进 `data.js` |
| 2 | `board_file` | `board.json` 为 UTF-8 JSON 对象（裸数组也可），`rows` 100–4,000 行，总计 ≤8 MiB；每行：`slug`（1–128 字符、无空白、快照里存在、唯一）、`name` 非空字符串、`rank` 正整数、`implied_value_usd` 正整数 ≤ **100,000,000,000,000**（$100T）、`farm_steps` 数组 | 200 行；slug 全部取自快照；`implied_value_usd` 为正整数；`boardIssue()` 在写入前自检 | 行数目标见 §6（建议 250–300 行）；implied 值必须 `Math.round` 后取整，杜绝浮点；绝不能出现两个相同 implied 值导致"全板同值"被拒（见第 3 项） |
| 3 | `sorted_by_value` | rank 恰好是 1..N 各一次；`implied_value_usd` 随 rank 增大**不上升**（rank 1 最大）；≥2 行且全部 implied 值相同 → 拒绝 | `buildBoard` 按 implied 降序排，rank 1..N；同值时按 slug 字母序打破平局（仍需保证值本身严格递减或至少不上升——注意：**同值相邻行不违规**，只有"全部相同"才拒；但为保险，见 §2.5 的去平局规则） | 排序后做一次断言；若出现相邻同值，用 `−rank` 微调尾数（见 §2.5），保证严格单调递减 |
| 4 | `coverage` | watchlist 40 个 slug **必须全部**出现在 board 行里（`min_watchlist_coverage = 1`） | 先把 40 个 watchlist 全放进 `chosen`，再补 early 行；`boardIssue()` 逐个核对缺失 | 任何筛选/截断逻辑都不得先于 coverage 检查；watchlist 行即使模型分低也不得剔除 |
| 5 | `farm_steps` | 每行 3–12 条；每条 trim 后 **20–600 字符** | 每行固定 6 条；`stepText()` 超 600 截断到 596+`...`，不足 20 补一句 | 模板生成后**逐条量长度**再写入；多链/长链名可能撑爆 600，要在生成时截断链名列表（最多列 3 条链） |
| 6 | `screenshots` | 3–4 张（`.` 开头的名字跳过）；每张 ≤ **512 KiB**；完整 PNG 或 JPEG；**长边 ≤1440 px，短边 ≥800 px** | 3 张 PNG，均为 **1440×900**，大小 148,257 / 219,469 / 137,873 B（均 <512 KiB） | 截图目标 300–350 KB/张（RULES 建议值：3 张都顶满 512 KiB 会撑爆 dossier）；窗口固定 1440×900；PNG 优先，超大再转 JPEG（质量 85） |
| 7 | `dossier_matches` | `dossier.json` 必须与 `buildDossier('/output', {text_max_bytes: 65536})` 的输出**字节相同**，且 ≤ **1.5 MiB** | main.ts 最后一步调用 `buildDossier`，参数 `TEXT_MAX_BYTES=65_536`、`screenshots {max:4, max_bytes:524_288}`、`dashboard {max_files:400, max_bytes:4_194_304}`；vendor 文件原样使用，不改 | **不要手写/手改 dossier.json**；不要改 vendor 文件；截图改动后必须重新跑 main.ts 重新生成 dossier |

### 1.1 仪表盘源码 64 KB 红线（比 gate 更紧的实际约束）

- dossier 的文本部分上限 **65,536 字节**：按路径顺序收录全部源码文件，第一个装不下的文件只收到最后一个完整行，并注明未显示行数，其后文件全部不收录。
- starter 源码合计 29,543 B，余量约 36 KB。**预算分配（硬上限 60 KB，留 5 KB 安全边际）**：
  - `index.html` ≤ 1 KB（starter 448 B，骨架不变）
  - `app.css` ≤ 14 KB（starter 8 KB；新增组件样式控制在 +6 KB 内）
  - `app.js` ≤ 42 KB（starter 21 KB；新增排序/筛选/详情/图表逻辑控制在 +20 KB 内）
  - 预留 `data.js` **不计入** dossier 文本？注意：`data.js` 在 `/output` 根目录，不在 `dashboard/` 内，`buildDossier` 只收录 `dashboard/` 的文件，所以 data.js 不占 64 KB。但它会增大 board.json 之外的输出体积——无明确上限，但要控制行数（§6），避免输出臃肿。
- **每加一个功能先算字节**：CSS 用变量复用、JS 用小函数复用，禁止复制粘贴式重复代码。

### 1.2 无网络规则（starter 的做法就是标准答案）

- 页面渲染零网络：无 `<link>` 外链、无 `fetch`/XHR、无图片外链、无 Google Fonts。
- 字体只用系统字体栈（`system-ui` + `ui-monospace`）。
- 所有数字、文本全部来自 `data.js`；连 favicon 都不要加（避免浏览器发请求——实际上 gate 只查源码里的 URL 字面量，但 favicon 404 请求不影响评分；为干净起见不加）。
- 自查方法：`grep -r "http" dashboard/` 只应命中注释/可见文本；`grep -rE "https?://" dashboard/*.css dashboard/*.js` 必须为零命中（JS 字符串里的也不行）。

### 1.3 board.json 格式（starter 的行结构，保留并扩展）

starter 每行除 gate 必需字段外还带：`category`、`chains`、`tvl_usd`、`change_7d`、`mcap_usd`、`listed_at`、`gecko_id`、`symbol`、`token_status: 'pre-token'`、`age_days`、`model: {base_multiple, growth_pct, growth_multiplier, maturity_multiplier, age_days}`、`farm_steps`。
**新增字段（给仪表盘和评委看，不增加 gate 风险）**：
- `model.category_multiple`（类别倍数，§2）、`model.breadth_multiplier`（多链因子）
- `model.components`：把 implied 拆成 `{base, growth_mult, maturity_mult, breadth_mult, category_mult}`，详情页逐项展示——这是"截图与代码一致"（标准 1）的最强证据。
- `token_status` 保留 `'pre-token'`；另加 `watchlist: true/false` 布尔字段，方便仪表盘做"仅看 watchlist"筛选和角标。

### 1.4 watchlist 40 个 slug（全文抄录，coverage 自查用）

```
armitage-by-wintermute, axis, b14g, bittensor-dtao, clearstar, curvance,
doppler-finance, ember, firelight, galaxy-curation, gami-labs, gauntlet,
hive-protocol, hyperithm, infinifi, k3-capital, keyrock, lagoon,
lightning-network, lofty, mezo-earn, noble, nonce-capital, onre, opentrade,
plume-vaults, r25, reti-pooling, rockawayx, saturn, steakhouse-financial,
symbiotic, tori-finance, tulipa-capital, tydro, upshift, usdd, valos, veda,
yuzu-money
```

### 1.5 dossier 机制（`vendor/makefun-board.ts`，373 行，只读不改）

- `buildDossier(dir, caps)`：读 `dashboard/`（拒绝点目录、非法文件名、非普通文件、超 caps）+ `screenshots/`（空目录拒、非法名拒、非 PNG/JPEG 拒、超 512 KiB/超 4 张拒）→ 生成 `{images, text}` 的 dossier；`text` 以 `## Dashboard` 块开头（文件数、总字节、每文件路径+大小），再是 `## Source`（每个文本文件路径、大小、行数、围栏内容）；非 `.html/.css/.js/.json/.mjs/.svg/.md/.txt` 后缀的文件只在 Dashboard 块列名、不展示内容。
- dossier 总裁 ≤1.5 MiB；starter 三张截图合计约 505 KB + 文本 29.5 KB，余量充足。
- **关键**：dossier 是评委唯一读到的东西——截图 + 源码文本。源码里要写给评委看的说明（模型公式、数据来源、"records no token" 的措辞），都应放在 `app.js`/`model.ts` 顶部注释和仪表盘的"模型说明"面板里，而不是藏在 README（README 不进 dossier）。

---

## 2. 价值模型设计：比 starter 更好的 implied value 公式

### 2.1 starter 模型的弱点（逐条对标评委标准 2）

starter（`lib/model.ts`，`MODEL_VERSION='radar-1'`）：

```
base       = tvl_usd × 0.25
growth     = clamp(change_7d, -60, 120)
growthMult = 1 + (growth / 100) × 0.5
maturity   = 0.6 + min(age_days, 1095) / 1095 × 0.4   （age 未知时按 365 天）
implied    = max(1, round(base × growthMult × maturity))
```

弱点：

1. **排名 ≈ TVL 排名**。`base_multiple` 对所有协议都是 0.25，growthMult 范围仅 0.7–1.6、maturity 仅 0.6–1.0，TVL 跨 4 个数量级（$5M–$116B），乘子那点差异根本翻不动 TVL 顺序。评委标准 2 要求"implied value 从快照数据算出来"，一个几乎等于 TVL×0.25 的榜会被当成"TVL 表格"——competition.yaml 原话："should beat a TVL table"。
2. **0.25 是拍脑袋的常数**，没有任何快照依据。快照里明明有 144 个已发币协议的真实 mcap/TVL 可以校准，却没用。
3. **不区分品类**。DEX、借贷、RWA 的代币估值倍数天差地别（实测中位数：Dexs 0.342、RWA 0.275、Lending 0.132、Liquid Staking 0.034），starter 一视同仁。
4. **不奖励多链**。`chains` 字段完全没用；20/40 的 watchlist 协议是多链的，多链本应是"跑得更广→发行价值更高"的信号。
5. **`change_7d` 为 null 时静默按 0 处理**，且不标注；`listed_at` 为 null 时按 365 天——两个"不知道"被当成"知道"，详情页却不说明。
6. **增长限幅不对称性不足**：快照里有 +4,448% 的异常值，clamp 到 120 后仍给 1.6 倍奖励；-72% 只扣到 0.7 倍。对"7 天暴涨"应更怀疑（可能是刷量/单笔大额存入），对"7 天微跌"不应重罚。

### 2.2 新模型：`radar-2`（全部输入来自快照，无硬编码名单）

```
implied_value_usd = round( TVL_adj × M_cat × G × A × B )
```

其中每一项都有快照依据，公式与权重如下：

| 因子 | 公式 | 取值范围 | 权重/理由 |
|---|---|---|---|
| **TVL_adj（规模底座）** | `TVL_adj = TVL^0.9 × 1,000,000^0.1`（即对 TVL 做 0.9 次幂压缩） | — | TVL 仍是主导因素（一个 $2.7B 的协议理应排在 $50M 协议前面），但 0.9 次幂让超大 TVL 的边际价值递减：$2.7B vs $50M 的比值从 54 倍压到约 36 倍，给增长/品类/多链留出翻盘空间。指数 0.9 是温和压缩，不是颠覆排序——榜首仍是 TVL 大户，但第 5 名之后会出现换位，这正是"比 TVL 表好"的证据。 |
| **M_cat（类别倍数，核心改进）** | 对每个 `category`，取快照中**同类别已发币协议**的 `mcap_usd / tvl_usd` **中位数**；样本 <3 个时回退到全局中位数 0.169；再 clamp 到 [0.05, 1.0] | 0.05–1.0 | **这是模型里唯一真正"从快照算出来"的倍数**：市场已经给同类已发币协议定过价，未发币协议按同类中位数定价。实测锚点：Dexs 0.342、Basis Trading 0.482、RWA 0.275、Lending 0.132、Yield 0.121、Liquid Staking 0.034、Onchain Capital Allocator 0.006（样本仅 3，接近下限）。类别倍数让 Risk Curators 大户（watchlist 占 12 个）不再自动霸榜——它们的同类已发币倍数很低。clamp 上限 1.0 防 Cross Chain Bridge（中位数 1.22，样本仅 4）带偏；下限 0.05 防极端小样本。 |
| **G（增长因子）** | `g = clamp(change_7d, -50, 80)`；`G = 1 + (g/100) × 0.6`，其中 `change_7d` 为 null 时 `G = 1.0` 并标记 `growth_unknown: true` | 0.70–1.48 | 上限从 120 收紧到 80：7 天 +80% 以上基本是异常波动，不应再加分；下限 -50：-50% 以下同样截断，避免单周暴跌直接腰斩一个长期协议。权重 0.6（starter 是 0.5）——增长是"正在变好还是变差"的唯一动量信号，值得比 starter 稍重。null 不再静默当 0，而是中性 1.0 + 详情页明确标注"7 日增长未报告"。 |
| **A（无币时长因子）** | `age = as_of − listed_at`（天）；`A = 0.85 + 0.45 × min(age, 1095) / 1095`；`listed_at` 为 null 时 `A = 1.0` 并标记 `age_unknown: true` | 0.85–1.30 | 逻辑：跑得越久还没发币，发行时的"被压抑价值"越高（用户基数、品牌、待释放预期都随时间积累），但边际递减，3 年封顶。比 starter 的 0.6–1.0 更敢拉开差距（0.85–1.30，跨度 1.53 倍 vs starter 的 1.67 倍——相近，但下限不再惩罚年轻协议：一个 45 天的协议只扣到 0.87 而不是 0.62，因为"年轻"不等于"不值钱"，它只是还没证明自己）。null 时取中性 1.0，不再假装 365 天。 |
| **B（多链广度因子）** | `B = 1 + 0.03 × min(chains.length − 1, 5)` | 1.00–1.15 | 每多一条链 +3%，最多 +15%（6 条链封顶）。理由：多链 = 更多用户池、更多集成、发行后更多流动性去处；且 `chains` 是快照原生字段，starter 完全没用。封顶防"176 条链"的刷链协议（快照里真有 176 条链的协议）把因子刷爆。 |

**完整公式（写进仪表盘"模型说明"面板和 `model.ts` 注释，供评委逐字核对）：**

```
implied = round( (tvl_usd^0.9 × 1e6^0.1) × M_cat × (1 + clamp(change_7d,-50,80)/100 × 0.6)
                 × (0.85 + 0.45 × min(age_days,1095)/1095) × (1 + 0.03 × min(chains-1, 5)) )
```

**数量级校验（用 watchlist 前三名手算，实施时以程序输出为准）：**
- steakhouse-financial：TVL $2.75B，Risk Curators（同类已发币中位数需程序实算，样本少可能回退全局 0.169），change_7d −2.19%，age 540 天，11 条链 → 仍是榜首候选，但倍数不再是固定的 0.25。
- gauntlet：TVL $1.58B，同类别，+5.6%，540 天，14 条链 → 与 steakhouse 的差距由增长和链数微调。
- 一个 $60M、+40%、2 年、5 条链的 Dexs 协议：类别倍数 0.342 是 Lending 的 2.6 倍，足以让它超过不少 $200M 的低倍数类别协议——**这就是新模型相对 starter 的可见差异**，详情页要把这个换位讲清楚。

### 2.3 已发币 vs 未发币：三档划分（标准 2 的"区分"要求）

| 档 | 判定条件（快照字段） | 处理 |
|---|---|---|
| **A. 无代币记录（pre-token）** | `mcap_usd`、`gecko_id`、`symbol` 三者全 null | **唯一能上榜的档**。board 的全部行都从这里来。 |
| **B. 有代币记录（live）** | 三者任一非 null（包括 272 个只有 `gecko_id`/`symbol`、没有 `mcap_usd` 的） | **不上榜**，单独放仪表盘"Live token"对照视图，显示真实 `mcap_usd`（有则显示，无则显示"有代币记录，未报告市值"）。绝不能把 B 档协议的 `mcap_usd`（null）当成 0 或当成无代币。 |
| **C. 排除项** | A 档中 `category = 'CEX'` 或名字带版本后缀（`\s(V\d+(\.\d+)?\|v\d+(\.\d+)?\|\d+\.\d+)$`） | 不上榜（starter 的 `isRankable` 已有此逻辑，保留）。注意：watchlist 规则本身已排除 Bridge/Liquid Staking 等类别，但 board 的 early 行是自己挑的，必须自己再过一遍排除规则，否则会把 wrapped/staked 产品排进来。 |

**措辞红线（RULES 原话）**：页面和 farm 步骤里只能说"**records no token / 未记录代币**"，绝不能说"没有代币 / has no token"。因为 DefiLlama 的记录不是证明，watchlist 里的协议也可能实际上已有代币。详情页加一句固定声明："Token status is what DefiLlama records, not proof — a protocol on this board may have a token its record does not carry."

**已发币协议的第二用途**：B 档中 `mcap_usd` 非 null 的 144 个，是 `M_cat` 类别倍数的**唯一校准样本**——模型文档里要写明这一点，让评委看到"已发币"不是被丢掉，而是被用来给"未发币"定价。这正是标准 2 想看到的"区分"：不是简单分开展示，而是用已发币的市场价去锚定未发币的 implied value。

### 2.4 `change_7d` 为 null 的处理

- 全快照仅 4 个，无代币协议中仅 2 个，影响极小，但必须显式处理（评委可能抽查）：
  1. `G = 1.0`（中性，不奖励不惩罚）；
  2. 行数据加 `growth_unknown: true`；
  3. 表格里该格显示 `n/a`（灰色），详情页写"7-day growth not reported in the snapshot — treated as neutral (×1.00), not as 0%"；
  4. **不要**用类别平均增长率填充——填充值会让评委质疑"这个数字从哪来"；中性 + 标注是最干净的做法。
- 同理 `listed_at` 为 null（无代币协议 24 个，watchlist 2 个）：`A = 1.0` + `age_unknown: true` + 详情页标注。

### 2.5 去平局与单调性保证

- 公式输出 `Math.round` 后仍可能出现相邻同值（尤其 TVL 相近的协议）。处理：排序后从第 2 行起，若 `implied[i] >= implied[i-1]`，则 `implied[i] = implied[i-1] - 1`（至少保证严格递减；$1 的调整对排名无实质影响，但能让"严格单调"在任何检查下都成立）。
- **禁止**用"全部同值"或"四舍五入到整百万"这类会制造大量平局的做法。
- 最终自检（沿用 starter 的 `boardIssue` 并加严）：rank 1..N 连续、implied 严格递减、每行 farm_steps 长度合规、coverage 40/40。

### 2.6 模型透明度（给评委看的"证据链"）

1. 仪表盘设"How implied value is computed"面板，**逐字写出公式 + 每个常数的来源**（M_cat 来自同类已发币中位数；0.9/0.6/0.45/0.03 是模型选择，要诚实标注为"model choice"，不要假装是数据算出来的）。
2. 详情页逐项拆解：TVL → TVL_adj → ×M_cat（注明同类样本数 n=？）→ ×G → ×A → ×B → implied，每项一行，含原始数值。
3. `data.js` 里每个行都带 `model` 对象（含 5 个因子 + 两个 unknown 标记），仪表盘用**同一份数据**重算一遍并与 board.json 的值比对，不一致时显示警告——starter 的 `impliedOf()` 已有此模式，新模型要把 5 个因子都纳入重算（starter 只重算 3 个）。
4. 模型版本号升为 `radar-2`，并在页面顶部标注。

---

## 3. Farm 计划模板：按类别 × TVL 规模自动生成

### 3.1 通用骨架（每行 6 步，starter 的 6 步结构保留但内容加深）

starter 的 6 步：①新钱包 → ②主操作 → ③每周一次动作 → ④持有 N 天 → ⑤领奖前核查 → ⑥记 farm 日志。骨架是对的（成本+时间齐全），弱点是**第 ② 步之外全是通用话**，且只有 1 个主操作、没有"做什么之前先查什么"和"退出步骤"。

**新骨架：7 步**（仍在 3–12 条限制内，多 1 步专门写"查什么"和"怎么退"）：

| 步 | 内容 | 成本 | 时间 |
|---|---|---|---|
| 1 | 准备：新钱包 + 该链 gas 费 + 查协议官方页面确认 points 计划存在 | $2–5 gas | 10 分钟 |
| 2 | 主操作（按类别，§3.2） | 资本 $X + gas $Y | 15–30 分钟 |
| 3 | 第二操作（按类别，§3.2：借贷/复投/跨链等，制造"多维活跃"） | 资本 $X/2 或 $0（同一笔资金复用） | 15 分钟 |
| 4 | 每周一次维持动作（按类别的具体动作，不是"deposit, borrow, swap or vote"这种笼统表述） | 约 $2 gas/周 | 10 分钟/周 |
| 5 | 持有：至少 N 天（按年龄，§3.3），期间不全部撤出 | 资金锁定 | N 天 |
| 6 | 退出前核查：官方 points 页 + 只点官方链接 + 绝不付费领奖 + 防钓鱼清单 | $0 | 10 分钟 |
| 7 | 记日志 + 退出步骤（按类别：先还贷/先撤 LP/先 unstake，注明等待期） | $2–5 gas | 10 分钟 |

### 3.2 按类别的主操作 + 第二操作（覆盖 watchlist 全部 17 个类别 + 全快照高频类别）

类别匹配用**小写包含**（沿用 starter 的 `actionFor` 模式），顺序从具体到一般。每个类别写两句：主操作（带金额）和第二操作（带金额/零成本）。

| 类别关键词 | 主操作（第 2 步） | 第二操作（第 3 步） |
|---|---|---|
| `risk curator` / `curator` / `allocator` / `onchain capital` | 存 $X 进该协议在 {主链} 的金库并持有份额 | 把金库份额再存入该协议的质押/奖励模块（如有），或每周复查金库配置投票 |
| `rwa` | 铸造/买入 $X 的协议生息资产（如代币化国债份额）并持有 | 每月把收益复投进同一资产；到期前不赎回 |
| `lending` / `cdp` / `collateral` | 存 $X USDC 做存款方 | 以存款为抵押借出 $X/3 的稳定币，再把借出的资金存回或换成生息资产（循环一次即可，不要多倍杠杆） |
| `dex` / `dexes` | 向主池提供 $X 流动性（选交易量最大的池） | 每周领一次手续费/奖励并复投进同一池 |
| `yield` / `yield aggregator` | 存 $X 进收益聚合器金库 | 每周把产出的奖励复投，不直接卖出 |
| `derivatives` / `perpetual` | 存 $X USDC 做保证金，开一笔小额对冲仓 | 每周调仓一次，保持仓位 delta 接近中性 |
| `liquid staking` / `restaking` / `staking pool`（仅 early 行可能遇到；watchlist 已排除大部分） | 质押 $X 的链原生资产并持有 receipt token | 把 receipt token 再存入该协议支持的 DeFi 池 |
| `bridge` / `canonical bridge`（同上） | 跨 $X USDC 到 {主链} 并在目标链使用 | 在目标链做一笔该协议生态内的存款/兑换 |
| `basis trading` | 存 $X 进 basis 金库 | 每周查看 funding 收益并复投 |
| `stable` / `stablecoin` | 铸造/存入 $X 稳定资产 | 把稳定资产存入该协议的储蓄模块 |
| `insurance` | 买 $X 的保险并持有保单 | 到期前续保一次或追加小额保额 |
| `prediction` | 存入 $X 并下一个市场头寸 | 每周结算一次并再开一笔小额头寸 |
| `payments` / `chain` / `governance incentives` / 其他 | 存 $X USDC 进该协议主产品并保持仓位 | 每周做一次该协议的核心交互（支付/治理投票/质押） |
| 类别为 null 或无匹配 | 存 $X USDC 进 {协议名} 在 {主链} 的主产品并保持仓位 | 每周做一次存款/兑换/投票类交互 |

**注意**：watchlist 里 Risk Curators 占 12 个、RWA 7 个——这两类的模板必须最具体（金库名、份额、复投），不能套用 DEX 的"提供流动性"话术。模板里**不出现任何协议专名**（除 `name` 字段本身），只按类别和字段生成。

### 3.3 资本与持有期：按 TVL 规模分档（沿用 starter 分档，加一档超大户）

| TVL | 资本 $X | gas 估算 | 持有 N 天（按年龄叠加） |
|---|---|---|---|
| ≥ $5B | $250 | 约 $8 | age<180 天→60 天；180–365→45 天；>365→30 天；age 未知→45 天 |
| $1B–$5B | $150 | 约 $8 | 同上 |
| $100M–$1B | $100 | 约 $4 | 同上 |
| < $100M | $50 | 约 $4 | 同上（年轻协议 60 天封顶不变） |

- 资本分档的理由要写进模板注释：大 TVL 协议的单地址 $50 仓位在空投快照里权重过低，提高资本是"让仓位被看见"，不是鼓励多投钱；同时每步都写"不要超过你能承受的金额"。
- gas 按主链定：主链是 Ethereum → gas 写"约 $5–10"；是 L2（Base/Arbitrum/Optimism 等）→"约 $0.5–2"；是 Solana →"约 $0.05"。**链名来自 `chains[0]`，不要猜**。`chains` 为空时写"其主链"。

### 3.4 自动生成规则（main.ts 与 app.js 共用同一份逻辑）

1. 输入：`category`、`chains`、`tvl_usd`、`age_days`、`name`。
2. `capitalFor(tvl)` → $X；`chainOf(chains)` → 主链（`chains[0]`，最多在步骤里列 3 条链，超了写"等 N 条链"）；`holdDaysFor(age)` → N。
3. `actionFor(category, X, chain)` → 第 2 步；`secondActionFor(category, X, chain)` → 第 3 步（新增）。
4. 其余 5 步由资本/持有期/链参数化填充。
5. 生成后逐条检查：trim 后 20–600 字符；超了截断链名列表或缩短措辞；不足补一句。
6. **一致性要求**：board.json 里的 farm_steps 必须与仪表盘详情页显示的完全一致——最稳妥的做法是 board.json 与 data.js 都直接用同一份 `farmSteps()` 输出，仪表盘**不重新生成**，只做展示（starter 是两边各写一份生成逻辑，容易漂移；新版只保留 main.ts 一份，app.js 直接读 board 行里的步骤并按 ` Cost: ` / ` Time: ` 切分展示）。

---

## 4. 仪表盘改进方案：比 starter 好在哪

### 4.1 starter 现状（已实现的，不要丢）

- 顶部品牌 + 快照元数据；lede 大标题 + 4 项事实（watchlist 覆盖、行数、early 行数、live 数）；搜索框、类别下拉、Pre-token/Live token 切换 tab；可排序表头（Rank/Protocol/TVL/7d/Age/Implied value，点一下切换升降序）；行点击开右侧详情抽屉（dialog）；详情含模型拆解（TVL/增长/年龄/两个乘子/implied）+ farm 步骤；模型说明面板；URL hash 同步（`#q=&category=&p=`）；空状态 + 清除筛选；键盘可访问（Enter/Space 开详情、Esc 关闭）；浅色绿调（`#0f7a5a` accent + `#f2f5f3` 底色）；1440×900 截图。
- **starter 的页面就是 house 的 2-plain 锚点（校准强度 0.593）**：原样交 = 普通水平。必须在它上面 visibly 更好。

### 4.2 要改的具体点（按评委标准 4、5 的权重排序）

**A. 一眼能看懂（标准 4 的"readable at a glance"）**
1. **榜首高亮区**：表格上方加 Top 3 卡片（Rank 1–3：名、implied、TVL、7d、类别徽章），读者 3 秒抓住重点；starter 只有一行大标题。
2. **implied 值条形图改为"相对榜首 %" + 绝对值双显**：starter 已有 bar，但 bar 的分母是当前筛选后第一名，筛选后会变——改为固定以全局 Rank 1 为 100%，并在详情页也显示该百分比。
3. **类别徽章**：每行类别用小徽章（彩色圆点 + 文字）而不是纯文本；watchlist 行加"Watchlist"角标，early 行加"Early"角标——一眼区分 floor 内外。
4. **增长列加迷你方向箭头**（▲/▼/— 文字符号，不用 emoji），null 显示灰色 `n/a`。
5. **汇总统计条**：在 lede 下加一行 5 个数字：中位 implied、watchlist 总 TVL、7d 正增长协议占比、多链协议占比、模型版本。让"雷达"看起来像雷达，不只是一张表。

**B. 排序与筛选（标准 4 的"sortable and filterable"）**
6. **新增筛选**：① TVL 区间下拉（All / ≥$1B / $100M–$1B / <$100M）；② 仅看 watchlist 复选框；③ 仅看"有 7d 增长数据"复选框；④ 链筛选（下拉，取全部行里出现最多的前 8 条链 + Other）。starter 只有搜索 + 类别。
7. **新增排序键**：implied（默认）、TVL、7d、年龄、**类别倍数 M_cat**、链数量。点表头切换；当前排序键在表头显示箭头并在"已排序"处用文字说明。
8. **分页或"显示更多"**：行数若到 250–300，一次渲染全部行在低端机上会卡。改为每页 50 行 + 页码，或"Show more"每次 +50。截图时默认显示前 50 行（榜首区已覆盖 Top 3，表格从 Rank 1 开始）。
9. **筛选状态可分享**：hash 同步扩展到全部筛选条件（`#q=&category=&tvl=&watchlist=1&chain=&sort=&dir=&p=`），starter 只同步了 3 个。

**C. 详情页（标准 1 的"每个协议有详情页" + 标准 2 的证据链）**
10. **模型拆解 5 行**：TVL → TVL_adj → ×M_cat（注明"同类 n=12 个已发币协议的中位数"）→ ×G（注明 clamp 前原始值，null 则注明未报告）→ ×A（注明年龄天数或未知）→ ×B（注明链数）→ implied。starter 只有 2 个乘子。
11. **"为什么排在这里"一句话**：根据该行最突出的因子自动生成（如"M_cat 0.34 是同类最高档，TVL 只有 $60M 仍排第 17"或"TVL 全榜第 2，但同类倍数低且 7d −8%，排第 6"）。这是给评委的"模型真的在起作用"的证据。
12. **farm 步骤编号 + 成本/时间分开展示**：动作加粗、成本与时间用等宽字体灰字显示；第 1 步前加风险提示行（"Farm 之前：只用你能承受损失的资金；不要为领奖付费"）。
13. **上一个/下一个协议导航**：详情抽屉底部加"← 上一名 / 下一名 →"，不用关抽屉就能浏览——评委截图和浏览时体验更好。
14. **详情页 URL 可直达**：`#p=<slug>` 已有，保留；截图 2 就用 `#p=<rank1 slug>` 直达。

**D. 视觉（标准 5 的"看起来精心做过"）**
15. **配色**：保留 starter 的绿调（不要换成另一个现成框架色），但加深层次：背景 `#eef2ef`、卡片白、accent `#0f7a5a`、正增长 `#0f7a5a`、负增长 `#b23b2e`、**新增 amber `#9a6b12` 用于"数据未知"标记**（n/a、age unknown）。全站只用这 5 个色 + 灰阶，不引入新色。
16. **排版**：数字统一 `ui-monospace` 等宽 + `tabular-nums`；标题字重 600、字距 −0.02em；行高 1.5；表格行高固定 56px；所有间距只用 `--step-1..7`（4/8/12/16/24/32/48px）变量，不写散值。
17. **去掉 `color-mix`**：starter 用了 `color-mix`（部分旧浏览器不支持，且无网络沙箱里渲染截图的浏览器未必支持）。改用写死的半透明色值（如 `#e6f2ec` 选中行背景），保证任何 Chromium/Firefox 渲染一致。
18. **深色模式不做**：`color-scheme: light` 固定，避免截图时系统深色导致配色翻车。
19. **页脚**：加数据来源与免责声明（DefiLlama 快照日期、"implied value 是模型估计不是价格"、"records no token 不是没有代币"、"本页无网络请求"）。评委在源码和截图里都能看到严谨性。

**E. 与 starter 的一致性（标准 1 的"截图和代码一致"）**
20. 仪表盘重算函数 `impliedOf` 必须覆盖新模型的 5 个因子，并与 board.json 逐行比对；不一致时详情页显示红色警告（正常情况下永不出现）。
21. 表格里的数字（TVL、7d、implied）与详情页、与 board.json 必须是同一份 `data.js`——不要在 app.js 里二次格式化出不同精度（如表格 $1.2B、详情 $1,234,567,890 这种不一致要避免：统一用 `$1.23B` / `$1.58B` 两位小数格式）。

### 4.3 字节预算对照（§1.1 的分配是硬约束）

- 新增 Top 3 卡片 + 统计条 + 4 个筛选器 + 分页 + 详情 5 因子拆解 + 上下导航 ≈ CSS +5 KB、JS +14 KB，合计约 48–50 KB，仍在 60 KB 预算内。
- 若超预算，优先砍：链筛选（→并入搜索框）、分页（→"Show more"简单版）、统计条（→减为 3 个数字）。

---

## 5. 截图方案：3 张图分别展示什么、怎么渲染

**通用设置**：Chromium/Chrome 无头模式，窗口 **1440×900**（与 starter 一致，长边 1440 ≤ 上限、短边 900 ≥ 800），设备像素比 1，关闭滚动条，禁止网络（页面本身无网络请求；可用 `--disable-network` 或直接 file:// 打开）。渲染后检查文件大小，目标 **300–350 KB/张**，超 512 KiB 则转 JPEG（质量 85）或降低 PNG 色深。

| 图 | 文件名 | 画面内容 | 渲染方法 |
|---|---|---|---|
| 1 | `1-board.png` | **主榜**：顶部品牌 + Top 3 卡片 + 统计条 + 筛选器 + 表格前 ~10 行（Rank 1 必须可见，implied 条形图完整）。这是**封面图**（Feed 上公开显示），必须一眼看出"这是什么榜、谁排第一"。 | 直接打开 `dashboard/index.html`（file://，data.js 同目录）；等 `aria-busy=false` 后截图。窗口 1440×900，不滚动。 |
| 2 | `2-detail.png` | **详情页**：表格 + 右侧打开的详情抽屉，选中 **Rank 1** 协议；抽屉里 5 因子拆解、"为什么排在这里"、7 步 farm 计划全部可见（必要时抽屉内滚动到顶部）。 | 打开 `dashboard/index.html#p=<rank1 slug>`；等抽屉渲染后截图。若抽屉内容超高，优先保证模型拆解 + 前 4 步可见。 |
| 3 | `3-filtered.png` | **筛选后**：类别筛选到 watchlist 里最多的类别（**Risk Curators**，12 个）或直接开"仅看 watchlist" + 按 TVL 排序；画面要让人一眼看出"筛选生效了"（筛选器显示选中态、行数文案如"12 rows shown"、类别徽章统一）。 | 打开 `dashboard/index.html#category=Risk%20Curators`（或 watchlist=1 的 hash）；截图前确认行数文案与表格一致。 |

**渲染命令（给执行 agent 的参考，不在本方案里执行）**：
- 优先用本机 Chromium：`chromium --headless=new --screenshot=... --window-size=1440,900 --hide-scrollbars 'file:///.../dashboard/index.html'`，注意 file:// 下 `../data.js` 的相对路径——截图时必须对 `/output/dashboard/index.html`（data.js 在 `/output/data.js`）截图，而不是对源码目录里的 index.html（否则 data.js 路径不对、页面空白）。
- **先跑 main.ts 生成 out/，再对 out/ 截图**，最后把截图拷回仓库 `screenshots/` 并重新跑 main.ts 生成最终 dossier（截图变了 → dossier 必须重算）。
- 每张截图后人工看一遍：①数字与 board.json 一致；②无空白/错位/溢出；③字体清晰；④文件 ≤512 KiB。发现渲染问题先修 CSS/JS 再重截，不要 P 图。

---

## 6. 建造步骤清单：先出最小可跑通 gate 的版本，再迭代

**原则**：每一步结束都有一个能过 gate 的完整输出；不要先写完美模型再一次性联调。transcript 门（`thinking_reproduces` ≥30% 行数、至少 2 条消息改过同一文件、至少 5 个有文本的 assistant turn）要求**建造过程本身由 agent 会话写出代码**——不要复制 starter 文件进来再改名；要在新仓库里由 agent 逐文件写出（可参考 starter 的结构，但每一行都要经过 agent 的写入/编辑）。

### 阶段 0 — 准备（不写业务代码）
- [ ] 0.1 新建公开仓库（2026-11-14 开赛后创建），OSI 许可证（MIT），跑 kit 的 init 拿 anchor（source bundle 方式才需要；GitHub 方式则加 `.makefun/owner.json`）。
- [ ] 0.2 确认 Node ≥22.18 与本机 Chromium 可用。
- [ ] 0.3 读 kit：RULES.txt、competition.yaml、input/README.md、starter 全部文件（已完成，见本方案）。

### 阶段 1 — 最小可跑通版本 MVP（目标：7 项 gate 全过）
- [ ] 1.1 写 `lib/model.ts`：先照 starter 结构实现 `radar-2` 模型（§2.2 公式 + §2.3 三档划分 + §2.4 null 处理 + §2.5 去平局），`farmSteps()` 用 §3 的 7 步骨架 + 类别表（先写 6 个最高频类别，其余走默认分支）。
- [ ] 1.2 写 `main.ts`：读快照 → 建板（watchlist 40 + early 行）→ `boardIssue()` 自检 → 写 board.json / data.js → 拷 dashboard/ 与 screenshots/ → `buildDossier` 写 dossier.json。vendor 文件原样带入。
- [ ] 1.3 写 `dashboard/index.html`（starter 骨架）+ `app.css`（starter 配色与变量）+ `app.js`（表格 + 排序 + 搜索 + 类别筛选 + 详情抽屉 + 模型重算比对）。
- [ ] 1.4 行数决策：**MVP 用 200 行**（40 watchlist + 160 early，按 TVL 取前 160 个可排 early 行——快照里可排 early 共 210 个，取 TVL 前 160 与 starter 一致，便于对照）；迭代时再评估是否扩到 250–300 行（扩行的收益：更多 early 发现；成本：data.js 变大、表格渲染变慢、farm 步骤生成时间增加。决定点：若 160 行外的高 TVL early 行里有类别独特的协议，扩；否则不扩）。
- [ ] 1.5 用 starter 的 3 张截图占位 → 跑 `main.ts` → 逐项核对 §1 的 gate 清单（写一个本地自检脚本：行数、rank 连续、implied 严格递减、coverage 40/40、每条 farm 步骤 20–600 字符、截图尺寸与大小、dossier 字节一致、源码总字节 <60 KB、grep 无 `http`）。
- [ ] 1.6 **MVP 里程碑**：本地自检全过。此时已有一个可提交的保底版本。

### 阶段 2 — 模型与 farm 计划迭代（评委标准 2、3）
- [ ] 2.1 补全 §3.2 类别表全部 17+ 类别；补 `secondActionFor`；补链相关 gas 分档。
- [ ] 2.2 模型校准检查：输出新模型 Top 20 与 starter Top 20 对照表，确认：①榜首仍是 TVL 大户（合理）；②至少 3–5 个换位是由 M_cat/G/B 驱动的（在详情页"为什么排在这里"里能讲出）；③没有 TVL < $10M 的协议挤进前 20（若有，说明某因子权重失控，回调）。
- [ ] 2.3 farm 步骤抽检：每个类别抽 2 行，人工读一遍——动作是否与类别相符、成本/时间是否具体、有无"永远不要付费领奖"之外的空话。
- [ ] 2.4 重新跑自检脚本，确认 gate 仍全过。

### 阶段 3 — 仪表盘迭代（评委标准 4、5）
- [ ] 3.1 按 §4.2 顺序实现：Top 3 卡片 → 统计条 → 新增筛选（TVL 区间/watchlist/链）→ 分页 → 详情 5 因子拆解 + "为什么排在这里" + 上下导航 → 视觉收尾（去 `color-mix`、页脚声明）。
- [ ] 3.2 每加一个功能量一次源码字节（§1.1 预算）；超了先砍 §4.3 的可砍项。
- [ ] 3.3 浏览器里手动点一遍：排序 6 个键、筛选组合、详情打开/关闭/上下导航、空状态、hash 分享链接。

### 阶段 4 — 截图与终检
- [ ] 4.1 按 §5 渲染 3 张截图（对 `/output` 截图，不是源码目录）。
- [ ] 4.2 截图拷回仓库 `screenshots/`，重跑 main.ts，再生 dossier。
- [ ] 4.3 全量终检：§1 gate 清单 + 截图人工目视 + dossier 文本抽查（确认公式与模型说明完整收录在 65,536 字节内、未被截断）。
- [ ] 4.4 跑 `node cli/makefun.mjs check` 预检，通过后再走提交流程（提交本身不在本方案范围内，由执行 agent 按 RULES.txt 的 Enter 章节操作）。

### 风险清单（建造时盯住）
1. **dossier 文本截断**：源码超 64 KB 时评委读不到后面的文件——`app.js` 是最可能超的，按路径顺序它在 `index.html`、`app.css` 之后，若被截断，评委看不到交互逻辑。控制总量 ≤60 KB。
2. **截图与代码不一致**：截图是旧版页面、代码是新版——每次改完页面必须重截 3 张并重算 dossier。
3. **farm 步骤超 600 字符**：多链协议（链名多）+ 长类别名最容易超；生成时链名最多列 3 条。
4. **272 个"有代币记录但无市值"协议**：误判为 pre-token 会污染榜单；判定条件必须是三字段全 null。
5. **不要把 starter 原样交**：starter = house 2-plain 锚点；字节相同的 dossier 会被当作该锚点、共享其评分且不进季后赛。模型、页面、farm 计划三处都要有可见改动。
6. **措辞**：全站用"records no token"，不用"has no token"；implied value 处处标注"模型估计，不是价格"。
7. **两次运行字节相同**：禁止 `Date.now()`、`Math.random()`、对象键无序遍历进输出；排序必须有确定性平局打破（slug 字母序）。
