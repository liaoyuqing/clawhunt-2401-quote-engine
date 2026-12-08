// 引擎纯度扫描器：src/ 下不允许出现任何网络调用、URL 字面量或 AI 服务 SDK。
// 既做正样本扫描（必须 0 命中），也供测试做反向对照（把命中样本喂进来必须报红）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PATTERNS = [
  { name: 'fetch', regex: /\bfetch\s*\(/ },
  { name: 'axios', regex: /\baxios\b/ },
  { name: 'xmlhttprequest', regex: /XMLHttpRequest/ },
  { name: 'node-http', regex: /\b(?:node:)?https?\.(?:request|get)\s*\(/ },
  { name: 'undici', regex: /\bundici\b/ },
  { name: 'node-fetch', regex: /\bnode-fetch\b/ },
  { name: 'websocket', regex: /\b(?:WebSocket|EventSource)\b/ },
  { name: 'url-literal', regex: /\bhttps?:\/\// },
  { name: 'ai-sdk', regex: /\b(?:openai|anthropic|langchain|cohere|ollama)\b/i },
  { name: 'llm-call', regex: /\b(?:chatCompletion|generateText|streamText)\b/ }
];

export function scanSource(text, label = 'source') {
  const hits = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const pattern of PATTERNS) {
      if (pattern.regex.test(line)) {
        hits.push({ label, line: index + 1, pattern: pattern.name, text: line.trim() });
      }
    }
  });
  return hits;
}

export function listSourceFiles(dir) {
  const result = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) result.push(full);
    }
  }
  return result.sort();
}

export function scanDir(dir) {
  const files = listSourceFiles(dir);
  const hits = [];
  for (const file of files) {
    hits.push(...scanSource(fs.readFileSync(file, 'utf8'), file));
  }
  return { files, hits };
}

function main() {
  const target = process.argv[2] || 'src';
  if (!fs.existsSync(target)) {
    console.error('目录不存在: ' + target);
    process.exit(2);
  }
  const { files, hits } = scanDir(target);
  console.log('扫描目录: ' + target);
  console.log('文件数: ' + files.length);
  for (const file of files) console.log('  - ' + file.replace(/\\/g, '/'));
  console.log('命中: ' + hits.length);
  for (const hit of hits) console.log('  ' + hit.label + ':' + hit.line + ' [' + hit.pattern + '] ' + hit.text);
  process.exit(hits.length > 0 ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
