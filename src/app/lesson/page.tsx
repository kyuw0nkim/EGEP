"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading, StudentShell } from "@/components/StudentShell";
import { useMe } from "@/lib/useMe";
import { shortId } from "@/lib/constants";

/** 교사가 연 차시로 학생을 보낸다. 대기 중이면 5초마다 다시 확인한다. */
export default function LessonRouter() {
  const router = useRouter();
  const { data: me } = useMe(5000);
  const active = me?.activeLesson ?? -1;
  const ready = [1, 2, 4, 5].includes(active);

  useEffect(() => {
    if (ready) router.replace(`/lesson/${active}`);
  }, [ready, active, router]);

  if (!me || ready) return <Loading />;
  const partner = me.pairMembers.filter((c) => c !== me.code).join(", ");
  return (
    <StudentShell badge="대기" code={me.code}>
      {active === 3 ? (
        <>
          <h1 className="s-title">3차시 전문가 대화 화면은 준비 중입니다.</h1>
          <p className="s-lead">선생님 안내를 따라 주세요.</p>
        </>
      ) : (
        <>
          <h1 className="s-title">{me.className} {me.code} 학생, 반갑습니다.</h1>
          <p className="s-lead" role="status">
            <span className="s-pulse" aria-hidden />
            선생님이 오늘의 활동을 열면 자동으로 시작됩니다. 이 화면을 그대로 두세요.
          </p>
        </>
      )}
      <p className="s-muted">
        {shortId(me.pair)}조, 짝: {partner || "없음"}
      </p>
    </StudentShell>
  );
}
