import Link from 'next/link';

export default function HomePage() {
  const eventName = process.env.NEXT_PUBLIC_EVENT_NAME ?? '행사';

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-primary-900 px-4">
      <div className="max-w-sm w-full space-y-6 text-center">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2">{eventName}</h1>
          <p className="text-primary-200 text-sm">출석 체크 · 명찰 인쇄 시스템</p>
        </div>

        <div className="space-y-3">
          <div className="card text-left">
            <p className="text-sm text-gray-500 mb-1">참가자</p>
            <p className="text-gray-700 text-sm">
              등록 완료 이메일에 포함된 QR 링크를 열어주세요.
            </p>
          </div>

          <Link
            href="/staff"
            className="block btn-primary text-center w-full"
          >
            스태프 입장
          </Link>
        </div>

        <p className="text-primary-300 text-xs">
          {process.env.NEXT_PUBLIC_EVENT_DATE ?? ''}
        </p>
      </div>
    </main>
  );
}
