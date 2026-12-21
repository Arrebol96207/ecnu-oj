// 服务加载与题库审计共用的字段校验。
const nonBlank = value => typeof value === 'string' && value.trim().length > 0;
const difficulties = new Set(['easy', 'medium', 'hard']);

function problemShapeError(p, id) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return '文件内容不是 JSON 对象';
  if (p.id !== id || !/^[\w-]+$/.test(id)) return 'id 字段与文件名不符或格式无效';
  if (!nonBlank(p.title)) return 'title 应为非空文本';
  if (!nonBlank(p.set)) return 'set 应为非空文本';
  if (p.tags != null && (!Array.isArray(p.tags) || p.tags.some(tag => !nonBlank(tag)))) return 'tags 应为文本数组';
  if (p.difficulty != null && !difficulties.has(p.difficulty)) return 'difficulty 应为 easy、medium 或 hard';
  if (!nonBlank(p.statement_md)) return 'statement_md 应为非空题面文本';

  const limit = p.time_limit_ms;
  if (limit != null) {
    if (!Number.isFinite(limit)) return 'time_limit_ms 不是有效数字';
    if (limit < 100 || limit > 20000) return 'time_limit_ms 越界（' + limit + 'ms），允许 100~20000ms';
  }
  if (!Array.isArray(p.tests) || !p.tests.length) return '缺少 tests（测试数据）';
  for (let i = 0; i < p.tests.length; i++) {
    const t = p.tests[i];
    const prefix = '第 ' + (i + 1) + ' 组测试';
    if (!t || typeof t.input !== 'string' || typeof t.output !== 'string') return prefix + '缺 input/output 字符串';
    if (!nonBlank(t.name)) return prefix + '缺有效的 name';
    if (t.sample != null && typeof t.sample !== 'boolean') return prefix + '的 sample 应为布尔值';
  }
  return null;
}

module.exports = { problemShapeError };
