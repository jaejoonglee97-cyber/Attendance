'use client';

/**
 * /staff/roster?event=행사명
 * 행사 출석부 — 고딕체 공식 문서 양식.
 * 담당자가 일시·장소를 입력(스프레드시트에 저장 안 함)하면 미리보기에 반영되고,
 * [인쇄 / PDF로 저장]으로 출력합니다. 이름은 가나다순으로 정렬됩니다.
 */

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

interface RosterRow {
  name: string;
  org: string;
  position: string;
  isAttended: boolean;
  attendedAt: string | null;
  signature: string | null; // 서명 이미지 data URI
}

const TOKEN_KEY = 'staff_auth_token';

function hhmm(v: string | null): string {
  if (!v) return '';
  const m = v.match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
}

function RosterInner() {
  const sp = useSearchParams();
  const event = sp.get('event') ?? '';

  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [dateStr, setDateStr] = useState('');
  const [place, setPlace]     = useState('');

  // 일시 기본값 = 오늘 (2026. 7. 14. 양식)
  useEffect(() => {
    const d = new Date();
    setDateStr(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`);
  }, []);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
    if (!token) { setError('스태프 로그인이 필요합니다. 스태프 콘솔에서 로그인 후 다시 시도해 주세요.'); setLoading(false); return; }
    if (!event) { setError('행사가 지정되지 않았습니다.'); setLoading(false); return; }

    (async () => {
      try {
        const res = await fetch(`/api/roster?event=${encodeURIComponent(event)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) { setError(data.error ?? '명단을 불러오지 못했습니다.'); return; }
        setRows(data.attendees ?? []);
      } catch {
        setError('네트워크 오류가 발생했습니다.');
      } finally {
        setLoading(false);
      }
    })();
  }, [event]);

  // 이름 가나다순 정렬
  const sorted = useMemo(
    () => (rows ? [...rows].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')) : []),
    [rows]
  );

  const now = new Date();
  const issuedStr = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`;
  const total = sorted.length;
  const attendedCount = sorted.filter(r => r.isAttended).length;

  return (
    <div className="screen-bg">
      {/* 화면용 컨트롤 (인쇄 시 숨김) */}
      <div className="toolbar no-print">
        <Link href="/staff" className="tb-link">← 스태프 콘솔</Link>
        <div className="tb-info">
          {loading ? '불러오는 중…' : error ? '오류' : `총 ${total}명 · 출석 ${attendedCount}명`}
        </div>
        <button className="tb-print" onClick={() => window.print()} disabled={loading || !!error}>
          🖨️ 인쇄 / PDF로 저장
        </button>
      </div>

      {!loading && !error && (
        <div className="controls no-print">
          <div className="grp">
            <label htmlFor="in-date">일시</label>
            <input id="in-date" type="text" value={dateStr} placeholder="2026. 7. 14."
                   onChange={e => setDateStr(e.target.value)} />
          </div>
          <div className="grp">
            <label htmlFor="in-place">장소</label>
            <input id="in-place" type="text" value={place} placeholder="예) 협회 대강당"
                   onChange={e => setPlace(e.target.value)} />
          </div>
          <p className="hint">일시·장소를 입력하면 아래 미리보기에 반영됩니다. (저장되지 않으며, 인쇄물에만 표시됩니다)</p>
        </div>
      )}

      {loading && <p className="msg no-print">출석부를 불러오는 중입니다…</p>}
      {error && <p className="msg msg-error no-print">{error}</p>}

      {/* 인쇄 대상 문서 */}
      {!loading && !error && rows && (
        <div className="paper">
          <p className="eyebrow">서울특별시사회복지사협회</p>
          <h1 className="title">{event}</h1>
          <hr className="brandrule" />
          <p className="doctype">출 석 부</p>

          <div className="meta">
            <span><span className="lab">일시</span><span className="val">{dateStr}</span></span>
            <span><span className="lab">장소</span><span className="val">{place}</span></span>
          </div>

          <table className="roster">
            <colgroup>
              <col style={{ width: '7%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '33%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '18%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>연번</th>
                <th>이름</th>
                <th>소속기관</th>
                <th>직책</th>
                <th>출석</th>
                <th>서명</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => (
                <tr key={i}>
                  <td className="c">{i + 1}</td>
                  <td className="c">{r.name}</td>
                  <td>{r.org}</td>
                  <td className="c">{r.position}</td>
                  <td className="c att">{r.isAttended ? (hhmm(r.attendedAt) || '○') : ''}</td>
                  <td className="sig">
                    {r.signature
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r.signature} alt="서명" className="sig-img" />
                      : ''}
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr>
                  <td className="c" colSpan={6} style={{ padding: '24px', color: '#666' }}>
                    등록된 참가자가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="foot">
            <span className="summary">
              총 인원 <b>{total}</b>명 &nbsp;·&nbsp; 출석 <b>{attendedCount}</b>명 &nbsp;·&nbsp; 미출석 <b>{total - attendedCount}</b>명
            </span>
            <span className="issued">{issuedStr} · 서울특별시사회복지사협회</span>
          </div>
        </div>
      )}

      <style jsx>{`
        .screen-bg {
          min-height: 100vh; background: #e9ecf1; padding: 0 0 60px;
          font-family: 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
        }
        .toolbar {
          position: sticky; top: 0; z-index: 10;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          background: #00696b; color: #fff; padding: 12px 16px;
        }
        .tb-link { color: #cceded; font-size: 14px; text-decoration: none; }
        .tb-link:hover { color: #fff; }
        .tb-info { font-size: 13px; color: #cceded; }
        .tb-print {
          background: #fff; color: #00696b; font-weight: 700; font-size: 14px;
          border: none; border-radius: 8px; padding: 8px 16px; cursor: pointer;
        }
        .tb-print:disabled { opacity: .5; cursor: not-allowed; }

        .controls {
          max-width: 900px; margin: 18px auto 0; background: #fff;
          border: 1px solid #d3d9e0; border-radius: 12px; padding: 14px 16px;
          display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px;
        }
        .controls .grp { display: flex; flex-direction: column; gap: 5px; }
        .controls label { font-size: 12px; color: #6b7280; font-weight: 700; }
        .controls input {
          font: inherit; font-size: 14px; padding: 8px 11px; border: 1px solid #d3d9e0;
          border-radius: 8px; background: #fff; color: #1f2733; min-width: 220px;
        }
        .controls input:focus { outline: 2px solid #008e90; outline-offset: 0; border-color: #008e90; }
        .hint { width: 100%; margin: 0; color: #6b7280; font-size: 12px; }

        .msg { text-align: center; padding: 40px 16px; color: #444; }
        .msg-error { color: #b91c1c; white-space: pre-line; }

        .paper {
          color: #1f2733; background: #fff;
          width: 210mm; max-width: 100%;
          margin: 18px auto; padding: 20mm 18mm 22mm;
          box-shadow: 0 1px 6px rgba(0,0,0,.14);
          box-sizing: border-box;
        }
        .eyebrow { text-align: center; font-size: 14px; color: #4a5563; letter-spacing: 2px; margin: 0 0 6px; }
        .title { text-align: center; font-size: 27px; font-weight: 700; margin: 0; line-height: 1.3; letter-spacing: -0.3px; }
        .brandrule { width: 74px; height: 3px; background: #008e90; margin: 12px auto 10px; border: 0; }
        .doctype { text-align: center; font-size: 19px; font-weight: 700; letter-spacing: 12px; padding-left: 12px; margin: 0 0 22px; }

        .meta { display: flex; justify-content: flex-end; gap: 26px; font-size: 14px; margin: 0 0 12px; }
        .meta .lab { font-weight: 700; margin-right: 8px; }
        .meta .val { display: inline-block; min-width: 160px; border-bottom: 1px solid #7c8896; padding: 0 6px 2px; text-align: center; }

        .roster { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .roster th, .roster td { border: 1px solid #7c8896; padding: 8px 10px; font-size: 14px; }
        .roster thead th {
          background: #e7eef7; color: #1e3a5f; font-weight: 700; text-align: center;
          border-color: #2f3a47; height: 42px; letter-spacing: 1px;
        }
        .roster tbody td { height: 46px; vertical-align: middle; }
        .roster td.c { text-align: center; }
        .roster td.att { text-align: center; font-size: 13px; color: #4a5563; font-variant-numeric: tabular-nums; }
        .roster td.sig { padding: 2px; text-align: center; }
        .sig-img { height: 34px; width: auto; max-width: 96%; object-fit: contain; vertical-align: middle; }

        .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 20px; }
        .summary { font-size: 14px; }
        .summary b { color: #008e90; }
        .issued { font-size: 13px; color: #4a5563; }

        @media print {
          .no-print { display: none !important; }
          .screen-bg { background: #fff; padding: 0; }
          .paper { box-shadow: none; margin: 0; width: auto; padding: 0; }
          .roster thead { display: table-header-group; }
          .roster tr { page-break-inside: avoid; }
        }
      `}</style>
      <style jsx global>{`
        @page { size: A4; margin: 14mm; }
        @media print {
          html, body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
    </div>
  );
}

export default function RosterPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <RosterInner />
    </Suspense>
  );
}
