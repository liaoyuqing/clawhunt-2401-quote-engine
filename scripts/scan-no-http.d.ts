export interface ScanHit {
  label: string;
  line: number;
  pattern: string;
  text: string;
}
export declare const PATTERNS: Array<{ name: string; regex: RegExp }>;
export declare function scanSource(text: string, label?: string): ScanHit[];
export declare function listSourceFiles(dir: string): string[];
export declare function scanDir(dir: string): { files: string[]; hits: ScanHit[] };
