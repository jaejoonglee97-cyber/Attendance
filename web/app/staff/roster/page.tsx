'use client';

/**
 * /staff/roster?event=행사명
 * 한글 문서(HWP) 느낌의 행사 출석부 — 화면에서 확인 후 [인쇄 / PDF로 저장]
 * 브라우저 인쇄 대화상자에서 "PDF로 저장"을 선택하면 PDF로 다운로드됩니다.
 */

import { Suspense, useEffect, useState } from 'react';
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

  const now = new Date();
  const todayStr = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`;
  const attendedCount = rows?.filter(r => r.isAttended).length ?? 0;
  const total = rows?.length ?? 0;

  return (
    <div className="screen-bg">
      {/* 화면용 툴바 (인쇄 시 숨김) */}
      <div className="toolbar no-print">
        <Link href="/staff" className="tb-link">← 스태프 콘솔</Link>
        <div className="tb-info">
          {loading ? '불러오는 중…' : error ? '오류' : `총 ${total}명 · 출석 ${attendedCount}명`}
        </div>
        <button className="tb-print" onClick={() => window.print()} disabled={loading || !!error}>
          🖨️ 인쇄 / PDF로 저장
        </button>
      </div>

      {loading && <p className="msg no-print">출석부를 불러오는 중입니다…</p>}
      {error && <p className="msg msg-error no-print">{error}</p>}

      {/* 인쇄 대상 문서 */}
      {!loading && !error && rows && (
        <div className="doc">
          <p className="doc-org">서울특별시사회복지사협회</p>
          <h1 className="doc-title">출 석 부</h1>

          <table className="meta">
            <tbody>
              <tr>
                <th>행사명</th>
                <td>{event}</td>
              </tr>
              <tr>
                <th>일　시</th>
                <td className="blankline"></td>
                <th>장　소</th>
                <td className="blankline"></td>
              </tr>
            </tbody>
          </table>

          <table className="roster">
            <colgroup>
              <col style={{ width: '8%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '34%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>번호</th>
                <th>성명</th>
                <th>소속기관</th>
                <th>직책</th>
                <th>출석</th>
                <th>서명</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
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
              {rows.length === 0 && (
                <tr>
                  <td className="c" colSpan={6} style={{ padding: '24px', color: '#666' }}>
                    등록된 참가자가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="summary">
            총 인원 <b>{total}</b>명 &nbsp;·&nbsp; 출석 <b>{attendedCount}</b>명 &nbsp;·&nbsp; 미출석 <b>{total - attendedCount}</b>명
          </div>

          <p className="doc-date">{todayStr}</p>
          <p className="doc-sign">서울특별시사회복지사협회</p>
        </div>
      )}

      <style jsx>{`
        .screen-bg { min-height: 100vh; background: #e9edf0; padding: 0 0 60px; }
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
        .msg { text-align: center; padding: 40px 16px; color: #444; }
        .msg-error { color: #b91c1c; white-space: pre-line; }

        .doc {
          font-family: 'Batang', '바탕', 'BatangChe', serif;
          color: #000; background: #fff;
          width: 210mm; max-width: 100%;
          margin: 24px auto; padding: 22mm 18mm;
          box-shadow: 0 2px 16px rgba(0,0,0,.15);
          box-sizing: border-box;
        }
        .doc-org { text-align: center; font-size: 15px; letter-spacing: 2px; margin: 0 0 4px; }
        .doc-title {
          text-align: center; font-size: 34px; font-weight: 800;
          letter-spacing: 18px; margin: 4px 0 22px; padding-left: 18px;
        }
        .meta { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        .meta th, .meta td { border: 1px solid #000; padding: 7px 10px; font-size: 15px; }
        .meta th { background: #f2f2f2; width: 14%; text-align: center; font-weight: 700; white-space: nowrap; }
        .blankline { }

        .roster { width: 100%; border-collapse: collapse; }
        .roster th, .roster td {
          border: 1px solid #000; padding: 7px 8px; font-size: 14px; height: 30px;
        }
        .roster thead th { background: #f2f2f2; text-align: center; font-weight: 700; }
        .roster td.c { text-align: center; }
        .roster td.att { font-size: 13px; }
        .roster td.sig { padding: 2px; height: 44px; text-align: center; }
        .sig-img { height: 40px; width: auto; max-width: 100%; object-fit: contain; vertical-align: middle; }

        .summary { margin-top: 14px; font-size: 15px; text-align: right; }
        .doc-date { text-align: center; font-size: 16px; margin: 34px 0 6px; letter-spacing: 1px; }
        .doc-sign { text-align: center; font-size: 20px; font-weight: 800; letter-spacing: 6px; padding-left: 6px; }

        @media print {
          .screen-bg { background: #fff; padding: 0; }
          .doc { box-shadow: none; margin: 0; width: auto; padding: 0; }
          .roster thead { display: table-header-group; } /* 페이지 넘어갈 때 헤더 반복 */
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
