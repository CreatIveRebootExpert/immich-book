declare module "hyphen" {
  export default function createHyphenator(patterns: unknown, options?: { async?: boolean; hyphenChar?: string; minWordLength?: number }): (text: string) => string | Promise<string>;
}
declare module "hyphen/patterns/de-1996" {
  const patterns: unknown;
  export default patterns;
}
