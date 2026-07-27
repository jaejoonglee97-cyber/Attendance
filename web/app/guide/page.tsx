import Link from 'next/link';

export const metadata = { title: '이용 안내' };

export default function GuidePage() {
  return (
    <main className="min-h-screen bg-gray-50">
      {/* 헤더 */}
      <div className="bg-primary-800 text-white text-center py-5 px-4">
        <p className="text-xs font-medium text-primary-200 mb-1 tracking-widest">
          서울특별시사회복지사협회
        </p>
        <h1 className="text-xl font-bold">출석라벨 시스템 이용 안내</h1>
      </div>

      <div className="max-w-lg mx-auto px-4 py-8 space-y-8">

        {/* 참가자 안내 */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="bg-primary-700 text-white px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl">👤</span>
              <h2 className="text-lg font-bold">참가자 안내</h2>
            </div>
            <p className="text-primary-200 text-sm mt-1">행사에 참석하시는 분들께</p>
          </div>
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="이 페이지에서 이름을 입력하세요">
              메인 화면에서 본인 이름과 전화번호 뒷자리 4자리를 입력합니다.
              전화번호 뒷자리는 동명이인 구분에 사용되며 선택 항목입니다.
            </Step>
            <Step n={2} title="QR 코드를 스태프에게 보여주세요">
              조회가 완료되면 화면에 입장 QR 코드가 나타납니다.
              현장 스태프에게 화면을 제시해 주세요.
            </Step>
            <Step n={3} title="명찰을 받으세요">
              스태프가 QR을 스캔하면 자동으로 출석이 처리되고 명찰이 출력됩니다.
            </Step>
            <div className="bg-blue-50 rounded-xl px-4 py-3 text-sm text-blue-700">
              <strong>팁.</strong> QR 화면을 캡처해 두시면 인터넷이 없는 환경에서도 사용 가능합니다.
            </div>
          </div>
        </section>

        {/* 스태프 안내 */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="bg-gray-700 text-white px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl">🖨️</span>
              <h2 className="text-lg font-bold">스태프 안내</h2>
            </div>
            <p className="text-gray-300 text-sm mt-1">현장 운영 담당자께</p>
          </div>
          <div className="px-5 py-5 space-y-4">
            <div className="bg-primary-50 rounded-xl px-4 py-3 text-sm text-primary-900">
              <strong>출석 방식은 두 가지입니다.</strong> PIN 로그인 후 골라주세요.
              <br />· <b>라벨프린터 사용</b> — QR을 스캔해 출석 처리 + 명찰 인쇄 (아래 안내)
              <br />· <b>라벨프린터 미사용</b> — 태블릿에 명단을 띄우고 참석자가 직접 서명
              (프린터·<code className="bg-primary-100 text-primary-900 text-xs px-1 py-0.5 rounded">시작.bat</code> 불필요)
            </div>
            <Step n={1} title="행사 당일 PC에서 서버를 켜주세요">
              <code className="bg-gray-100 text-gray-800 text-xs px-2 py-0.5 rounded">print-bridge</code> 폴더에서
              터미널을 열고 <code className="bg-gray-100 text-gray-800 text-xs px-2 py-0.5 rounded">npm start</code>를 실행합니다.
              프린터가 PC에 연결되어 있어야 합니다.
            </Step>
            <Step n={2} title="스태프 콘솔을 열어주세요">
              같은 PC의 브라우저에서{' '}
              <code className="bg-gray-100 text-gray-800 text-xs px-2 py-0.5 rounded">http://localhost:3000/staff</code>
              {' '}또는{' '}
              <code className="bg-gray-100 text-gray-800 text-xs px-2 py-0.5 rounded">http://localhost:3002/staff</code>
              {' '}로 접속한 후 PIN을 입력합니다.
            </Step>
            <Step n={3} title="블루투스 스캐너를 PC에 연결하세요">
              스캐너를 블루투스로 페어링하면 자동으로 키보드 입력으로 인식됩니다.
              스태프 콘솔의 입력창을 클릭해 포커스를 맞춘 후 참가자 QR을 스캔합니다.
            </Step>
            <Step n={4} title="출석 처리 및 명찰 출력">
              스캔 즉시 출석이 처리되고 명찰이 자동 출력됩니다.
              오출력 시 결과 화면의 <strong>재인쇄</strong> 버튼을 누르세요.
            </Step>
            <div className="bg-amber-50 rounded-xl px-4 py-3 text-sm text-amber-700">
              <strong>주의.</strong> 명찰 인쇄는 반드시 <strong>localhost</strong> 주소로 접속해야 작동합니다.
              Vercel 배포 URL(attendance-…vercel.app)에서는 출석 처리만 됩니다.
            </div>
            <Link
              href="/guide/print"
              className="flex items-center justify-between bg-primary-700 text-white rounded-xl px-4 py-3 hover:bg-primary-800 transition-colors"
            >
              <span className="text-sm font-semibold">🖨️ 명찰 출력 시스템 자세한 활용가이드 보기</span>
              <span className="text-lg">›</span>
            </Link>
          </div>
        </section>

        {/* 관리자 안내 */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="bg-green-700 text-white px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl">📋</span>
              <h2 className="text-lg font-bold">명단 관리</h2>
            </div>
            <p className="text-green-200 text-sm mt-1">참가자 명단 등록 및 관리</p>
          </div>
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="Google Sheets에서 명단을 관리하세요">
              출석명단 시트의 열 순서를 지켜서 입력합니다.
            </Step>
            <div className="overflow-x-auto">
              <table className="text-xs w-full border-collapse">
                <thead>
                  <tr className="bg-gray-50">
                    {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map(col => (
                      <th key={col} className="border border-gray-200 px-2 py-1.5 text-gray-500 font-medium">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {[
                      'row_id', 'name\n이름', 'position\n직책', 'org\n소속기관',
                      'phone_last4\n전화뒷자리', 'qr_token\nUUID',
                      'is_attended\n출석여부', 'attended_at\n출석시각', 'printed\n인쇄완료'
                    ].map((cell, i) => (
                      <td key={i} className="border border-gray-200 px-2 py-1.5 text-center text-gray-600 whitespace-pre-line leading-tight">
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <Step n={2} title="직책은 주요 내빈만 C열에 입력">
              직책이 없으면 비워두세요. 비어 있는 경우 소속기관·이름 2단 라벨이 출력됩니다.
              직책이 있으면 소속기관·직책·이름 3단 라벨이 출력됩니다.
            </Step>
          </div>
        </section>

        <div className="text-center pb-4">
          <Link
            href="/"
            className="inline-block bg-primary-700 text-white font-medium px-6 py-3 rounded-xl hover:bg-primary-800 transition-colors"
          >
            메인으로 돌아가기
          </Link>
        </div>
      </div>
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-700 text-white text-sm font-bold flex items-center justify-center mt-0.5">
        {n}
      </div>
      <div>
        <p className="font-semibold text-gray-800 text-sm">{title}</p>
        <p className="text-gray-500 text-sm mt-0.5">{children}</p>
      </div>
    </div>
  );
}
