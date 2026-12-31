// ai-match.js — 只做“AC 代码最接近哪一份参考思路”的分类请求，不提供聊天、讲解或改代码。
'use strict';

const DEFAULT_AI_BASE_URL = 'https://api.openkodo.ai/v1';
const DEFAULT_AI_MODEL = 'gpt-4o-mini';
const AI_MATCH_MAX_TOKENS = 120;
const AI_COMPARISON_MAX_TOKENS = 1800;

class AiMatchError extends Error {
  constructor(code, message, providerStatus = 0) {
    super(message);
    this.name = 'AiMatchError';
    this.code = code;
    this.providerStatus = providerStatus;
  }
}

function normalizeBaseUrl(value) {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_AI_BASE_URL;
  return raw.replace(/\/+$/, '');
}

function parseReferenceMethods(markdown) {
  const text = String(markdown || '').replace(/\r\n/g, '\n');
  const head = text.match(/^##\s*参考实现\s*$/m);
  if (!head) return [];
  const rest = text.slice(head.index + head[0].length);
  const next = rest.search(/^##\s/m);
  const section = next >= 0 ? rest.slice(0, next) : rest;
  const methods = [];
  const re = /^###\s+(.+?)\s*\n+```cpp\r?\n([\s\S]*?)```/gm;
  let m;
  while ((m = re.exec(section))) {
    methods.push({
      index: methods.length + 1,
      title: m[1].trim(),
      code: m[2].replace(/\s+$/, '')
    });
  }
  return methods;
}

function shortMethodTitle(title) {
  return String(title || '').replace(/^方法[一二三四五六七八九十\d]+[：:、.\s]+/, '');
}

function buildMatchMessages({ title, statementMd, methods, userCode }) {
  const full = String(statementMd || '').replace(/\r\n/g, '\n');
  const cut = full.search(/^##\s*参考实现\s*$/m);
  const description = (cut >= 0 ? full.slice(0, cut) : full).trim();
  const safeCode = String(userCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const list = Array.isArray(methods) ? methods : [];
  if (!list.length) throw new AiMatchError('NO_REFERENCE', '这道题还没有可用来匹配的参考思路。');
  const refs = list.map(m => [
    '【方法' + m.index + '】' + shortMethodTitle(m.title),
    '```cpp',
    m.code,
    '```'
  ].join('\n')).join('\n\n');
  const system = [
    '你是竞赛编程题解分类器。你唯一要判断的是：用户的已通过全部测试的 C++ 代码，核心思路与下面哪一份参考实现相同。',
    '只看算法、建模和核心数据结构是否属于同一思路；不要按变量名、代码排版、常数优化或实现细节判断。',
    '若与某份参考实现属于同一核心思路，就返回该份的编号；若有多份只是同一思路的不同写法，选择最接近的一份即可。',
    '只有用户代码的核心思路与所有参考实现都不同，才返回 0。',
    '只输出一个 JSON 对象，格式必须是 {"match": 整数}，整数范围 0 到 ' + list.length + '。',
    '不要解释，不要重写代码，不要输出 Markdown 代码块，不要输出 JSON 以外的文字。'
  ].join('\n');
  const user = [
    '题目：' + (title || ''),
    '',
    '题面：',
    description,
    '',
    '参考思路（编号从 1 开始）：',
    refs,
    '',
    '用户的 AC 代码：',
    '```cpp',
    safeCode,
    '```',
    '',
    '请只输出 {"match": 编号}：相同选 1 到 ' + list.length + '，全不相同选 0。'
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

function parseMatchResponse(raw, count) {
  const text = String(raw ?? '').trim();
  if (!text) throw new AiMatchError('AI_BAD_RESPONSE', 'AI 没有返回内容，请稍后重试。');
  let value;
  let parsed = null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try { parsed = JSON.parse(candidate); } catch {}
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.prototype.hasOwnProperty.call(parsed, 'match')) {
    value = parsed.match;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value.trim());
  } else {
    const obj = text.match(/\{[\s\S]*?\}/);
    if (obj) {
      try {
        const inner = JSON.parse(obj[0]);
        if (inner && Object.prototype.hasOwnProperty.call(inner, 'match')) {
          value = inner.match;
          if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value.trim());
        }
      } catch {}
    }
    if (value === undefined) {
      if (/^\d+$/.test(text)) value = Number(text);
      else if (/^(none|no\s*match|无|无匹配|不匹配)$/i.test(text)) value = 0;
      else {
        const only = text.match(/^(?:match\s*[:：=]?\s*)?(\d+)$/i);
        if (only) value = Number(only[1]);
      }
    }
  }
  if (!Number.isInteger(value) || value < 0 || value > count) {
    throw new AiMatchError('AI_BAD_RESPONSE', 'AI 返回的思路编号无法识别，请重试。');
  }
  return value;
}

function safeFence(text) {
  const content = String(text ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const longest = Math.max(0, ...(content.match(/`+/g) || []).map(s => s.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

function buildFallbackMarkdown({ id, title, statementMd, methods, userCode, generatedAt = new Date() }) {
  const full = String(statementMd || '').replace(/\r\n/g, '\n');
  const cut = full.search(/^##\s*参考实现\s*$/m);
  const description = (cut >= 0 ? full.slice(0, cut) : full).trim();
  const code = String(userCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const list = Array.isArray(methods) ? methods : [];
  const stamp = generatedAt instanceof Date && !Number.isNaN(generatedAt.getTime())
    ? generatedAt.toLocaleString('zh-CN', { hour12: false })
    : String(generatedAt || '');
  const refs = list.map(m => {
    const fence = safeFence(m.code);
    return '### 方法' + m.index + '：' + shortMethodTitle(m.title) + '\n\n' + fence + 'cpp\n' + m.code + '\n' + fence;
  }).join('\n\n');
  const fence = safeFence(code);
  return [
    '# 华师机考 · AI 思路求助包',
    '',
    '- 题号：' + (id || ''),
    '- 题目：' + (title || ''),
    '- 生成时间：' + stamp,
    '- 代码状态：已通过全部测试（AC）',
    '- 初判结果：与当前收录的 ' + list.length + ' 份参考思路都不相同',
    '',
    '> 可以把下面这段提示词连同内容发给其他 AI。请在发送前自行检查是否包含不想公开的代码或信息。',
    '',
    '## 可直接发送给其他 AI 的提示词',
    '',
    '请分析下面这道算法题和我的 AC 代码。先判断我的核心做法是否与给出的参考思路之一相同；如果都不相同，请说明我的核心算法、正确性依据、时间与空间复杂度，以及可以改进的地方。请按核心算法和建模判断，不要因为变量名或代码排版不同就判为不同思路。',
    '',
    '---',
    '',
    '## 题目原文',
    '',
    description,
    '',
    '## 当前收录的参考思路',
    '',
    refs,
    '',
    '## 我的 AC 代码',
    '',
    fence + 'cpp',
    code,
    fence,
    ''
  ].join('\n');
}

function providerErrorMessage(status) {
  if (status === 401 || status === 403) return ['AI_AUTH', 'API Key 无效或没有访问该模型的权限，请检查 AI 设置。'];
  if (status === 400) return ['AI_BAD_REQUEST', 'AI 请求被拒绝（HTTP 400），请检查模型名称或接口兼容性。'];
  if (status === 404) return ['AI_NOT_FOUND', 'AI 接口或模型不存在，请检查模型名称。'];
  if (status === 429) return ['AI_RATE_LIMIT', 'AI 服务限流或额度不足，请稍后重试。'];
  if (status >= 500) return ['AI_UPSTREAM', 'AI 服务暂时不可用，请稍后重试。'];
  return ['AI_HTTP', 'AI 请求失败（HTTP ' + status + '）。'];
}

async function callAiMatch({ baseUrl, apiKey, model, messages, count, fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  const content = await callChatCompletion({ baseUrl, apiKey, model, messages, maxTokens: AI_MATCH_MAX_TOKENS, fetchImpl, timeoutMs });
  return parseMatchResponse(content, Number.isInteger(count) && count > 0 ? count : Number.MAX_SAFE_INTEGER);
}

async function callChatCompletion({ baseUrl, apiKey, model, messages, maxTokens, fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  if (typeof fetchImpl !== 'function') throw new AiMatchError('AI_UNAVAILABLE', '当前运行环境不支持网络请求。');
  if (!apiKey) throw new AiMatchError('AI_NOT_CONFIGURED', '尚未配置 API Key，请先在 AI 设置中填写。');
  if (!model) throw new AiMatchError('AI_NOT_CONFIGURED', '尚未配置模型名称。');
  if (!Number.isInteger(maxTokens) || maxTokens <= 0) throw new AiMatchError('AI_BAD_REQUEST', 'AI 请求的 token 预算配置无效。');
  const url = normalizeBaseUrl(baseUrl) + '/chat/completions';
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify({ model, messages, temperature: 0, max_tokens: maxTokens }),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new AiMatchError('AI_TIMEOUT', 'AI 服务响应超时，请稍后重试。');
    }
    throw new AiMatchError('AI_NETWORK', '无法连接 AI 服务，请检查网络后重试。');
  }
  if (!res.ok) {
    const [code, message] = providerErrorMessage(res.status);
    throw new AiMatchError(code, message, res.status);
  }
  let data;
  try { data = await res.json(); }
  catch { throw new AiMatchError('AI_BAD_RESPONSE', 'AI 服务返回的不是有效 JSON，请稍后重试。'); }
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (typeof content !== 'string') throw new AiMatchError('AI_BAD_RESPONSE', 'AI 服务没有返回可用的分类结果。');
  return content;
}

function buildComparisonMessages({ title, matchedTitle, userCode, refCode }) {
  const safeUser = String(userCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const safeRef = String(refCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const system = [
    '你是竞赛代码对比助手。已经确定用户的 AC 代码与给出的参考实现属于同一核心思路。',
    '请比较这两份代码，重点写出用户代码相对参考实现可以提高的部分和真实差距，也要承认用户代码可能更好的地方。',
    '只输出一个 JSON 对象，格式必须是 {"approach":"...","style":"...","complexity":"..."}，不要输出 JSON 以外的文字，不要用代码块包裹。',
    'approach 写“思路差异”：核心算法、建模、遍历/更新顺序、边界处理思路等是否一致，有哪些可以改进。',
    'style 写“代码写法”：数据结构与变量组织、函数拆分、可读性、重复代码、IO、实现细节与可维护性等差距和改法。',
    'complexity 写“复杂度”：分别说明两份代码的时间、空间复杂度；如果同阶，指出常数、空间或实现代价上的差别，不要虚构更优算法。',
    '每个字段用简短中文无序列表（每条以“- ”开头）或短段落，控制在 120–350 字；不要复述完整代码。',
    '只依据给出的两份代码分析，不要猜测未展示的题目数据。'
  ].join('\n');
  const user = [
    '题目：' + (title || ''),
    '已匹配思路：' + (matchedTitle || ''),
    '',
    '参考代码：',
    '```cpp',
    safeRef,
    '```',
    '',
    '用户通过全部测试的代码：',
    '```cpp',
    safeUser,
    '```',
    '',
    '请输出 JSON：{"approach":"思路差异","style":"代码写法","complexity":"复杂度"}'
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

function parseComparisonResponse(raw) {
  const text = String(raw ?? '').trim();
  if (!text) throw new AiMatchError('AI_BAD_RESPONSE', 'AI 没有返回代码对比内容，请重试。');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let obj = null;
  try { obj = JSON.parse(fenced ? fenced[1].trim() : text); } catch {}
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch {} }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new AiMatchError('AI_BAD_RESPONSE', 'AI 返回的代码对比格式无法识别，请重试。');
  }
  const out = {};
  for (const key of ['approach', 'style', 'complexity']) {
    if (typeof obj[key] !== 'string' || !obj[key].trim()) {
      throw new AiMatchError('AI_BAD_RESPONSE', 'AI 返回的代码对比缺少「思路差异 / 代码写法 / 复杂度」中的内容，请重试。');
    }
    out[key] = obj[key].trim().slice(0, 6000);
  }
  return out;
}

async function callAiComparison({ baseUrl, apiKey, model, title, matchedTitle, userCode, refCode, fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  const messages = buildComparisonMessages({ title, matchedTitle, userCode, refCode });
  const content = await callChatCompletion({ baseUrl, apiKey, model, messages, maxTokens: AI_COMPARISON_MAX_TOKENS, fetchImpl, timeoutMs });
  return parseComparisonResponse(content);
}

function buildCodeDiff(referenceCode, userCode) {
  const a = String(referenceCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
  const b = String(userCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
  if (a.join('\n') === b.join('\n')) return '（两份代码完全一致，没有逐行差异）';
  const n = a.length, m = b.length;
  if (n * m > 2000000) return '（代码较长，已保留上方两份完整代码；逐行 diff 从略，请直接对照两份代码）';
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = ['--- 参考代码', '+++ 我的 AC 代码', '@@ 逐行差异（- 参考独有 / + 我的独有） @@'];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push('  ' + a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push('- ' + a[i]); i++; }
    else { out.push('+ ' + b[j]); j++; }
  }
  while (i < n) { out.push('- ' + a[i++]); }
  while (j < m) { out.push('+ ' + b[j++]); }
  return out.join('\n');
}

function comparisonMarker({ id, submissionId, index }) {
  return '<!-- ai-match-compare:' + String(id || '') + ':' + String(submissionId || '') + ':' + String(index || '') + ' -->';
}

function buildComparisonNote({ id, submissionId, title, matchedTitle, index, userCode, refCode, comparison, generatedAt = new Date() }) {
  const marker = comparisonMarker({ id, submissionId, index });
  const stamp = generatedAt instanceof Date && !Number.isNaN(generatedAt.getTime())
    ? generatedAt.toLocaleString('zh-CN', { hour12: false })
    : String(generatedAt || '');
  const refFence = safeFence(refCode);
  const userFence = safeFence(userCode);
  const diff = buildCodeDiff(refCode, userCode);
  const diffFence = safeFence(diff);
  const markdown = [
    marker,
    '## AI 题解对比 · ' + (matchedTitle || '') + ' · ' + stamp,
    '',
    '- 题目：' + (title || '') + '（' + (id || '') + '）',
    '- 匹配到的参考思路：' + (matchedTitle || ''),
    '',
    '### 思路差异',
    comparison.approach,
    '',
    '### 代码写法',
    comparison.style,
    '',
    '### 复杂度',
    comparison.complexity,
    '',
    '### 两份代码差异',
    '',
    '#### 参考代码（' + (matchedTitle || '') + '）',
    '',
    refFence + 'cpp',
    String(refCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, ''),
    refFence,
    '',
    '#### 我的 AC 代码',
    '',
    userFence + 'cpp',
    String(userCode || '').replace(/\r\n/g, '\n').replace(/\s+$/, ''),
    userFence,
    '',
    '#### 逐行差异（参考 → 我的）',
    '',
    diffFence + 'diff',
    diff,
    diffFence,
    ''
  ].join('\n');
  return { marker, markdown };
}

module.exports = {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  AI_MATCH_MAX_TOKENS,
  AI_COMPARISON_MAX_TOKENS,
  AiMatchError,
  normalizeBaseUrl,
  parseReferenceMethods,
  buildMatchMessages,
  parseMatchResponse,
  buildFallbackMarkdown,
  callAiMatch,
  buildComparisonMessages,
  parseComparisonResponse,
  callAiComparison,
  buildCodeDiff,
  buildComparisonNote,
  comparisonMarker
};
