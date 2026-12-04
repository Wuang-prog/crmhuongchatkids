/** 9 số cuối của các SĐT di động Việt Nam trong một đoạn chữ ("0988 339 084", "+84988339084", "0988.339.084"). */
export function sdtTrongChu(s: string): string[] {
  const gon = s.replace(/(\d)[\s.\-]+(?=\d)/g, "$1");
  return [...gon.matchAll(/(?<!\d)(?:\+?84|0)([35789]\d{8})(?!\d)/g)].map((m) => m[1]);
}
