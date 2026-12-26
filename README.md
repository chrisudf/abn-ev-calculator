# ABN 电车计算器

澳洲 sole trader 用 ABN 买电车，抵税后实际要花多少：https://chrisudf.github.io/abn-ev-calculator/

What an electric car costs an Australian sole trader after GST credits, depreciation and tax, next to
paying cash and a novated lease. The page is in Chinese.

| 文件 | 内容 |
|---|---|
| `calc.js` | 税率、上限和所有计算 |
| `index.html` | 页面 |
| `calc.test.mjs` | 测试 |

双击 `index.html` 就能用，不用安装。测试用 `node --test`（Node 24）。

## 说明

- 规则核对于 2026-12-26，来源链接在页面底部。新财年先改 `calc.js` 顶部的数字和车价。
- 填的数字只在浏览器里计算，不上传，也不保存。
- 合并到 main 后，测试通过就会自动发布。
- Novated lease 的算法和 [novated-lease-site](https://github.com/chrisudf/novated-lease-site) 一致，那边改了，这里也要改。

仅供参考，不是税务或财务建议，也没有税务代理审过。
