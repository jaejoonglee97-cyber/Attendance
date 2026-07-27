import Link from 'next/link';

export const metadata = { title: '출석라벨 시스템 활용가이드' };

export default function PrintGuidePage() {
  return (
    <main className="min-h-screen bg-gray-50">
      {/* 헤더 */}
      <div className="bg-primary-800 text-white text-center py-6 px-4">
        <p className="text-xs font-medium text-primary-200 mb-1 tracking-widest">
          서울특별시사회복지사협회
        </p>
        <h1 className="text-2xl font-bold">🖨️ 출석라벨 시스템 활용가이드</h1>
        <p className="text-primary-200 text-sm mt-2">처음 하는 사람도 그대로 따라만 하면 됩니다</p>
      </div>

      <div className="max-w-lg mx-auto px-4 py-8 space-y-8">

        {/* ── 이 시스템이 하는 일 ─────────────────────────── */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="💡" title="이 시스템이 하는 일" subtitle="딱 한 줄로" color="bg-primary-700" textColor="text-primary-200" />
          <div className="px-5 py-5 space-y-4">
            <p className="text-gray-700 leading-relaxed">
              참가자마다 <b>자기만의 QR 코드</b>가 하나씩 생깁니다.
              참가자가 QR을 보여주면 → 스태프가 <b>찍고</b> → <b>이름표(명찰)</b>가 자동으로 인쇄되어 나옵니다.
            </p>
            <FlowDiagram />
            <Callout tone="info" title="참가자는 QR을 어떻게 받나요?">
              구글 폼으로 신청하면 명단에 자동 등록되면서 개인 QR이 만들어져요.
              참가자는 <b>사이트에 접속해 행사를 선택하고 이름만 입력</b>하면 본인 QR이 바로 나옵니다. (앱 설치 필요 없음)
            </Callout>
            <Callout tone="tip" title="새 행사를 추가해도 웹사이트는 그대로!">
              구글 시트에 <b>새 행사 탭만 추가</b>하면 끝입니다. 참가자 조회 사이트의 행사 목록에
              바로 반영되고, <b>배포·환경변수 변경이 전혀 필요 없어요.</b>
            </Callout>
            <Callout tone="warn" title="라벨프린터가 없어도 됩니다 — 태블릿 서명 방식">
              프린터를 쓰지 않는 행사라면 <b>태블릿 서명 방식</b>을 쓰세요.
              접수대에 태블릿을 놓아두면 참석자가 명단에서 본인 이름을 찾아 화면에 서명하고,
              그것이 곧 출석 처리가 됩니다. <b>이 방식은 맨 아래 안내를 보세요.</b>
            </Callout>
          </div>
        </section>

        {/* ── 준비물 ─────────────────────────── */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="🎒" title="시작 전 준비물" subtitle="이 4가지가 있어야 해요" color="bg-gray-700" textColor="text-gray-300" />
          <div className="px-5 py-5">
            <ul className="space-y-3">
              <CheckItem>행사에서 사용할 <b>노트북(PC)</b> — 인터넷 연결</CheckItem>
              <CheckItem><b>라벨 프린터</b> (XP-DT108B) + 전원선 + USB선</CheckItem>
              <CheckItem><b>라벨지(스티커 용지)</b> 80mm × 80mm 규격 — 참가 인원보다 넉넉히! (150명 행사라면 재인쇄분 포함 <b>약 200장</b>)</CheckItem>
              <CheckItem><b>블루투스 QR 스캐너</b> (또는 노트북 카메라)</CheckItem>
            </ul>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────
            PART 1 · 관리자 사전 준비
        ────────────────────────────────────────────────── */}
        <PartBanner num="1단계" title="관리자 · 하루 전에 준비하기" emoji="📋" color="bg-green-700" />

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="📝" title="① 행사 만들고 명단 입력" subtitle="Google Sheets에 이렇게" color="bg-green-600" textColor="text-green-100" />
          <div className="px-5 py-5 space-y-4">
            <Callout tone="info" title="행사 하나 = 탭(워크시트) 하나">
              구글 시트 상단 <b>🎪 행사관리 → ➕ 새 행사 만들기</b>를 누르고 행사명을 입력하면,
              그 행사 전용 탭이 자동으로 만들어집니다. 다음 행사도 같은 파일에 탭만 추가하면 돼요.
              지난 행사 탭들은 그대로 남아 기록이 됩니다.
            </Callout>
            <p className="text-gray-600 text-sm">
              새로 만든 <b>행사 탭</b>에 아래 순서대로 칸을 채웁니다. <b>이름</b>과 <b>소속기관</b>만 있으면 명찰이 나와요.
            </p>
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
                      '번호\n(자동)', '이름\n필수', '직책\n선택', '소속기관\n필수',
                      '전화뒷자리\n권장', 'QR토큰\n(자동)',
                      '출석여부\n(자동)', '출석시각\n(자동)', '인쇄여부\n(자동)'
                    ].map((cell, i) => (
                      <td
                        key={i}
                        className={`border border-gray-200 px-2 py-1.5 text-center whitespace-pre-line leading-tight ${
                          i === 1 || i === 3 ? 'bg-green-50 text-green-800 font-semibold' : 'text-gray-500'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <Callout tone="info" title="꼭 기억하세요">
              <span className="bg-green-100 text-green-800 px-1.5 py-0.5 rounded font-semibold">초록색 칸(B 이름 · D 소속기관)</span>은 필수예요.
              <b> F · G · H · I 칸은 직접 입력하지 마세요</b> — 아래 두 방법 중 하나로 자동 채워집니다.
            </Callout>
            <Callout tone="tip" title="직책(C칸)은 선택">
              회장·관장 같은 <b>주요 내빈만</b> C칸에 직책을 적으세요.
              직책이 있으면 <b>소속 → 직책 → 이름</b> 3줄 명찰, 없으면 <b>소속 → 이름</b> 2줄 명찰이 나옵니다.
            </Callout>

            <p className="text-sm font-semibold text-gray-700 pt-1">명단을 채우는 두 가지 방법</p>

            <div className="border-2 border-primary-200 rounded-xl px-4 py-3 space-y-1.5">
              <p className="text-sm font-bold text-primary-800">✅ 이미 있는 명단을 붙여넣을 때</p>
              <p className="text-sm text-gray-600 leading-relaxed">
                엑셀·한글 명단이 있다면 <b>B(이름)·C(직책)·D(소속)·E(전화번호)</b> 칸에 통째로 붙여넣으세요.
                전화번호는 전체 번호든 뒷자리 4자리든 상관없어요.
                그런 다음 <b>🎪 행사관리 → 🎫 QR 토큰 발급</b>을 누르면 나머지 칸(F~I)이 한 번에 채워집니다.
              </p>
            </div>

            <div className="border border-gray-200 rounded-xl px-4 py-3 space-y-1.5">
              <p className="text-sm font-bold text-gray-700">📝 구글 폼으로 신청받을 때 (참고)</p>
              <p className="text-sm text-gray-500 leading-relaxed">
                구글 폼으로 신청받는다면 <b>🎪 행사관리 → 📌 이 시트를 폼 수집 대상으로 지정</b>을 한 번 눌러두세요.
                이후 폼 제출마다 그 행사 탭에 <b>자동으로 추가</b>되고 QR 토큰까지 만들어집니다.
              </p>
            </div>

            <Callout tone="warn" title="동명이인 대비 (인원 많을수록 중요)">
              150명쯤 되면 같은 이름이 있을 확률이 높아요. <b>E칸(전화번호)을 꼭 채워두세요.</b>
              동명이인 참가자는 조회할 때 전화번호 뒷자리를 함께 입력하게 됩니다.
            </Callout>
            <Callout tone="tip" title="현장에서 참석자가 추가되면">
              신청 안 한 워크인 참가자는 <b>🎪 행사관리 → 🙋 현장 참석자 등록</b>을 누르고
              이름·소속·직책·전화번호를 입력하면 <b>즉석에서 QR이 발급</b>돼요.
              그 참가자가 메인 페이지에서 이름을 조회하면 QR이 나오고, 스태프가 스캔하면 명찰이 나옵니다.
              (여러 명이면 탭에 붙여넣고 <b>🎫 QR 토큰 발급</b>을 다시 눌러도 됩니다 — 기존 참가자는 그대로 유지)
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="📨" title="② 참가자에게 QR 안내 보내기" subtitle="행사 전날, 문자·카톡 한 번" color="bg-green-600" textColor="text-green-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="참가자 전체에게 조회 사이트 주소를 보냅니다">
              문자·카톡 단체 공지로 사이트 주소를 보내고,
              <b> &ldquo;행사를 선택하고 이름을 입력하면 입장 QR이 나옵니다. 미리 열어서 캡처해 오세요&rdquo;</b>라고 안내하세요.
              같은 날 다른 행사가 함께 열려 있으면 화면에 <b>행사 선택 드롭다운</b>이 나타나니,
              정확한 행사명을 골라야 한다고 함께 알려주세요.
            </Step>
            <div className="bg-gray-50 rounded-xl px-4 py-3 text-sm text-gray-600 leading-relaxed">
              <p className="font-semibold text-gray-700 mb-1">📋 안내 문자 예시</p>
              <p className="italic">
                &ldquo;[서울시사회복지사협회] 내일 행사 입장은 QR로 진행됩니다.
                아래 주소에서 <b>이름을 입력</b>하면 본인 QR이 나와요.
                미리 캡처해 오시면 입장이 빨라집니다! → (사이트 주소)&rdquo;
              </p>
            </div>
            <Step n={2} title="한 번 조회한 참가자는 다음부터 탭 한 번">
              참가자가 한 번 조회하면 휴대폰에 저장돼서, 당일 다시 접속하면
              <b> [바로 보기] 버튼 한 번</b>으로 QR이 뜹니다.
            </Step>
            <Callout tone="tip" title="개인별 링크로 보내고 싶다면 (선택)">
              구글 시트 Apps Script에서 <code className="bg-green-100 text-green-900 text-xs px-1.5 py-0.5 rounded">generateQRLinks</code>를
              실행하면 J칸에 <b>참가자별 전용 QR 링크</b>가 생겨요. 이 링크를 개별 발송하면 이름 입력도 필요 없습니다.
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="🔌" title="③ 프린터 연결 확인" subtitle="한 번만 해두면 됩니다" color="bg-green-600" textColor="text-green-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="프린터를 PC에 연결하고 전원을 켭니다">
              전원선을 꽂고, USB선을 노트북에 연결한 뒤 프린터 전원 버튼을 누릅니다.
            </Step>
            <Step n={2} title="라벨지(스티커)를 프린터에 넣습니다">
              프린터 뚜껑을 열고 라벨 롤을 넣은 뒤, 스티커가 나오는 방향을 맞춰 뚜껑을 닫습니다.
              닫으면 &ldquo;드르륵&rdquo; 하며 용지 위치를 스스로 맞춥니다.
            </Step>
            <Step n={3} title="Windows에서 프린터 이름을 확인합니다">
              <b>설정 → 블루투스 및 장치 → 프린터 및 스캐너</b>에 <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">XP-DT108B</code>가 보이면 성공이에요.
            </Step>
            <Step n={4} title="테스트 인쇄로 확인 (선택)">
              프린터 속성에서 &ldquo;테스트 페이지 인쇄&rdquo;를 눌러 스티커가 나오는지 봅니다.
            </Step>
            <Callout tone="warn" title="이름이 다르면?">
              프린터 이름이 <code className="bg-amber-100 text-amber-900 text-xs px-1.5 py-0.5 rounded">XP-DT108B</code>가 아니면,
              <code className="bg-amber-100 text-amber-900 text-xs px-1.5 py-0.5 rounded">print-bridge</code> 폴더의
              <code className="bg-amber-100 text-amber-900 text-xs px-1.5 py-0.5 rounded">.env</code> 파일을 열어
              <code className="bg-amber-100 text-amber-900 text-xs px-1.5 py-0.5 rounded">PRINTER_NAME=</code> 뒤를 실제 이름과 똑같이 고쳐 저장하세요.
            </Callout>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────
            PART 2 · 당일 운영
        ────────────────────────────────────────────────── */}
        <PartBanner num="2단계" title="스태프 · 행사 당일 운영하기" emoji="🚀" color="bg-primary-700" />

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="▶️" title="④ 시스템 켜기" subtitle="더블클릭 한 번이면 끝" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="노트북과 프린터 전원을 켭니다">
              프린터에 라벨지가 들어 있는지, USB선이 꽂혀 있는지 다시 한 번 봅니다.
            </Step>
            <Step n={2} title="바탕화면의 시작 파일을 더블클릭합니다">
              <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">시작.bat</code> 파일을 두 번 클릭하세요.
              검은 창 2개가 저절로 열립니다. <b>이 창들은 끄지 마세요</b> (끄면 시스템이 멈춰요).
            </Step>
            <Step n={3} title="잠시 기다리면 스태프 화면이 자동으로 열립니다">
              10초쯤 뒤 인터넷 창에 <b>스태프 콘솔</b>이 저절로 뜹니다.
              안 뜨면 주소창에 <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">localhost:3000/staff</code> 를 입력하세요.
            </Step>
            <Callout tone="warn" title="아주 중요 · localhost로만!">
              명찰 인쇄는 반드시 <b>이 노트북 안의 주소(localhost)</b>로 접속해야 나옵니다.
              인터넷 주소(<code className="bg-amber-100 text-amber-900 text-xs px-1.5 py-0.5 rounded">…vercel.app</code>)로 들어가면 출석은 되지만 <b>명찰은 안 나와요.</b>
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="🔑" title="⑤ 로그인 & 연결 확인" subtitle="초록불이 켜지면 준비 완료" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="PIN 번호를 입력하고 [입장]을 누릅니다">
              관리자에게 받은 숫자 PIN을 넣습니다.
            </Step>
            <Step n={2} title="화면 오른쪽 위 '프린터 연결됨'을 확인합니다">
              작은 동그라미가 <b className="text-green-600">초록색</b>이고 &ldquo;프린터 연결됨&rdquo;이면 준비 끝!
            </Step>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <LightChip color="bg-green-400" label="초록색" desc="정상 · 인쇄 가능" active />
              <LightChip color="bg-red-400" label="빨간색" desc="프린터 꺼짐" />
              <LightChip color="bg-gray-400" label="회색" desc="확인 중" />
            </div>
            <Step n={3} title="상단의 '담당 행사'가 맞는지 확인합니다">
              오늘 운영할 행사가 자동으로 선택돼요. 여러 행사가 있으면 드롭다운에서 고르세요.
              <b> QR 스캔 자체는 어떤 행사를 골랐든 항상 정확한 행사로 처리됩니다</b> — 이 선택은
              인터넷이 끊겼을 때 쓰는 오프라인 명단을 미리 받아두는 용도예요.
            </Step>
            <Callout tone="tip" title="'오프라인 명단 동기화 완료'?">
              화면에 이 초록 메시지가 뜨면, 인터넷이 잠깐 끊겨도 참가자 조회가 되도록 명단을 미리 저장했다는 뜻이에요. 좋은 신호입니다.
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="📶" title="⑥ QR 스캐너 연결" subtitle="블루투스로 딸깍" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="스캐너 전원을 켜고 블루투스로 페어링합니다">
              노트북 <b>블루투스</b>를 켜고 스캐너를 연결합니다. 연결되면 자동으로 &ldquo;키보드&rdquo;처럼 인식돼요.
            </Step>
            <Step n={2} title="화면의 입력창을 한 번 클릭합니다">
              &ldquo;스캐너로 읽어주세요&rdquo;라고 적힌 <b>입력창을 클릭</b>해서 커서를 깜빡이게 둡니다.
            </Step>
            <Callout tone="tip" title="스캐너가 없어도 OK">
              입력창 아래 <b>[카메라도 사용하기]</b>를 누르면 노트북 카메라로도 QR을 찍을 수 있어요.
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="🎫" title="⑦ 스캔 & 명찰 출력" subtitle="이제 반복만 하면 돼요" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <Step n={1} title="참가자의 QR 화면에 스캐너를 갖다 댑니다">
              &ldquo;삑&rdquo; 소리가 나면 읽힌 거예요.
            </Step>
            <Step n={2} title="화면에 결과가 나오고 명찰이 자동으로 인쇄됩니다">
              초록색 <b>&ldquo;출석 처리 완료&rdquo;</b>와 이름이 뜨고, 프린터에서 이름표가 나옵니다.
            </Step>
            <Step n={3} title="[다음 스캔]을 눌러 다음 참가자를 받습니다">
              계속 이 방식으로 반복하면 됩니다.
            </Step>
            <div className="pt-1">
              <p className="text-sm font-semibold text-gray-700 mb-2">화면 색으로 상태를 알 수 있어요</p>
              <div className="space-y-2">
                <ResultRow color="bg-green-500" title="출석 처리 완료" desc="정상! 명찰이 나옵니다" />
                <ResultRow color="bg-amber-500" title="이미 출석 처리됨" desc="이전에 온 사람 — 필요하면 [재인쇄]" />
                <ResultRow color="bg-red-500" title="미등록 참가자" desc="명단에 없음 — 관리자에게 확인" />
              </div>
            </div>
            <Callout tone="tip" title="명찰이 잘못 나왔거나 안 나왔을 때">
              결과 화면의 <b>[재인쇄]</b> 버튼을 누르면 같은 명찰을 다시 뽑을 수 있어요.
            </Callout>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="👥" title="⑧ 인원이 많은 행사 팁" subtitle="150명 기준, 입장 줄 안 밀리게" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <div className="bg-primary-50 rounded-xl px-4 py-3 text-sm text-primary-900 leading-relaxed">
              <p className="font-semibold mb-1">⏱️ 시간은 이 정도 걸려요</p>
              한 명당 스캔부터 명찰까지 약 <b>10초 안팎</b>.
              150명이 몰리면 <b>25~30분</b> 정도이니, <b>행사 시작 30분~1시간 전</b>부터 입장을 받는 게 좋아요.
            </div>
            <Step n={1} title="입구에 'QR 미리 준비' 안내문을 세워두세요">
              줄이 밀리는 가장 큰 이유는 참가자가 그제야 QR을 찾기 시작하는 것.
              &ldquo;QR 화면을 미리 띄워 주세요&rdquo; 안내문 하나로 속도가 크게 빨라집니다.
            </Step>
            <Step n={2} title="QR을 못 찾는 분을 돕는 도우미 1명을 두세요">
              스캔 담당과 별도로, 줄 옆에서 <b>참가자 휴대폰으로 사이트 접속 → 이름 입력</b>을
              도와주는 사람이 있으면 스캔 줄이 멈추지 않아요.
            </Step>
            <Step n={3} title="휴대폰이 없는 참가자는 이렇게">
              옆에서 도우미 휴대폰(또는 여분 태블릿)으로 대신 이름을 조회해 QR을 띄우고 스캔하면 됩니다.
            </Step>
            <Step n={4} title="라벨지 잔량을 중간중간 확인하세요">
              라벨 롤이 다 떨어지면 인쇄가 멈춰요. 여분 롤을 프린터 옆에 준비해 두고,
              교체 후에는 테스트로 한 장 재인쇄해 보세요.
            </Step>
            <Callout tone="tip" title="내빈 명찰은 미리 뽑아두기">
              회장·내빈 등 주요 인사 명찰은 행사 전에 <b>[재인쇄]</b> 기능으로 미리 출력해
              접수대에 준비해 두면 당일 의전이 편해요.
            </Callout>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────
            PART 3 · 문제 해결
        ────────────────────────────────────────────────── */}
        <PartBanner num="3단계" title="문제가 생겼을 때" emoji="🛠️" color="bg-red-700" />

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="🚑" title="이럴 땐 이렇게" subtitle="당황하지 말고 순서대로" color="bg-red-600" textColor="text-red-100" />
          <div className="px-5 py-5 space-y-3">
            <Faq q="명찰이 안 나와요">
              ① 화면 오른쪽 위가 <b className="text-green-600">초록불</b>인지 확인 → ② 프린터 전원과 라벨지 확인 →
              ③ 주소가 <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">localhost</code>인지 확인 →
              ④ 그래도 안 되면 <b>[재인쇄]</b>를 눌러보세요.
            </Faq>
            <Faq q="오른쪽 위가 빨간불(프린터 오프라인)이에요">
              검은 창(Print Bridge)이 켜져 있는지 보세요. 꺼졌다면 <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">시작.bat</code>을 다시 더블클릭하세요.
              프린터 전원·USB선도 함께 확인하고, 화면 아래 <b>[상태 새로고침]</b>을 누릅니다.
            </Faq>
            <Faq q="글씨가 잘리거나 너무 작게 나와요">
              소속기관 이름이 아주 길면 글씨가 작아집니다. 정상이에요. 그래도 이상하면 라벨지가 <b>80×80mm</b> 규격이 맞는지,
              프린터 용지 설정이 맞는지 관리자에게 확인하세요.
            </Faq>
            <Faq q="QR을 찍어도 화면이 안 넘어가요">
              입력창을 <b>한 번 클릭</b>해 커서가 깜빡이는지 보세요. 스캐너 블루투스 연결이 끊겼을 수 있으니 다시 연결하고,
              안 되면 <b>[카메라도 사용하기]</b>로 찍어보세요.
            </Faq>
            <Faq q="검은 창을 실수로 껐어요">
              괜찮아요. <code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">시작.bat</code>을 다시 더블클릭하면 새로 켜집니다.
            </Faq>
            <Faq q="'미등록 참가자'라고 떠요">
              명단(구글 시트)에 없는 사람이에요. 이름·전화번호를 확인하고, 관리자가 시트에 추가하면 잠시 뒤 다시 스캔됩니다.
            </Faq>
          </div>
        </section>

        {/* ── 행사 결과 확인 (데이터관리 대시보드) ─────────── */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="📊" title="행사 결과·참석률 확인" subtitle="데이터관리 시트에서 한눈에" color="bg-green-700" textColor="text-green-200" />
          <div className="px-5 py-5 space-y-4">
            <p className="text-gray-600 text-sm leading-relaxed">
              행사 중·후에 <b>몇 명이 왔는지, 누가 참석했는지</b>를 구글 시트에서 바로 볼 수 있어요.
            </p>
            <Step n={1} title="📊 데이터관리 탭을 엽니다">
              구글 시트 아래쪽 탭 목록에서 <b>📊 데이터관리</b>를 클릭하세요.
            </Step>
            <Step n={2} title="위쪽 칸에서 행사명을 선택합니다">
              &lsquo;행사 선택&rsquo; 옆 칸을 클릭하면 <b>드롭다운</b>이 열려요.
              보고 싶은 행사를 고르면 아래 숫자가 그 행사 기준으로 바뀝니다.
            </Step>
            <Step n={3} title="등록·출석·출석률·참석자 명단이 자동 표시">
              선택한 행사의 <b>등록 인원 · 출석 인원 · 출석률 · 명찰 인쇄 수</b>와
              <b> 출석자 명단(이름·소속·출석 시각)</b>이 실시간으로 나옵니다.
            </Step>
            <Callout tone="tip" title="행사 이력이 쌓입니다">
              <b>🎪 행사목록</b> 탭에는 지금까지 만든 모든 행사가 한 줄씩 쌓여
              등록·출석·출석률을 나란히 비교할 수 있어요.
              숫자가 안 맞아 보이면 <b>🎪 행사관리 → 🔄 데이터관리 새로고침</b>을 눌러주세요.
            </Callout>
          </div>
        </section>

        {/* ── 라벨프린터 없이 태블릿으로 ─────────────────── */}
        <PartBanner num="다른 방법" title="라벨프린터 없이 태블릿으로 받기" emoji="✍️" color="bg-primary-700" />

        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="📱" title="태블릿 서명 방식" subtitle="프린터도, 시작.bat도 필요 없어요" color="bg-primary-600" textColor="text-primary-100" />
          <div className="px-5 py-5 space-y-4">
            <p className="text-gray-600 text-sm leading-relaxed">
              접수대에 태블릿을 놓아두면 참석자가 <b>명단에서 본인 이름을 찾아 화면에 직접 서명</b>합니다.
              서명하면 바로 출석 처리되고, 그 서명이 <b>출석부에 그대로 인쇄</b>됩니다.
              명찰은 나오지 않습니다.
            </p>

            <Callout tone="tip" title="프린터 PC가 필요 없습니다">
              태블릿은 <code className="bg-green-100 text-green-900 text-xs px-1.5 py-0.5 rounded">시작.bat</code> 없이
              <b> 배포된 사이트 주소만 열면</b> 됩니다. 프린터·Print Bridge를 켜지 않아도 돼요.
            </Callout>

            <Step n={1} title="태블릿에서 사이트를 열고 스태프 PIN을 입력합니다">
              주소창에 배포된 사이트 주소를 넣고 <b>/staff</b> 로 들어가 PIN을 입력하세요.
            </Step>
            <Step n={2} title="✍️ 라벨프린터 미사용 을 선택합니다">
              두 카드 중 <b>라벨프린터 미사용</b>을 누르면 명단 화면이 열립니다.
              (다음에 다시 열면 이 화면으로 자동으로 들어옵니다)
            </Step>
            <Step n={3} title="태블릿을 접수대에 놓아둡니다">
              참석자가 <b>검색창이나 ㄱㄴㄷ 버튼</b>으로 본인 이름을 찾아 누르고 →
              본인 확인 → 서명 → 완료. 이미 서명한 사람은 <b>✓ 완료</b>로 표시됩니다.
            </Step>
            <Step n={4} title="명단에 없는 참석자는 태블릿에서 바로 추가">
              <b>[명단에 이름이 없어요]</b>를 누르고 이름·소속기관을 입력하면
              그 자리에서 명단에 추가되고 이어서 서명까지 됩니다. 구글 시트를 열 필요가 없어요.
            </Step>
            <Step n={5} title="끝나면 출석부를 인쇄합니다">
              화면 오른쪽 위 <b>[종료]</b> → PIN 입력 → 스태프 화면 → 라벨프린터 사용 모드에서
              <b> 📋 출석부 인쇄</b>를 누르면 서명이 들어간 출석부가 나옵니다.
            </Step>

            <Callout tone="warn" title="태블릿 화면을 고정해 두세요">
              참석자가 실수로 다른 화면으로 넘어가지 않도록 <b>브라우저 화면 고정</b>을 권합니다.
              아이패드는 <b>설정 → 손쉬운 사용 → 안내 접근</b>,
              안드로이드는 <b>앱 고정(화면 고정)</b> 기능을 쓰세요.
            </Callout>
            <Callout tone="info" title="잘못된 사람 이름으로 서명했을 때">
              서명은 덮어쓸 수 없습니다. 스태프가 구글 시트에서 그 사람 행의
              <b> 출석여부·출석시각·서명</b> 칸을 지우고, 태블릿에서 <b>↻ 새로고침</b>을 누르면
              다시 서명할 수 있습니다.
            </Callout>
          </div>
        </section>

        {/* ── 마무리 체크리스트 ─────────────────────────── */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <SectionHeader emoji="✅" title="행사 시작 전 최종 체크" subtitle="이것만 확인하면 안심" color="bg-primary-800" textColor="text-primary-200" />
          <div className="px-5 py-5">
            <ul className="space-y-3">
              <CheckItem>참가자 명단이 시트에 다 들어있음 (전화 뒷4자리 포함)</CheckItem>
              <CheckItem>참가자에게 QR 조회 안내 문자·카톡 발송 완료</CheckItem>
              <CheckItem>프린터 전원 ON · 라벨지 들어있음 · <b>여분 롤 준비</b></CheckItem>
              <CheckItem><code className="bg-gray-100 text-gray-800 text-xs px-1.5 py-0.5 rounded">시작.bat</code> 실행 · 검은 창 2개 떠 있음</CheckItem>
              <CheckItem>스태프 화면 PIN 로그인 완료</CheckItem>
              <CheckItem>오른쪽 위 <b className="text-green-600">초록불</b> (프린터 연결됨)</CheckItem>
              <CheckItem>QR 스캐너 블루투스 연결 · 입력창 클릭</CheckItem>
              <CheckItem>테스트로 QR 1개 스캔 → 명찰 잘 나옴</CheckItem>
              <CheckItem>입구에 &ldquo;QR 미리 준비&rdquo; 안내문 배치</CheckItem>
            </ul>
          </div>
        </section>

        {/* 하단 버튼 */}
        <div className="flex flex-col gap-3 pb-6">
          <Link
            href="/guide"
            className="text-center bg-white border-2 border-primary-700 text-primary-700 font-medium px-6 py-3 rounded-xl hover:bg-primary-50 transition-colors"
          >
            간단 이용 안내 보기
          </Link>
          <Link
            href="/"
            className="text-center bg-primary-700 text-white font-medium px-6 py-3 rounded-xl hover:bg-primary-800 transition-colors"
          >
            메인으로 돌아가기
          </Link>
        </div>
      </div>
    </main>
  );
}

/* ── 재사용 컴포넌트 ──────────────────────────────────── */

function SectionHeader({ emoji, title, subtitle, color, textColor }: {
  emoji: string; title: string; subtitle: string; color: string; textColor: string;
}) {
  return (
    <div className={`${color} text-white px-5 py-4`}>
      <div className="flex items-center gap-2">
        <span className="text-2xl">{emoji}</span>
        <h2 className="text-lg font-bold">{title}</h2>
      </div>
      <p className={`${textColor} text-sm mt-1`}>{subtitle}</p>
    </div>
  );
}

function PartBanner({ num, title, emoji, color }: { num: string; title: string; emoji: string; color: string }) {
  return (
    <div className={`${color} text-white rounded-2xl px-5 py-4 flex items-center gap-3 shadow-sm`}>
      <span className="text-3xl">{emoji}</span>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest opacity-80">{num}</p>
        <p className="text-lg font-bold leading-tight">{title}</p>
      </div>
    </div>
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
        <p className="text-gray-500 text-sm mt-0.5 leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

function Callout({ tone, title, children }: {
  tone: 'info' | 'tip' | 'warn'; title: string; children: React.ReactNode;
}) {
  const styles = {
    info: 'bg-blue-50 text-blue-800',
    tip: 'bg-green-50 text-green-800',
    warn: 'bg-amber-50 text-amber-800',
  }[tone];
  const emoji = { info: 'ℹ️', tip: '💡', warn: '⚠️' }[tone];
  return (
    <div className={`${styles} rounded-xl px-4 py-3 text-sm leading-relaxed`}>
      <p className="font-semibold mb-0.5">{emoji} {title}</p>
      <p>{children}</p>
    </div>
  );
}

function CheckItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-sm text-gray-700">
      <span className="flex-shrink-0 w-5 h-5 rounded-md bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold mt-0.5">✓</span>
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}

function LightChip({ color, label, desc, active = false }: { color: string; label: string; desc: string; active?: boolean }) {
  return (
    <div className={`rounded-xl border px-2 py-3 ${active ? 'border-green-300 bg-green-50' : 'border-gray-200 bg-gray-50'}`}>
      <span className={`inline-block w-3 h-3 rounded-full ${color} mb-1.5`} />
      <p className="font-semibold text-gray-800">{label}</p>
      <p className="text-gray-500 mt-0.5 leading-tight">{desc}</p>
    </div>
  );
}

function ResultRow({ color, title, desc }: { color: string; title: string; desc: string }) {
  return (
    <div className="flex items-center gap-3 bg-gray-50 rounded-lg px-3 py-2">
      <span className={`flex-shrink-0 w-6 h-6 ${color} rounded-full`} />
      <div className="text-sm">
        <span className="font-semibold text-gray-800">{title}</span>
        <span className="text-gray-500"> — {desc}</span>
      </div>
    </div>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <div className="border border-gray-100 rounded-xl px-4 py-3">
      <p className="font-semibold text-gray-800 text-sm flex items-start gap-2">
        <span className="text-red-500 flex-shrink-0">Q.</span>
        <span>{q}</span>
      </p>
      <p className="text-gray-600 text-sm mt-1.5 leading-relaxed pl-5">{children}</p>
    </div>
  );
}

function FlowDiagram() {
  const steps = [
    { emoji: '📱', label: 'QR 보여주기' },
    { emoji: '📷', label: '스캐너로 찍기' },
    { emoji: '✅', label: '출석 처리' },
    { emoji: '🖨️', label: '명찰 인쇄' },
  ];
  return (
    <div className="flex items-stretch justify-between gap-1">
      {steps.map((s, i) => (
        <div key={i} className="flex items-center flex-1">
          <div className="flex-1 bg-primary-50 rounded-xl py-3 px-1 text-center">
            <div className="text-2xl">{s.emoji}</div>
            <p className="text-[11px] text-primary-800 font-medium mt-1 leading-tight">{s.label}</p>
          </div>
          {i < steps.length - 1 && <span className="text-primary-300 font-bold px-0.5">›</span>}
        </div>
      ))}
    </div>
  );
}
