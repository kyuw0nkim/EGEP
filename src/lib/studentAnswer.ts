// 학생 화면에만 적용한다. 원문과 카드별 열람 기록은 그대로 보존한다.
export function studentAnswer(text: string, streaming = false) {
  if (streaming) {
    // 대괄호나 번호가 여러 청크로 나뉘어 도착할 수 있다.
    text = text.replace(/[\[(][^\])]*$/, "").replace(/(?:정치|경제|사회문화)\s*-\s*$/, "");
  }
  return text
    .replace(/\s*[\[(]\s*(?:(?:정치|경제|사회문화)\s*-\s*\d+[\s,·]*)+[\])]/g, "")
    .replace(/(?:정치|경제|사회문화)\s*-\s*\d+/g, "")
    .trimEnd();
}
