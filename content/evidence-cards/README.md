# 3차시 근거 카드 (초안)

3차시 전문가 에이전트가 학생에게 보여 줄 근거 카드다. 자료 열 편에서 모두 233장을 만들었다.

| 파일 | 에이전트 | 카드 |
|---|---|---|
| 01-politics-trevor-roper.json | 정치 | 정치-1~25 |
| 02-politics-hillgruber.json | 정치 | 정치-26~53 |
| 03-politics-koch.json | 정치 | 정치-54~94 |
| 04-politics-broszat.json | 정치 | 정치-95~135 |
| 05-economy-petition.json | 경제 | 경제-1~20 |
| 06-economy-funk.json | 경제 | 경제-21~37 |
| 07-society-hitler-speeches.json | 사회문화 | 사회문화-1~6 |
| 08-society-hj-law.json | 사회문화 | 사회문화-7~10 |
| 09-society-kwon.json | 사회문화 | 사회문화-11~38 |
| 10-society-white-rose.json | 사회문화 | 사회문화-39~61 |

## 형식

```json
{
  "agent": "politics | economy | society",
  "source": "자료 서지 정보",
  "tag": "자료 성격 (학생에게 보여 주는 관점 표시)",
  "cards": [
    {"id": "정치-1", "page": "쪽", "summary": "한국어 요약 2~3문장", "quote": "원문 인용(선택)", "quoteKo": "인용 번역(선택)"}
  ]
}
```

- 자료 한 편의 내용을 빠짐없이 담았다. 그래서 자료마다 장수가 다르다.
- 카드 번호는 에이전트별로 이어진다.
- 교사가 검토하고 승인하기 전까지는 초안이다. 같은 내용이 기획안 문서의 "근거 카드" 탭에 있다.
