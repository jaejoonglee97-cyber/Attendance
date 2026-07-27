/**
 * 한글 초성 유틸 — 키오스크 명단의 초성(ㄱㄴㄷ…) 필터에 사용
 *
 * 한글 음절(가~힣)은 U+AC00부터 (초성 19 × 중성 21 × 종성 28) 순서로 배열되어 있어
 * (코드 - 0xAC00) / 588 로 초성 인덱스를 얻는다.
 */

// 유니코드 초성 19자 (쌍자음 포함)
const CHOSEONG_19 = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

// 쌍자음은 대표 자음으로 접는다 (ㄲ 성씨를 따로 찾게 하지 않음)
const FOLD: Record<string, string> = {
  'ㄲ': 'ㄱ', 'ㄸ': 'ㄷ', 'ㅃ': 'ㅂ', 'ㅆ': 'ㅅ', 'ㅉ': 'ㅈ',
};

/** 화면에 노출할 초성 버튼 (14자) */
export const CHOSEONG_GROUPS = [
  'ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ',
  'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

const HANGUL_START = 0xac00; // '가'
const HANGUL_END   = 0xd7a3; // '힣'

/**
 * 글자 하나의 초성을 대표 자음으로 반환.
 * 한글 음절이 아니면(영문·숫자·공백 등) null.
 */
export function getChoseong(ch: string): string | null {
  if (!ch) return null;
  const code = ch.codePointAt(0);
  if (code === undefined || code < HANGUL_START || code > HANGUL_END) return null;
  const raw = CHOSEONG_19[Math.floor((code - HANGUL_START) / 588)];
  return FOLD[raw] ?? raw;
}

/**
 * 이름이 해당 초성 그룹에 속하는지 (첫 글자 기준).
 * 앞쪽 공백은 무시한다. 한글로 시작하지 않는 이름은 어떤 그룹에도 속하지 않는다.
 */
export function matchesChoseong(name: string, group: string): boolean {
  const first = (name ?? '').trim().charAt(0);
  if (!first) return false;
  return getChoseong(first) === group;
}
