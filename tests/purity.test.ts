import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanDir, scanSource } from '../scripts/scan-no-http.mjs';

// vitest 的工作目录是工程根目录
const srcDir = path.resolve(process.cwd(), 'src');
const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/reverse-control-network-sample.txt');

describe('AC4 引擎纯度：没有任何网络 / AI 调用', () => {
  it('src/ 全量扫描 0 命中', () => {
    const { files, hits } = scanDir(srcDir);
    expect(files.length).toBeGreaterThan(0);
    expect(hits).toEqual([]);
  });

  it('反向对照：故意含 fetch 的样本必须被扫出来（证明扫描器不是空跑）', () => {
    const sample = readFileSync(fixturePath, 'utf8');
    const hits = scanSource(sample, 'reverse-control');
    expect(hits.map((hit) => hit.pattern)).toContain('fetch');
  });

  it('反向对照：axios / URL 字面量 / 模型 SDK 同样会命中', () => {
    const hits = scanSource("const a = axios.get('x');\nconst b = 'https://svc.example';\nimport OpenAI from 'openai';", 'inline');
    const names = hits.map((hit) => hit.pattern);
    expect(names).toContain('axios');
    expect(names).toContain('url-literal');
    expect(names).toContain('ai-sdk');
  });
});
